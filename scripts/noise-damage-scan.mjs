#!/usr/bin/env node
/**
 * noise-damage-scan.mjs — 只读检测 CCI#15 的存量损坏（零写入）。
 *
 * 背景：`superseded-read` 噪声折叠曾经把被折叠的 `tool/result` 替换成
 * `user/message`，且把连续多个 seq 合并成一条。两条路径都会让 adapter 序列化出
 * 「assistant 声明 N 个 tool_call / surface 上只剩 N-1 个 tool/result」，
 * 于是下一轮请求直接 INVALID_REQUEST。
 *
 * 本脚本只读会话日志，按 call-id 配对判定这种损坏指纹：
 *
 *   assistant/message 声明的 call id 集合中，有 id 在 surface 上找不到对应的
 *   tool/result，而占据该位置的是本插件写入的 user/message 替换节点。
 *
 * 用法：
 *   node scripts/noise-damage-scan.mjs [--dir <sessionsDir>] [--session <substring>]
 *        [--json] [--verbose]
 *
 * 退出码：发现 0 条 → 0；发现 ≥1 条 → 1（可当门禁用）。不修改任何文件。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
/** 本插件写入的替换节点来源（新旧宿主两种 kind 都算）。 */
const PLUGIN_KINDS = new Set(['dsh-context-compression', 'plugin'])
const PLUGIN_ID = 'dsh-context-compression-improved'

function parseArgs(argv) {
  const args = { dir: join(homedir(), '.dsh', 'sessions'), session: '', json: false, verbose: false }
  for (let index = 0; index < argv.length; index++) {
    const key = argv[index]
    const value = argv[index + 1]
    if (key === '--dir') { args.dir = value; index++ }
    else if (key === '--session') { args.session = value; index++ }
    else if (key === '--json') args.json = true
    else if (key === '--verbose') args.verbose = true
    else { console.error('unknown arg ' + key); process.exit(2) }
  }
  return args
}

/** 多帧 zstd：扫魔数逐帧解压（与 turntail-replay.mjs 同一条解码链）。 */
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
  for (let index = 0; index < offsets.length; index++) {
    const chunk = buffer.subarray(offsets[index], index + 1 < offsets.length ? offsets[index + 1] : buffer.length)
    try { chunks.push(zstdDecompressSync(chunk)) } catch { /* 撕裂帧忽略 */ }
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
  return lines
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

/** 一个事件声明的 tool-call id 列表（0.1.x 与 0.2.x 两种块形状）。 */
function declaredCallIds(event) {
  const content = event?.data?.message?.content
  if (!Array.isArray(content)) return []
  const ids = []
  for (const block of content) {
    if (block === null || typeof block !== 'object') continue
    if (block.type !== 'tool-call') continue
    const id = block.id ?? block.callId ?? block.toolCallId
    if (typeof id === 'string') ids.push(id)
  }
  return ids
}

/** 一个 tool/result 事件回答的 call id（三轴视图的本地等价实现）。 */
function resultCallId(event) {
  const message = event?.data?.message
  if (message === null || typeof message !== 'object') return undefined
  if (typeof message.toolCallId === 'string') return message.toolCallId
  const source = message.source
  if (source !== null && typeof source === 'object' && typeof source.callId === 'string') return source.callId
  const content = message.content
  if (Array.isArray(content) && content.length === 1) {
    const wrapper = content[0]
    if (wrapper !== null && typeof wrapper === 'object' && typeof wrapper.callId === 'string') return wrapper.callId
  }
  return undefined
}

/** 本插件写入的替换节点（user/message 顶替 tool/result 的那个指纹）。 */
function isPluginReplacement(event) {
  if (event.type !== 'user/message') return false
  const source = event?.data?.source
  if (source === null || typeof source !== 'object') return false
  if (!PLUGIN_KINDS.has(source.kind)) return false
  if (source.plugin !== undefined && source.plugin !== PLUGIN_ID) return false
  const content = event?.data?.message?.content
  const text = Array.isArray(content) && typeof content[0]?.text === 'string' ? content[0].text : ''
  return text.includes('已折叠')
}

/**
 * 判定一个会话日志的损坏指纹。
 * @param events 已按 seq 升序的事件
 * @returns 每个损坏 turn 的一条记录
 */
function scanEvents(events) {
  const findings = []
  for (let index = 0; index < events.length; index++) {
    const event = events[index]
    const declared = declaredCallIds(event)
    if (declared.length === 0) continue
    const answered = new Set()
    const replacementSeqs = []
    for (let next = index + 1; next < events.length; next++) {
      const candidate = events[next]
      if (candidate.type === 'assistant/message') break
      if (candidate.type === 'tool/result') {
        const id = resultCallId(candidate)
        if (id !== undefined) answered.add(id)
        continue
      }
      // 一个 user/message 出现在「已声明但还没答完」的窗口里，且是本插件写的，
      // 就是被顶替的位置：这正是 CCI#15 的指纹。
      if (isPluginReplacement(candidate) && answered.size < declared.length) replacementSeqs.push(candidate.seq)
    }
    const missingCallIds = declared.filter(id => !answered.has(id))
    if (missingCallIds.length === 0) continue
    if (replacementSeqs.length === 0) continue
    const turn = typeof event?.data?.turn === 'number' ? event.data.turn : -1
    findings.push({ turn, missingCallIds, replacementSeqs })
  }
  return findings
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  const files = listSessionFiles(args.dir, args.session)
  const sessions = []
  let damaged = 0
  for (const file of files) {
    let buffer
    try { buffer = readFileSync(file) } catch { continue }
    const events = parseEvents(decodeMultiFrameZstd(buffer))
    if (events.length === 0) continue
    const findings = scanEvents(events)
    if (findings.length === 0) continue
    damaged += findings.length
    sessions.push({ sessionId: file, findings })
  }
  if (args.json) {
    process.stdout.write(JSON.stringify({ scanned: files.length, damaged, sessions }, null, 2) + '\n')
  } else {
    console.log('扫描会话文件：' + files.length + ' 个')
    for (const session of sessions) {
      console.log('✗ ' + session.sessionId)
      for (const finding of session.findings) {
        console.log('  turn ' + finding.turn + ': 缺 ' + finding.missingCallIds.length
          + ' 个 tool/result（' + finding.missingCallIds.join(', ') + '），被替换节点 seq '
          + finding.replacementSeqs.join(', '))
      }
    }
    console.log(damaged === 0
      ? '✓ 未发现 user/message 顶替 tool/result 的损坏'
      : '✗ 共发现 ' + damaged + ' 处损坏（只读检测，未修改任何文件）')
  }
  process.exit(damaged === 0 ? 0 : 1)
}

main()
