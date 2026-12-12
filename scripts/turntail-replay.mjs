#!/usr/bin/env node
/**
 * turntail-replay.mjs — 真实会话日志离线回放（plan turntail-fix, task_0.2 / task_5.1 / SP-6）。
 *
 * 把 ~/.dsh/sessions/**\/session*.jsonl.zstd 的真实事件流按 turn 边界喂给
 * 生产同一个 planAndPublishTurnTail（直接 import TS 源，不经 lib 构建，
 * 所以回放永远等于当前源码），并在每一步之后用宿主自己的 foldSurface
 * （@deepseek-ai/dsh-session，Session 内部用的同一条纯折叠实现）核对 surface：
 *
 *   1. 卡落刀后：被 shadow 的 seq 全部离开 surface，替换 marker 在 surface 上；
 *   2. 噪声折叠后：命中的协议提醒区间离开 surface，keepRecent 条原样保留；
 *   3. 错误行零丢失：卡文本逐字包含该 turn 的全部错误特征行（MP-3 的真实语料版）；
 *   4. 三条不变式任一失败 → 退出码 1（回放即门禁，不是打印脚本）。
 *
 * 用法:
 *   node scripts/turntail-replay.mjs [--session <substring>] [--dir <sessionsDir>]
 *        [--corpus <frozen.jsonl>] [--freeze <out.jsonl>]
 *        [--window <n>|none] [--live <n>] [--mode sediment|tail-trim|off]
 *        [--keep-recent <n>] [--repeat <n>] [--limit-turns <n>]
 *        [--with-semantics] [--assert-immutable] [--mock-ask-ms <n>] [--audit-exec]
 *        [--out <report.md>] [--json]
 *
 * 关键口径:
 *   - --window 默认 1,000,000（本机宿主实测 contextWindow），即现网真实门槛：
 *     floor = min(0.8 × 1M, 450k) = 450k，而真实会话 live ≈ 85k ⇒ A 恒不触发。
 *     想看卡路径本身，用 --window 100000（floor 80k）。
 *   - 噪声折叠（B）不受门槛限制，任何 window 下都跑 —— 这正是 B6 的解耦验证。
 *   - 回放会把日志重新编号（原始 seq → 连续 seq），否则本回合 append 出来的
 *     manifest/marker 会与"文件里后面才发生的事件"撞号；报告里给的是原始 seq。
 *   - --freeze 把解帧后的语料固化成 JSONL（附 sha256 清单），--corpus 再读回来：
 *     语料含真实会话正文，默认落在 $DSH_HOME 下、不进仓库。
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'
import { foldSurface } from '@deepseek-ai/dsh-session'

const HERE = new URL('.', import.meta.url)
const load = specifier => import(new URL(specifier, HERE).href)
const { planAndPublishTurnTail, planTurnTail, landTurnTail } = await load('../packages/selector/src/runtime/turn-tail/index.ts')
const { SegmentDenoiser } = await load('../packages/selector/src/runtime/denoise/incremental.ts')
const { buildSegments } = await load('../packages/selector/src/runtime/denoise/segment.ts')
const { FACTS_HEADING, CONCLUSIONS_HEADING } = await load('../packages/selector/src/runtime/denoise/prompt.ts')
const { collectNoise, progressNoticeRule, supersededReadRule } = await load('../packages/selector/src/runtime/turn-tail/noise.ts')
const { computeTurnDelta, hasRichContentBlocks, visibleTextOf } = await load('../packages/selector/src/runtime/turn-tail/delta.ts')
const { compressSegments } = await load('../packages/selector/src/runtime/turn-tail/segments.ts')
const { projectSurfaceEvent } = await load('../packages/selector/src/runtime/sediment-publish.ts')
const { estimateTokens } = await load('../packages/selector/src/runtime/sediment-card.ts')

/** A script preamble the card must never echo (task_P7 acceptance). */
const EXEC_BOILERPLATE = /^(?:const|let|var|async|await|import|export|function|class|return|\/\/|\/\*|#!)/

const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
/**
 * 回放序号重映射：宿主 foldSurface 要求 seq 从 0 起连续（"not contiguous" 会抛），
 * 而回放必须在每个 turn 边界把卡/噪声 marker append 进日志——所以整条日志都要
 * 重新编号：原始 seq → 工作 seq，并且**每一个 seq 引用**（surfaceOp 区间、
 * sourceEventSeqs、data.shadowedSeqs/shadowedRange）都走同一张表。引用只指向
 * 更早的事件（宿主也这么要求），所以推进时映射表总是已就绪。
 */
function remapEvent(raw, seqMap, seq) {
  const out = { ...raw, seq }
  const op = raw.surfaceOp
  if (op !== undefined && typeof op === 'object') {
    const start = seqMap.get(op.startSeq)
    const end = seqMap.get(op.endSeq)
    if (start === undefined || end === undefined) {
      // 引用缺失：降级成普通 append，绝不让错位的区间去改 surface。
      out.surfaceOp = 'append'
      delete out.sourceEventSeqs
    } else {
      out.surfaceOp = { op: op.op, startSeq: start, endSeq: end }
    }
  }
  if (Array.isArray(raw.sourceEventSeqs)) {
    const mapped = raw.sourceEventSeqs.map(entry => seqMap.get(entry))
    if (mapped.every(entry => entry !== undefined)) out.sourceEventSeqs = mapped
    else delete out.sourceEventSeqs
  }
  const data = raw.data
  if (data !== undefined && typeof data === 'object') {
    if (Array.isArray(data.shadowedSeqs)) {
      const mapped = data.shadowedSeqs.map(entry => seqMap.get(entry))
      out.data = { ...data, shadowedSeqs: mapped.every(entry => entry !== undefined) ? mapped : [] }
    }
    if (data.shadowedRange !== undefined && typeof data.shadowedRange === 'object') {
      const range = data.shadowedRange
      const start = typeof range.start === 'number' ? seqMap.get(range.start) : undefined
      const end = typeof range.end === 'number' ? seqMap.get(range.end) : undefined
      out.data = {
        ...(out.data ?? data),
        shadowedRange: {
          ...(start === undefined ? {} : { start }),
          ...(end === undefined ? {} : { end }),
        },
      }
    }
  }
  return out
}
const DEFAULT_WINDOW = 1_000_000
const FLOOR_CAP_TOKENS = 450_000
const GROWTH_TOKENS = 50_000

function parseArgs(argv) {
  const args = {
    dir: join(homedir(), '.dsh', 'sessions'),
    session: '',
    corpus: '',
    freeze: '',
    window: DEFAULT_WINDOW,
    live: 0,
    mode: 'sediment',
    floorCap: 0,
    floorFraction: 0,
    keepRecent: 1,
    repeat: 20,
    limitTurns: 0,
    out: '',
    json: false,
    withSemantics: false,
    assertImmutable: false,
    auditExec: false,
    mockAskMs: 1200,
  }
  for (let index = 2; index < argv.length; index++) {
    const key = argv[index]
    const value = argv[index + 1]
    if (key === '--dir') { args.dir = value; index++ }
    else if (key === '--session') { args.session = value; index++ }
    else if (key === '--corpus') { args.corpus = value; index++ }
    else if (key === '--freeze') { args.freeze = value; index++ }
    else if (key === '--window') { args.window = value === 'none' ? undefined : Number(value); index++ }
    else if (key === '--live') { args.live = Number(value); index++ }
    else if (key === '--mode') { args.mode = value; index++ }
    else if (key === '--floor-cap') { args.floorCap = Number(value); index++ }
    else if (key === '--floor-fraction') { args.floorFraction = Number(value); index++ }
    else if (key === '--keep-recent') { args.keepRecent = Number(value); index++ }
    else if (key === '--repeat') { args.repeat = Number(value); index++ }
    else if (key === '--limit-turns') { args.limitTurns = Number(value); index++ }
    else if (key === '--out') { args.out = value; index++ }
    else if (key === '--with-semantics') args.withSemantics = true
    else if (key === '--audit-exec') args.auditExec = true
    else if (key === '--assert-immutable') args.assertImmutable = true
    else if (key === '--mock-ask-ms') { args.mockAskMs = Number(value); index++ }
    else if (key === '--json') args.json = true
    else { console.error('unknown arg ' + key); process.exit(2) }
  }
  if (!['sediment', 'tail-trim', 'off'].includes(args.mode)) {
    console.error('--mode must be sediment|tail-trim|off')
    process.exit(2)
  }
  return args
}

/** 多帧 zstd：扫魔数逐帧解压，对解出的 JSONL 行全局去重（并发写会落重复帧）。 */
function decodeMultiFrameZstd(buffer) {
  const offsets = []
  let position = 0
  for (;;) {
    const index = buffer.indexOf(ZSTD_MAGIC, position)
    if (index < 0) break
    offsets.push(index)
    position = index + 1
  }
  const chunks = []
  let failedFrames = 0
  for (let index = 0; index < offsets.length; index++) {
    const chunk = buffer.subarray(offsets[index], index + 1 < offsets.length ? offsets[index + 1] : buffer.length)
    try {
      chunks.push(zstdDecompressSync(chunk))
    } catch {
      failedFrames += 1
    }
  }
  const seen = new Set()
  const lines = []
  for (const chunk of chunks) {
    for (const line of chunk.toString('utf8').split('\n')) {
      if (line.trim() === '' || seen.has(line)) continue
      seen.add(line)
      lines.push(line)
    }
  }
  return { lines, frames: offsets.length, failedFrames }
}

function listSessionFiles(dir, filter) {
  const files = []
  const walk = current => {
    let entries
    try { entries = readdirSync(current, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      const path = join(current, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (entry.name.startsWith('session') && entry.name.endsWith('.jsonl.zstd')) files.push(path)
    }
  }
  walk(dir)
  return files
    .filter(path => filter === '' || path.includes(filter))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
}

function parseEvents(lines) {
  const events = []
  for (const line of lines) {
    let event
    try { event = JSON.parse(line) } catch { continue }
    if (typeof event?.seq !== 'number') continue
    events.push(event)
  }
  return events.sort((a, b) => a.seq - b.seq)
}

/** 事件可见正文（与 pruner.ts::sedimentEventText 同口径）。 */
function eventText(event) {
  const data = event?.data ?? {}
  const message = data.message ?? data
  const content = message?.content
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter(block => block?.type === 'text' && typeof block.text === 'string')
    .map(block => block.text)
    .join('\n')
}

/** 内容数组（message.content 或 content 本身）。 */
function surfaceContent(data) {
  const message = data?.message ?? data
  return message?.content
}

/** call-id → {name, argsJson}（与 pruner.ts::turnTailCallInfo 同口径）。 */
function callInfoFor(events) {
  const map = new Map()
  for (const event of events) {
    if (event.type !== 'assistant/message') continue
    const content = event.data?.message?.content
    if (!Array.isArray(content)) continue
    for (const block of content) {
      if (block?.type !== 'tool-call' || typeof block.id !== 'string') continue
      map.set(block.id, {
        name: String(block.name ?? 'tool'),
        argsJson: typeof block.arguments === 'string' ? block.arguments : JSON.stringify(block.arguments ?? {}),
      })
    }
  }
  return callId => (callId === undefined ? undefined : map.get(callId))
}

/** 本 turn 的 surface 投影（与 pruner.ts::projectTurnTailEvents 同口径）。 */
function projectTurnEvents(events, turn, callInfo) {
  const out = []
  for (const event of events) {
    const seq = event.seq
    if (typeof seq !== 'number') continue
    const data = event.data ?? {}
    if (event.type !== 'turn/end' && data.turn !== turn) continue
    const callId = data.message?.toolCallId
    const projected = projectSurfaceEvent(
      seq,
      { type: event.type, data },
      callInfo(typeof callId === 'string' ? callId : undefined),
    )
    if (projected === null) continue
    const content = surfaceContent(data)
    out.push({
      ...projected,
      ...(event.type === 'assistant/message' ? { text: visibleTextOf(content) } : {}),
      ...(hasRichContentBlocks(content) ? { hasRichBlocks: true } : {}),
    })
  }
  return out
}

/** 全会话投影 + 活跃 surface（与 pruner.ts::turnTailNoiseScan 同口径）。 */
function noiseScan(events, callInfo, surfaceSeqs) {
  const scanEvents = []
  for (const event of events) {
    const seq = event.seq
    if (typeof seq !== 'number') continue
    if (event.type !== 'user/message' && event.type !== 'tool/result' && event.type !== 'assistant/message') continue
    const data = event.data ?? {}
    const callId = data.message?.toolCallId
    const info = callInfo(typeof callId === 'string' ? callId : undefined)
    scanEvents.push({
      seq,
      type: event.type,
      text: eventText(event),
      ...(data.source === undefined ? {} : { source: data.source }),
      ...(info === undefined ? {} : { toolName: info.name, argsJson: info.argsJson }),
    })
  }
  return { events: scanEvents, surfaceSeqs }
}

/** A1b 探针（与 pruner.ts::turnTailCompactionProbes 同口径）。 */
function compactionProbes(events) {
  const probes = []
  for (const event of events) {
    if (typeof event.seq !== 'number') continue
    const data = event.data
    const sourceEventSeqs = event.sourceEventSeqs
    const shadowed = Array.isArray(sourceEventSeqs)
      ? sourceEventSeqs.filter(entry => typeof entry === 'number')
      : Array.isArray(data?.shadowedSeqs)
        ? data.shadowedSeqs.filter(entry => typeof entry === 'number')
        : undefined
    probes.push({
      seq: event.seq,
      type: event.type,
      ...(data === undefined
        ? {}
        : {
            data: {
              ...(typeof data.turn === 'number' ? { turn: data.turn } : {}),
              ...(shadowed === undefined ? {} : { shadowedSeqs: shadowed }),
            },
          }),
    })
  }
  return probes
}

let surfaceError = ''
/**
 * 宿主 checkpoint 的 shadowed 集合是"真实时间线上当时的 surface"。回放已经折叠过
 * 噪声，surface 组成与真实不同，宿主断言（sourceEventSeqs 必须覆盖每个被 shadow 的
 * 节点）就会拒绝。这里按**当前** surface 重建区间与引用——等价于"宿主在这一刻才
 * 做这次压缩"，并顺手把起点/终点吸附到仍然存在的节点上。
 */
function adaptReplaceToSurface(event, log) {
  const op = event.surfaceOp
  if (op === undefined || typeof op !== 'object') return
  const nodes = surfaceState(log)
  if (nodes.length === 0) return
  // 宿主按**位置**取区间（nodes.indexOf(start)..indexOf(end)），不是按数值范围：
  // 替换 marker 会占据被替换节点的位置，所以 nodes 不是升序。必须同样按位置算。
  let startIdx = nodes.indexOf(op.startSeq)
  if (startIdx === -1) startIdx = nodes.findIndex(seq => seq >= op.startSeq)
  let endIdx = nodes.indexOf(op.endSeq)
  if (endIdx === -1) {
    endIdx = -1
    for (let index = nodes.length - 1; index >= 0; index -= 1) {
      if (nodes[index] <= op.endSeq) { endIdx = index; break }
    }
  }
  if (startIdx === -1 || endIdx === -1 || startIdx > endIdx) {
    event.surfaceOp = 'append'
    delete event.sourceEventSeqs
    return
  }
  event.surfaceOp = { op: op.op, startSeq: nodes[startIdx], endSeq: nodes[endIdx] }
  const refs = new Set([...(event.sourceEventSeqs ?? []), ...nodes.slice(startIdx, endIdx + 1)])
  event.sourceEventSeqs = [...refs].filter(seq => seq < event.seq).sort((a, b) => a - b)
}

function surfaceState(log) {
  try {
    return foldSurface(log).nodes.map(Number)
  } catch (error) {
    surfaceError = error instanceof Error ? error.message : String(error)
    return []
  }
}

function liveTokensOf(log, nodes, bySeq) {
  let tokens = 0
  for (const seq of nodes) {
    const event = bySeq.get(seq)
    if (event === undefined) continue
    tokens += estimateTokens(eventText(event))
  }
  return tokens
}

/** 计数器型假 session：append 出来的事件按真实 surfaceOp 形状写进 log。 */
function fakeSession(id, log, startSeq) {
  let next = startSeq
  return {
    id,
    append(type, data, options) {
      const seq = next++
      const event = { type, seq, time: Date.now(), data }
      if (options?.surfaceOp !== undefined) event.surfaceOp = options.surfaceOp
      if (options?.sourceEventSeqs !== undefined) event.sourceEventSeqs = options.sourceEventSeqs
      log.push(event)
      return { seq }
    },
  }
}

function percentile(sorted, fraction) {
  if (sorted.length === 0) return 0
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * fraction) - 1))
  return sorted[index]
}

const fmtTokens = value => (value >= 1000 ? (value / 1000).toFixed(1) + 'k' : String(value))

async function main() {
  const args = parseArgs(process.argv)
  let source = args.corpus
  let frames = 0
  let failedFrames = 0
  let events

  if (args.corpus !== '') {
    if (!existsSync(args.corpus)) { console.error('corpus not found: ' + args.corpus); process.exit(2) }
    events = parseEvents(readFileSync(args.corpus, 'utf8').split('\n'))
    // 冻结语料旁边有 manifest 时，把原始帧数/来源一起带进报告（可复现口径）。
    const manifestPath = args.corpus.replace(/\.jsonl$/, '') + '.manifest.json'
    if (existsSync(manifestPath)) {
      try {
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
        frames = typeof manifest.frames === 'number' ? manifest.frames : 0
        failedFrames = typeof manifest.failedFrames === 'number' ? manifest.failedFrames : 0
        if (typeof manifest.source === 'string') source = args.corpus + ' ← ' + manifest.source
      } catch {
        /* manifest 坏掉不影响回放 */
      }
    }
  } else {
    const files = listSessionFiles(args.dir, args.session)
    if (files.length === 0) { console.error('no session file under ' + args.dir); process.exit(2) }
    const file = files[0]
    const decoded = decodeMultiFrameZstd(readFileSync(file))
    frames = decoded.frames
    failedFrames = decoded.failedFrames
    events = parseEvents(decoded.lines)
    source = relative(process.cwd(), file) || file
    if (args.freeze !== '') {
      const payload = events.map(event => JSON.stringify(event)).join('\n') + '\n'
      mkdirSync(dirname(args.freeze), { recursive: true })
      writeFileSync(args.freeze, payload)
      const manifest = {
        corpus: args.freeze,
        source: file,
        sessionId: file.split(/[\\/]/).find(part => part.startsWith('session-')) ?? '',
        frames,
        failedFrames,
        events: events.length,
        sha256: createHash('sha256').update(payload).digest('hex'),
        frozenAt: new Date().toISOString(),
      }
      writeFileSync(args.freeze.replace(/\.jsonl$/, '') + '.manifest.json', JSON.stringify(manifest, null, 2) + '\n')
      console.log('frozen corpus -> ' + args.freeze + ' (' + events.length + ' events, sha256 ' + manifest.sha256.slice(0, 12) + ')')
    }
  }

  const turns = []
  for (const event of events) {
    if (event.type !== 'turn/end') continue
    const turn = event.data?.turn
    if (typeof turn === 'number') turns.push({ turn, seq: event.seq })
  }
  const limited = args.limitTurns > 0 ? turns.slice(0, args.limitTurns) : turns

  const settings = {
    sediment: {
      enabled: args.mode === 'sediment',
      tailRoundsKept: 0,
      // 0 = 用默认（0.8 / 450k）；显式给值才能复现"调低门之后会怎样"。
      ...(args.floorCap > 0 ? { floorCapTokens: args.floorCap } : {}),
      ...(args.floorFraction > 0 ? { floorFraction: args.floorFraction } : {}),
    },
    intentSummary: { enabled: false },
    tailTrim: { enabled: args.mode === 'tail-trim' },
  }
  const noiseSettings = { progressNotice: true, supersededRead: true, keepRecent: args.keepRecent }

  // 工作日志：按顺序重编号（见文件头"关键口径"），原始 seq → 连续 seq。
  const log = []
  const seqMap = new Map()
  const originalSeq = new Map()
  let workSeq = 0
  let baseline = 0
  let origIndex = 0
  const rows = []
  const seamSamples = []
  const semanticSamples = []
  const violations = []
  /** Texts of turns already replayed: the model input must never contain them. */
  const earlierTurnTexts = []
  let execLinesAudited = 0
  let execLabelled = 0
  let execBoilerplate = 0
  let cardsLanded = 0
  let noiseHits = 0
  let noiseTokens = 0
  let savedTokens = 0
  let errorLinesKept = 0
  let errorLinesChecked = 0

  for (const boundary of limited) {
    while (origIndex < events.length && events[origIndex].seq <= boundary.seq) {
      const raw = events[origIndex]
      origIndex += 1
      const event = remapEvent(raw, seqMap, workSeq)
      adaptReplaceToSurface(event, log)
      seqMap.set(raw.seq, workSeq)
      originalSeq.set(workSeq, raw.seq)
      workSeq += 1
      log.push(event)
      if (process.env.TT_DEBUG_FOLD === '1') {
        try { foldSurface(log) } catch (error) {
          const previous = log.slice(0, -1)
          let nodes = []
          try { nodes = foldSurface(previous).nodes.map(Number) } catch { /* ignore */ }
          const op = event.surfaceOp
          const startIdx = op && typeof op === 'object' ? nodes.indexOf(op.startSeq) : -1
          const endIdx = op && typeof op === 'object' ? nodes.indexOf(op.endSeq) : -1
          console.log('FOLD FAIL at event', JSON.stringify({ seq: event.seq, rawSeq: raw.seq, type: event.type, surfaceOp: event.surfaceOp, refs: event.sourceEventSeqs?.length }))
          console.log('  error: ' + (error instanceof Error ? error.message : String(error)))
          console.log('  startIdx ' + startIdx + ' endIdx ' + endIdx + ' nodesLen ' + nodes.length)
          console.log('  slice ' + JSON.stringify(nodes.slice(Math.max(0, startIdx - 2), endIdx + 3)))
          const asc = nodes.every((seq, index) => index === 0 || nodes[index - 1] < seq)
          console.log('  ascending ' + asc)
          const refs = new Set(event.sourceEventSeqs ?? [])
          const slice = nodes.slice(startIdx, endIdx + 1)
          console.log('  missing ' + JSON.stringify(slice.filter(seq => !refs.has(seq))))
          process.exit(9)
        }
      }
    }
    const turn = boundary.turn
    const bySeq = new Map(log.map(event => [event.seq, event]))
    const callInfo = callInfoFor(log)
    const nodes = surfaceState(log)
    const liveTokens = args.live > 0 ? args.live : liveTokensOf(log, nodes, bySeq)
    const projectedEvents = projectTurnEvents(log, turn, callInfo)
    const deps = {
      settings,
      projectedEvents,
      scan: noiseScan(log, callInfo, nodes),
      compactionProbes: compactionProbes(log),
      liveTokens,
      baselineTokens: baseline,
      contextWindow: args.window,
      noise: noiseSettings,
      rewriteGuardRatio: 3,
    }

    const before = log.length
    const startedAt = performance.now()
    const outcome = planAndPublishTurnTail(fakeSession('replay', log, workSeq), turn, deps)
    const elapsed = performance.now() - startedAt
    workSeq = log.length
    seamSamples.push(elapsed)
    // 计时样本：同一份 deps 反复跑（执行器对 deps 只读），不污染工作日志。
    for (let repeat = 0; repeat < args.repeat; repeat++) {
      const scratch = []
      const started = performance.now()
      planAndPublishTurnTail(fakeSession('timing', scratch, workSeq), turn, deps)
      seamSamples.push(performance.now() - started)
    }

    // ── --with-semantics：同一份 deps 走语义层（mock ask 固定 mockAskMs） ──
    let semanticText
    let semanticWaitedMs
    let semanticFailed
    if (args.withSemantics) {
      const segments = buildSegments(
        (projectedEvents ?? []).map((event, index) => ({
          id: 'r' + String(event.seq ?? index),
          role: event.type === 'assistant/message' ? 'assistant' : 'tool',
          text: event.text ?? '',
          seq: event.seq ?? index,
        })),
        turn,
        { maxTokens: 8_000, maxSegments: 12 },
      )
      const denoiser = new SegmentDenoiser({
        model: 'replay-mock',
        concurrency: 2,
        ask: async (prompt) => {
          if (args.assertImmutable) {
            for (const earlier of earlierTurnTexts) {
              if (earlier.length > 40 && prompt.user.includes(earlier)) {
                violations.push('turn ' + turn + ': 模型输入里出现旧 turn 原文（--assert-immutable）')
                break
              }
            }
          }
          await new Promise(resolve => { setTimeout(resolve, args.mockAskMs) })
          const literal = prompt.user
            .split('Must keep verbatim:')[1]
            ?.split('Material:')[0]
            ?.split('\n')
            .map(line => line.trim())
            .filter(line => line.startsWith('- '))
            .map(line => line.slice(2))
            ?? []
          const facts = literal.length === 0 ? '- （无逐字项）' : literal.map(token => '- ' + token).join('\n')
          return FACTS_HEADING + '\n' + facts + '\n' + CONCLUSIONS_HEADING + '\n- （无）'
        },
      })
      for (const segment of segments) denoiser.offer(segment)
      const awaited = await denoiser.awaitTurn(turn, 2_500, segments)
      semanticWaitedMs = awaited.waitedMs
      semanticFailed = awaited.failed
      semanticText = awaited.lines.join('\n')
      denoiser.release()
      // 尾部等待预算：waitedMs 不得超过 tailWaitMs + 150 ms（spec §验证 2）。
      if (semanticWaitedMs > 2_500 + 150) {
        violations.push('turn ' + turn + ': 语义层 waitedMs=' + semanticWaitedMs + ' 超过预算 2650 ms')
      }
      const semanticPlan = planTurnTail(fakeSession('semantic', [], workSeq), turn, {
        ...deps,
        ...(semanticText === '' ? {} : { semantics: semanticText }),
      })
      const semanticOutcome = landTurnTail(fakeSession('semantic', [], workSeq), semanticPlan, {
        ...deps,
        ...(semanticText === '' ? {} : { semantics: semanticText }),
      })
      // 语义段确实进了卡（非空时），且卡仍收缩。
      const semanticCardText = semanticOutcome.card?.text ?? ''
      if (semanticText !== '' && !semanticCardText.includes('语义要点（LLM）:')) {
        violations.push('turn ' + turn + ': 语义段没有进卡')
      }
      if (semanticOutcome.decision === 'landed' && semanticOutcome.card !== undefined
        && semanticOutcome.card.sourceTokens <= semanticOutcome.card.retainedTokens) {
        violations.push('turn ' + turn + ': 语义卡没有收缩')
      }
      for (const entry of semanticOutcome.card?.errorLines ?? []) {
        if (!semanticCardText.includes(entry)) {
          violations.push('turn ' + turn + ': 语义卡丢失错误行 ' + entry)
        }
      }
      semanticSamples.push({ waitedMs: semanticWaitedMs, failed: semanticFailed, segments: segments.length })
    }
    noiseHits += outcome.noise.hits
    noiseTokens += outcome.noise.tokens
    const card = outcome.card
    if (outcome.decision === 'landed' && card !== undefined) {
      cardsLanded += 1
      savedTokens += card.sourceTokens - card.retainedTokens
      baseline = liveTokens
    }

    // ── 不变式 1：卡落刀后 shadow 区间离开 surface，marker 在 surface 上 ──
    const afterNodes = new Set(surfaceState(log))
    if (outcome.decision === 'landed' && card !== undefined) {
      // 宿主按位置取区间：期望被吞掉的节点 = 落刀前 surface 上 start..end 位置的切片。
      const startIdx = nodes.indexOf(card.startSeq)
      const endIdx = nodes.indexOf(card.endSeq)
      const expected = startIdx >= 0 && endIdx >= startIdx ? nodes.slice(startIdx, endIdx + 1) : []
      for (const seq of expected) {
        if (!afterNodes.has(seq)) continue
        const original = originalSeq.get(seq)
        violations.push('turn ' + turn + ': seq ' + (original ?? seq) + ' 仍在 surface 上（卡区间未落下）')
      }
      if (outcome.replacementSeq !== undefined && !afterNodes.has(outcome.replacementSeq)) {
        violations.push('turn ' + turn + ': 替换 marker seq ' + outcome.replacementSeq + ' 不在 surface 上')
      }
    }

    // ── 不变式 2：噪声折叠后 keepRecent 之外不再有命中的协议提醒 ──
    const remainingNotices = [...afterNodes]
      .map(seq => bySeq.get(seq))
      .filter(event => event?.data?.source?.kind === 'plugin:dsh-progress-union'
        && event?.data?.source?.form === 'notice'
        && event?.data?.source?.summary === '任务进度上报协议')
    // A1b 让位是设计内的：该 turn 宿主已吞掉区间，我们不写 surface（MP-11），
    // 残留的噪声交给下一个非让位的 turn 边界折叠。
    if (outcome.reason !== 'yield-mid-turn-compaction' && remainingNotices.length > args.keepRecent) {
      violations.push('turn ' + turn + ': surface 上仍有 ' + remainingNotices.length + ' 条协议提醒（上限 ' + args.keepRecent + '）')
    }

    // ── 不变式 4：tool/result 折叠必须原地保型（CCI#15）──
    // 每一条 superseded-read 命中都不得留下 user/message 顶替：surface 上被折叠
    // 的 tool/result 位置必须是新的 tool/result，否则 adapter 会序列化出
    // 「N 个 tool_calls / N-1 个 result」并 INVALID_REQUEST。
    for (const seq of afterNodes) {
      const event = bySeq.get(seq)
      if (event === undefined) continue
      if (event.type !== 'user/message') continue
      if (event.data?.source?.kind !== 'dsh-context-compression') continue
      if (!String(event.data?.message?.content?.[0]?.text ?? '').includes('superseded-read')) continue
      violations.push('turn ' + turn + ': 替换 marker seq ' + (originalSeq.get(seq) ?? seq) + ' 是 user/message（应为 tool/result）')
    }

    // ── 不变式 3：错误特征逐字保留（MP-3 的真实语料版）──
    let turnErrorLines = 0
    if (outcome.decision === 'landed' && card !== undefined) {
      const excluded = new Set()
      for (const rule of [supersededReadRule(), progressNoticeRule(args.keepRecent)]) {
        const plan = collectNoise(deps.scan, turn, [rule])
        for (const seq of plan.excludedSeqs) excluded.add(seq)
      }
      const delta = computeTurnDelta(projectedEvents.filter(event => !excluded.has(event.seq)), turn)
      turnErrorLines = delta.errorLines.length
      // --audit-exec (task_P7): every omnibus exec line must carry a semantic
      // label and none may echo a script preamble.
      if (args.auditExec) {
        for (const line of compressSegments(delta) ?? []) {
          if (line.kind !== 'exec') continue
          execLinesAudited += 1
          const label = line.line.replace(/^- (?:命令|工具) /, '')
          if (EXEC_BOILERPLATE.test(label)) execBoilerplate += 1
          else execLabelled += 1
        }
      }
      for (const entry of delta.errorLines) {
        errorLinesChecked += 1
        if (card.text.includes(entry.line)) errorLinesKept += 1
        else violations.push('turn ' + turn + ': 错误行丢失 seq ' + entry.line.slice(0, 60))
      }
    }

    rows.push({
      turn,
      liveTokens,
      mode: outcome.mode,
      decision: outcome.decision,
      reason: outcome.reason,
      span: card === undefined ? '' : (originalSeq.get(card.startSeq) ?? card.startSeq) + '-' + (originalSeq.get(card.endSeq) ?? card.endSeq),
      source: card?.sourceTokens ?? 0,
      retained: card?.retainedTokens ?? 0,
      cardChars: card?.text.length ?? 0,
      saved: card === undefined ? 0 : Math.max(0, card.sourceTokens - card.retainedTokens),
      errorLines: turnErrorLines,
      noiseHits: outcome.noise.hits,
      noiseTokens: outcome.noise.tokens,
      appended: log.length - before,
      ms: Number(elapsed.toFixed(2)),
    })
    // --assert-immutable: this turn's own text becomes "history" for the next
    // one, so a later prompt that carries it proves re-digestion of old turns.
    for (const event of projectedEvents) {
      const text = (event.text ?? '').trim()
      if (text.length > 60) earlierTurnTexts.push(text.slice(0, 200))
    }
  }

  // ── SP-6 噪声扫描微基准：10k 事件 ──
  const synthetic = []
  const noticeText = '任务进度上报协议 ' + 'x'.repeat(850)
  for (let seq = 0; seq < 10_000; seq++) {
    if (seq % 7 === 0) {
      synthetic.push({ seq, type: 'user/message', text: noticeText, source: { kind: 'plugin:dsh-progress-union', form: 'notice', summary: '任务进度上报协议' } })
    } else if (seq % 5 === 0) {
      synthetic.push({ seq, type: 'tool/result', toolName: 'read', argsJson: JSON.stringify({ file_path: 'src/f' + (seq % 97) + '.ts' }), text: 'x'.repeat(200) })
    } else {
      synthetic.push({ seq, type: 'tool/result', toolName: 'exec', argsJson: JSON.stringify({ command: 'npm test ' + seq }), text: 'ok' })
    }
  }
  const scanInput = { events: synthetic, surfaceSeqs: synthetic.map(event => event.seq) }
  const rules = [supersededReadRule(), progressNoticeRule(args.keepRecent)]
  // CCI#15: a tool/result rule never merges, so the benchmark's hit count is
  // the number of superseded reads (not the number of contiguous runs).
  const expectedPerSeqHits = collectNoise(scanInput, 1, [supersededReadRule()]).hits.length
  const scanSamples = []
  let syntheticPlan = { hits: [], tokens: 0 }
  for (let round = 0; round < 40; round++) {
    const started = performance.now()
    syntheticPlan = collectNoise(scanInput, 1, rules)
    scanSamples.push(performance.now() - started)
  }
  scanSamples.sort((a, b) => a - b)

  const semanticSummary = (() => {
    if (!args.withSemantics || semanticSamples.length === 0) return ''
    const waits = semanticSamples.map(sample => sample.waitedMs).sort((a, b) => a - b)
    const p50 = waits[Math.floor(waits.length / 2)] ?? 0
    const p95 = waits[Math.min(waits.length - 1, Math.floor(waits.length * 0.95))] ?? 0
    return '- 语义层（--with-semantics, mock ask ' + args.mockAskMs + ' ms）：turns='
      + semanticSamples.length + '，waitedMs p50=' + p50 + ' p95=' + p95
      + '，failedSegments=' + semanticSamples.reduce((sum, sample) => sum + sample.failed, 0)
  })()
  const sortedSeams = [...seamSamples].sort((a, b) => a - b)
  const stats = {
    source,
    frames,
    failedFrames,
    events: events.length,
    turns: limited.length,
    window: args.window ?? null,
    floor: args.window === undefined ? null
      : Math.min(args.window * (args.floorFraction > 0 ? args.floorFraction : 0.8),
        args.floorCap > 0 ? args.floorCap : FLOOR_CAP_TOKENS),
    mode: args.mode,
    cardsLanded,
    savedTokens,
    noiseHits,
    noiseTokens,
    errorLinesChecked,
    errorLinesKept,
    seamMs: {
      samples: seamSamples.length,
      p50: Number(percentile(sortedSeams, 0.5).toFixed(2)),
      p95: Number(percentile(sortedSeams, 0.95).toFixed(2)),
      p99: Number(percentile(sortedSeams, 0.99).toFixed(2)),
      max: Number((sortedSeams[sortedSeams.length - 1] ?? 0).toFixed(2)),
    },
    noiseScan10kMs: {
      p50: Number(percentile(scanSamples, 0.5).toFixed(3)),
      p99: Number(percentile(scanSamples, 0.99).toFixed(3)),
      hits: syntheticPlan.hits.length,
      tokens: syntheticPlan.tokens,
    },
    surfaceError,
    violations,
    rows,
    ...(args.auditExec
      ? { execAudit: { lines: execLinesAudited, labelled: execLabelled, boilerplate: execBoilerplate } }
      : {}),
  }

  if (args.json) {
    console.log(JSON.stringify(stats, null, 2))
  } else {
    const lines = []
    lines.push('# turn-tail 回放报告（真实会话语料）')
    lines.push('')
    lines.push('- 语料：' + source + '（' + frames + ' 帧 / ' + stats.events + ' 事件 / 失败帧 ' + failedFrames + '）')
    lines.push('- 回放 turn 数：' + stats.turns + '；模式 ' + stats.mode + '；contextWindow ' + (args.window ?? 'unknown') + '；floor ' + (stats.floor === null ? '∞' : fmtTokens(stats.floor)) + '；growth > ' + fmtTokens(GROWTH_TOKENS))
    lines.push('- 执行器：planAndPublishTurnTail（TS 源直载）+ 宿主 foldSurface 逐 turn 核 surface')
    if (semanticSummary !== '') lines.push(semanticSummary)
    if (args.auditExec) {
      const hit = execLinesAudited === 0 ? 0 : Math.round((execLabelled / execLinesAudited) * 100)
      lines.push('- exec 行审计（--audit-exec）：共 ' + execLinesAudited + ' 行，语义标签命中 ' + hit
        + '%，样板头 ' + execBoilerplate + ' 行')
    }
    lines.push('')
    lines.push('| turn | live tok | mode | decision | reason | span(原始 seq) | src→ret | saved | 错误行 | 噪声 hits/tok | 追加 | ms |')
    lines.push('|---:|---:|---|---|---|---|---:|---:|---:|---|---:|---:|')
    for (const row of rows) {
      lines.push('| ' + row.turn + ' | ' + fmtTokens(row.liveTokens) + ' | ' + row.mode + ' | ' + row.decision + ' | ' + row.reason + ' | ' + row.span + ' | ' + row.source + '→' + row.retained + ' | ' + row.saved + ' | ' + row.errorLines + ' | ' + row.noiseHits + '/' + row.noiseTokens + ' | ' + row.appended + ' | ' + row.ms + ' |')
    }
    lines.push('')
    lines.push('## 汇总')
    lines.push('')
    lines.push('| 指标 | 值 |')
    lines.push('|---|---|')
    lines.push('| 落刀卡数 | ' + cardsLanded + ' / ' + stats.turns + ' turn |')
    lines.push('| 省下 token | ' + fmtTokens(savedTokens) + ' |')
    lines.push('| 噪声折叠 | ' + noiseHits + ' 个区间 / ' + fmtTokens(noiseTokens) + ' tok |')
    lines.push('| 错误行逐字保留 | ' + errorLinesKept + ' / ' + errorLinesChecked + ' |')
    lines.push('| 单 turn 落刀耗时 | P50 ' + stats.seamMs.p50 + 'ms / P95 ' + stats.seamMs.p95 + 'ms / P99 ' + stats.seamMs.p99 + 'ms（' + stats.seamMs.samples + ' 样本） |')
    lines.push('| 噪声扫描 10k 事件 | P50 ' + stats.noiseScan10kMs.p50 + 'ms / P99 ' + stats.noiseScan10kMs.p99 + 'ms（' + stats.noiseScan10kMs.hits + ' 个区间） |')
    if (surfaceError !== '') lines.push('| surface 折叠错误 | ' + surfaceError.slice(0, 200) + ' |')
    lines.push('')
    lines.push('SP-6 门槛：单 turn P99 < 150ms ' + (stats.seamMs.p99 < 150 ? 'PASS' : 'FAIL') + '；噪声扫描 10k 事件 < 20ms ' + (stats.noiseScan10kMs.p99 < 20 ? 'PASS' : 'FAIL'))
    lines.push('')
    if (violations.length === 0) {
      lines.push('不变式（surface 落下 / 噪声保留上限 / 错误行逐字）：全部通过')
    } else {
      lines.push('不变式违反 ' + violations.length + ' 条')
      for (const violation of violations.slice(0, 20)) lines.push('- ' + violation)
    }
    const report = lines.join('\n') + '\n'
    if (args.out !== '') {
      mkdirSync(dirname(args.out), { recursive: true })
      writeFileSync(args.out, report)
      console.log('report -> ' + args.out)
    }
    console.log(report)
  }

  if (violations.length > 0) process.exit(1)
}

await main()
