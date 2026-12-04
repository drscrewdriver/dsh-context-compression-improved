/**
 * Current-session recovery tool for context-compression placeholders.
 *
 * It reads the immutable append-only event cited by a `session://.../event/N`
 * reference. The tool never reads the replacement surface as the source of
 * truth and never crosses into another Session.
 *
 * @module dsh-context-compression-improved-runtime/retrieve
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-system-prompt'
import {
  parseTailTrimRef,
  validatePublishedTailTrim,
  type PublishedTailTrim,
} from './tail-trim.ts'
import { eventBySeq, sessionEvents } from './session-events.ts'
import { getSavingsLedger } from './savings.ts'
import { claimOffset } from './stats-sync.ts'
import { viewToolResult } from '../compat/tool-result.ts'
import { PTC_BINDING_NOTE, RUNTIME_TOOL_NAMES } from './tool-names.ts'

export const name = 'context-compression-retrieve'
export const inject = ['tools', 'systemPrompt']

/** Maximum text returned by one recovery call. */
export interface Config {
  /** Hard response bound in Unicode code points. Defaults to 12000. */
  maxChars?: number
  /** Maximum source text inspected by one call. Defaults to 250000. */
  maxScanChars?: number
  /** Maximum query length in Unicode code points. Defaults to 256. */
  maxQueryChars?: number
}

/** Loader schema for the recovery tool's bounded runtime configuration. */
export const Config: z<Config> = z.object({
  maxChars: z.number().step(1).min(1).default(12_000),
  maxScanChars: z.number().step(1).min(1).default(250_000),
  maxQueryChars: z.number().step(1).min(1).default(256),
})

const REF_PATTERN = /^session:\/\/([^/]+)\/event\/(\d+)$/
/**
 * Event types whose message text is recoverable by `event/N`.
 *
 * `tool/result` is the primary target (a compacted tool result is what the
 * placeholder cites), but a turn-tail card promises "the original text is
 * still in the log" for a WHOLE turn — including the assistant's closing
 * answer, which is not a tool/result. Restricting recovery to tool/result made
 * every attempt to open the answer fail with "event N is not a tool/result"
 * (real corpus: the model read the card's span, guessed seq 923 = the answer,
 * and the tool refused it). Text-bearing message events are therefore served
 * too, and every other type gets a pointer to the nearest servable seq instead
 * of a dead end.
 */
const TEXT_EVENT_TYPES: ReadonlySet<string> = new Set(['assistant/message', 'user/message'])
const MAX_LINES = 1_000
const DEFAULT_MAX_CHARS = 12_000
const DEFAULT_MAX_SCAN_CHARS = 250_000
const DEFAULT_MAX_QUERY_CHARS = 256
const TRUNCATION_MARKER = `\n[${RUNTIME_TOOL_NAMES.RETRIEVE} output truncated; reported lines describe the selected source range]\n`
const PROMPT = 'When a compacted tool result contains a session://<session-id>/event/<seq> reference, '
  + `or TailTrim contains a session://<session-id>/tailtrim/<seq> reference, use ${RUNTIME_TOOL_NAMES.RETRIEVE} with that exact ref `
  + 'and a narrow line range or query if the omitted evidence is necessary. '
  + 'Prefer a query or a tight start_line/max_lines over re-reading the whole result: every recovery re-enters the context and is charged against the savings, so a targeted slice keeps the rest of the reduction. '
  + 'The returned event content comes from the append-only session log, which is the source of truth. '
  + PTC_BINDING_NOTE

const OUTPUT = {
  schema: { type: 'string' as const },
  render: (_args: unknown, value: string) => [{ type: 'text' as const, text: value }],
}

/**
 * Register the current-session recovery tool and its stable guidance.
 *
 * @param ctx Plugin context providing the tool registry and system prompt.
 * @param config Optional response, scan, and query bounds.
 */
export function installContextCompressionRetrieve(ctx: Context, config: Config = {}): void {
  const maxChars = resolvePositiveInteger('maxChars', config.maxChars, DEFAULT_MAX_CHARS)
  const maxScanChars = resolvePositiveInteger(
    'maxScanChars', config.maxScanChars, DEFAULT_MAX_SCAN_CHARS,
  )
  const maxQueryChars = resolvePositiveInteger(
    'maxQueryChars', config.maxQueryChars, DEFAULT_MAX_QUERY_CHARS,
  )
  ctx.systemPrompt.section({ name: 'tool:context-compression-retrieve', order: 114, text: PROMPT })
  ctx.tools.register(defineTool({
    name: RUNTIME_TOOL_NAMES.RETRIEVE,
    description: `Recover exact content from one compacted tool result or TailTrim group using its current-session session:// reference. ${PTC_BINDING_NOTE}`,
    parameters: {
      ref: { type: 'string', required: true, description: 'Exact session://<current-session-id>/event/<seq> or /tailtrim/<seq> reference from a placeholder.' },
      query: { type: 'string', description: 'Optional case-insensitive text to search for inside the original result.' },
      start_line: { type: 'integer', description: 'Optional 1-based first line for a direct slice. Defaults to 1.' },
      max_lines: { type: 'integer', description: 'Maximum lines to return. Defaults to 200; maximum 1000.' },
    },
    output: OUTPUT,
    isConcurrencySafe: () => true,
    execute(args, exec) {
      if (exec.agent === undefined) throw new Error(`${RUNTIME_TOOL_NAMES.RETRIEVE} requires an agent session`)
      const match = REF_PATTERN.exec(args.ref)
      const tailTrimRef = parseTailTrimRef(args.ref)
      if (match === null && tailTrimRef === null) {
        throw new Error(`${RUNTIME_TOOL_NAMES.RETRIEVE}: ref must be session://<session-id>/(event|tailtrim)/<seq>`)
      }
      const sessionId = match?.[1] ?? tailTrimRef?.sessionId
      // 身份键一律用 session.id(与 pruner 落账/占位符 sourceRef 同键);旧版这里
      // 用 exec.agent.id,两键不一致时抵消会记到另一本账上。
      if (sessionId !== String(exec.agent.session.id)) {
        throw new Error(`${RUNTIME_TOOL_NAMES.RETRIEVE}: a compression reference may only read the caller's current session`)
      }
      if (tailTrimRef !== null) {
        const sessionId = String(exec.agent.session.id)
        return Promise.resolve(recoverTailTrim(
          exec.agent.session,
          args.ref,
          tailTrimRef.manifestSeq,
          args.query,
          args.start_line,
          args.max_lines,
          { maxChars, maxScanChars, maxQueryChars },
        )).then((text: string) => {
          // 节省统计:回读内容重新进入上下文 = 对该组原声称节省的抵消。
          // 同 basis(chars/4 估算口径;retrieve 不持有精确 counter 身份,
          // 分列不混算)经 foldRecall 折进源条目翻负;跨基退化带 sourceSeq 的收敛 offset。
          const offsetTokens = Math.ceil(codePointLength(text) / 4)
          getSavingsLedger().foldRecall(sessionId, tailTrimRef.manifestSeq, offsetTokens, 'characters', {
            component: 'tailtrim-retrieve',
            note: `tailtrim/${tailTrimRef.manifestSeq} 回读`,
          })
          // T6 接线:持久 offset claim(流水审计层);幂等键含 manifestSeq,
          // 同源反复召回首次入账、重放去重(定键口径见 stats-sync 头注)。
          claimOffset({
            sessionId,
            component: 'tailtrim-retrieve',
            tokens: offsetTokens,
            basis: 'characters',
            sourceSeq: tailTrimRef.manifestSeq,
          })
          return text
        })
      }
      const seq = Number(match?.[2])
      // 按 seq 解析,不按数组下标:真实快照的 index 0 常是 seq-less session
      // header,整体后移一位;裸下标会取到相邻事件(如 seq 41)再因类型不符
      // 抛"event N is not a tool/result"(实机截图连续三次同一错误的根因)。
      const events = sessionEvents(exec.agent.session)
      const event = eventBySeq(events, seq)
      const recoverable = recoverableView(event)
      if (recoverable === null) {
        // A dead end is a defect, not a user error: the card advertised a turn
        // span, so say WHICH seqs are servable instead of only refusing.
        throw new Error(
          `${RUNTIME_TOOL_NAMES.RETRIEVE}: event ${String(seq)} is not a recoverable text event `
          + `(${event === undefined ? 'no such seq' : `type ${String(event.type)}`}); `
          + nearestRecoverableHint(events, seq),
        )
      }
      const maxLines = resolveMaxLines(args.max_lines)
      const scan = scanBlocks(recoverable.blocks, maxScanChars)
      const scannedLines = splitScannedLines(scan)
      const lines = scannedLines.lines
      const query = args.query
      if (query !== undefined && exceedsCodePointLimit(query, maxQueryChars)) {
        throw new Error(
          `${RUNTIME_TOOL_NAMES.RETRIEVE}: query must be at most ${String(maxQueryChars)} Unicode code points`,
        )
      }
      const selected = query === undefined || query === ''
        ? directSlice(lines, args.start_line ?? 1, maxLines, scan.complete, scannedLines.partialTail)
        : querySlice(lines, query, maxLines, scan.complete, scannedLines.partialTail)
      const total = scan.complete ? String(lines.length) : `at least ${String(lines.length)}`
      const header = [
        `source: ${args.ref}`,
        `event: ${String(recoverable.type)} (seq ${String(seq)})`,
        ...recoverable.facets.map(facet => `${facet.label}: ${facet.value}`),
        `lines: ${String(selected.start)}-${String(selected.end)} of ${total}`,
        scan.complete ? '' : 'note: source scan limit reached; later lines were not inspected',
        selected.partialLine === undefined
          ? ''
          : `note: line ${String(selected.partialLine)} is a partial prefix ending at the source scan limit`,
        selected.omitted
          ? query === undefined || query === ''
            ? 'note: additional source lines were omitted'
            : 'note: additional matching or neighboring lines were omitted'
          : '',
        `--- original ${recoverable.type} ---`,
      ].filter(Boolean).join('\n')
      const output = `${header}\n${selected.text}`
      const bounded = boundCodePoints(output, maxChars)
      // 节省统计:retrieve 产物重新进入上下文 = 抵消(chars/4 估算口径);
      // 同 basis 折进源条目翻负,R = boundCodePoints 后的实测值,跨基退化为
      // 带 sourceSeq(event/N)的收敛 offset。落账键用 session.id 与 pruner 统一。
      const offsetTokens = Math.ceil(codePointLength(bounded) / 4)
      getSavingsLedger().foldRecall(String(exec.agent.session.id), seq, offsetTokens, 'characters', {
        component: 'retrieve',
        note: `event/${String(seq)} 回读`,
      })
      // T6 接线:持久 offset claim;幂等键 (session_id, 源事件绝对 seq, …)。
      claimOffset({
        sessionId: String(exec.agent.session.id),
        component: 'retrieve',
        tokens: offsetTokens,
        basis: 'characters',
        sourceSeq: seq,
      })
      return Promise.resolve(bounded)
    },
  }))
}

function recoverTailTrim(
  session: Parameters<typeof validatePublishedTailTrim>[0],
  ref: string,
  manifestSeq: number,
  query: string | undefined,
  startLine: number | undefined,
  requestedMaxLines: number | undefined,
  bounds: { readonly maxChars: number; readonly maxScanChars: number; readonly maxQueryChars: number },
): string {
  const published = validatePublishedTailTrim(session, manifestSeq)
  if (published === null || published.ref !== ref) {
    throw new Error(`${RUNTIME_TOOL_NAMES.RETRIEVE}: ref is not a valid published TailTrim group`)
  }
  if (query !== undefined && exceedsCodePointLimit(query, bounds.maxQueryChars)) {
    throw new Error(
      `${RUNTIME_TOOL_NAMES.RETRIEVE}: query must be at most ${String(bounds.maxQueryChars)} Unicode code points`,
    )
  }
  const fixedHeader = [
    `source: ${ref}`,
    'kind: tailtrim-group',
    `records: ${String(published.roots.length)}`,
    '--- original tool group (jsonl) ---',
  ].join('\n')
  const scanBudget = Math.max(0, bounds.maxScanChars - codePointLength(`${fixedHeader}\n`))
  const scan = consumeChunks(renderGroupRecordChunks(published.roots), scanBudget)
  const scannedLines = splitScannedLines(scan)
  const maxLines = resolveMaxLines(requestedMaxLines)
  const selected = query === undefined || query === ''
    ? directSlice(
      scannedLines.lines,
      startLine ?? 1,
      maxLines,
      scan.complete,
      scannedLines.partialTail,
    )
    : querySlice(
      scannedLines.lines,
      query,
      maxLines,
      scan.complete,
      scannedLines.partialTail,
    )
  const header = [
    fixedHeader.split('\n').slice(0, 3).join('\n'),
    scan.complete ? '' : 'note: source scan limit reached; later records were not inspected',
    selected.omitted ? 'note: additional group records were omitted' : '',
    '--- original tool group (jsonl) ---',
  ].filter(Boolean).join('\n')
  return boundCodePoints(`${header}\n${selected.text}`, bounds.maxChars)
}

interface ScanResult {
  readonly text: string
  readonly complete: boolean
}

interface ScannedLines {
  readonly lines: readonly string[]
  readonly partialTail: boolean
}

interface Selection {
  readonly text: string
  readonly start: number
  readonly end: number
  readonly omitted: boolean
  readonly partialLine?: number
}

/** One recoverable event reduced to what the header prints. */
interface RecoverableView {
  readonly type: string
  readonly blocks: readonly ContentBlock[]
  readonly facets: readonly { readonly label: string; readonly value: string }[]
}

/**
 * Reduce one event to its recoverable text view, or `null` when the event
 * carries no readable message text.
 *
 * `tool/result` goes through the generation-gated triple view (content blocks,
 * error flag and call id move together across the 0.1.x envelope and the flat
 * 0.2.0 message). Text-bearing message events are served from their own
 * `data.message` / `data.content` shape, because a turn-tail card's promise
 * covers the whole turn — the closing assistant answer included.
 */
export function recoverableView(event: SessionEvent | undefined): RecoverableView | null {
  if (event === undefined) return null
  if (event.type === 'tool/result') {
    const resultView = viewToolResult(event.data.message)
    return {
      type: 'tool/result',
      blocks: resultView.blocks as ContentBlock[],
      facets: [
        { label: 'tool_call_id', value: String(resultView.callId) },
        { label: 'status', value: resultView.isError ? 'error' : 'completed' },
      ],
    }
  }
  if (!TEXT_EVENT_TYPES.has(event.type)) return null
  const data = event.data as unknown as {
    message?: { role?: unknown; content?: unknown }
    content?: unknown
    role?: unknown
  }
  const message = data.message ?? data
  const content = message.content
  if (!Array.isArray(content)) return null
  return {
    type: event.type,
    blocks: content as ContentBlock[],
    facets: [
      { label: 'role', value: String(message.role ?? data.role ?? 'unknown') },
    ],
  }
}

/**
 * Point at the servable seqs around a refused one.
 *
 * The card cites one pointer seq for a whole turn, so a reader that lands on a
 * `step/end` or `turn/start` between messages has no way to know which nearby
 * seqs are readable. Naming them turns a dead end into one retry.
 */
export function nearestRecoverableHint(events: readonly SessionEvent[], seq: number): string {
  const servable = events
    .filter(event => event.type === 'tool/result' || TEXT_EVENT_TYPES.has(event.type))
    .map(event => Number(event.seq))
    .filter(value => Number.isFinite(value))
  if (servable.length === 0) return 'this session has no recoverable events'
  const before = servable.filter(value => value < seq)
  const after = servable.filter(value => value > seq)
  const nearest = [
    ...(before.length === 0 ? [] : [`previous recoverable seq ${String(before[before.length - 1])}`]),
    ...(after.length === 0 ? [] : [`next recoverable seq ${String(after[0])}`]),
  ]
  const total = `recoverable events in session: ${String(servable.length)}`
  return nearest.length === 0 ? total : `${nearest.join('; ')}; ${total}`
}

function resolvePositiveInteger(name: string, value: number | undefined, fallback: number): number {  const resolved = value ?? fallback
  if (!Number.isSafeInteger(resolved) || resolved <= 0) {
    throw new TypeError(`tool-context-retrieve: ${name} must be a positive safe integer`)
  }
  return resolved
}

function resolveMaxLines(value: number | undefined): number {
  const resolved = value ?? 200
  if (!Number.isSafeInteger(resolved) || resolved < 1 || resolved > MAX_LINES) {
    throw new Error(`${RUNTIME_TOOL_NAMES.RETRIEVE}: max_lines must be an integer from 1 to ${String(MAX_LINES)}`)
  }
  return resolved
}

function scanBlocks(blocks: readonly ContentBlock[], maxChars: number): ScanResult {
  return consumeChunks(renderBlockChunks(blocks), maxChars)
}

function* renderBlockChunks(blocks: readonly ContentBlock[]): Generator<string> {
  let first = true
  for (const block of blocks) {
    if (!first) yield '\n'
    first = false
    if (block.type === 'text') yield block.text
    else yield* jsonTokens(block)
  }
}

function* renderGroupRecordChunks(roots: PublishedTailTrim['roots']): Generator<string> {
  let first = true
  for (const root of roots) {
    if (!first) yield '\n'
    first = false
    const message = root.data.message
    yield* jsonTokens({
      seq: root.seq,
      type: root.type,
      message: {
        id: message.id,
        role: message.role,
        content: message.content,
        source: message.source,
      },
    })
  }
}

function* jsonTokens(value: unknown): Generator<string> {
  if (value === null) {
    yield 'null'
    return
  }
  switch (typeof value) {
    case 'string':
      yield '"'
      for (const point of value) {
        const quoted = jsonScalar(point)
        yield quoted.slice(1, -1)
      }
      yield '"'
      return
    case 'number':
    case 'boolean':
      yield jsonScalar(value)
      return
    case 'object': {
      if (Array.isArray(value)) {
        yield '['
        for (let index = 0; index < value.length; index++) {
          if (index > 0) yield ','
          yield* jsonTokens(value[index])
        }
        yield ']'
        return
      }
      yield '{'
      let first = true
      for (const key in value) {
        if (!Object.hasOwn(value, key)) continue
        if (!first) yield ','
        first = false
        yield* jsonTokens(key)
        yield ':'
        yield* jsonTokens((value as Record<string, unknown>)[key])
      }
      yield '}'
      return
    }
    default:
    throw new TypeError(`${RUNTIME_TOOL_NAMES.RETRIEVE}: source content is not JSON-serializable`)
  }
}

function jsonScalar(value: string | number | boolean): string {
  return JSON.stringify(value)
}

function consumeChunks(chunks: Iterable<string>, maxChars: number): ScanResult {
  const output: string[] = []
  let remaining = maxChars
  for (const chunk of chunks) {
    const prefix = codePointPrefix(chunk, remaining)
    output.push(prefix.text)
    remaining -= prefix.count
    if (!prefix.complete) return { text: output.join(''), complete: false }
  }
  return { text: output.join(''), complete: true }
}

function splitScannedLines(scan: ScanResult): ScannedLines {
  const lines = scan.text.split('\n')
  const partialTail = !scan.complete && !scan.text.endsWith('\n')
  if (scan.text.endsWith('\n')) lines.pop()
  return { lines, partialTail }
}

function directSlice(
  lines: readonly string[],
  startLine: number,
  maxLines: number,
  scanComplete: boolean,
  partialTail: boolean,
): Selection {
  if (!Number.isSafeInteger(startLine) || startLine < 1) {
    throw new Error(`${RUNTIME_TOOL_NAMES.RETRIEVE}: start_line must be a positive safe integer`)
  }
  if (startLine > lines.length) {
    const reason = scanComplete ? 'outside the source line range' : 'beyond the source scan limit'
    throw new Error(`${RUNTIME_TOOL_NAMES.RETRIEVE}: start_line ${String(startLine)} is ${reason}`)
  }
  const startIndex = startLine - 1
  const selected = lines.slice(startIndex, startIndex + maxLines)
  return {
    text: selected.join('\n'),
    start: startIndex + 1,
    end: startIndex + selected.length,
    omitted: startIndex > 0 || startIndex + selected.length < lines.length || !scanComplete,
    ...partialTail && startIndex + selected.length === lines.length
      ? { partialLine: lines.length }
      : {},
  }
}

function querySlice(
  lines: readonly string[],
  query: string,
  maxLines: number,
  scanComplete: boolean,
  partialTail: boolean,
): Selection {
  const needle = query.toLowerCase()
  const chosen = new Set<number>()
  let matched = false
  let omitted = !scanComplete
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    if (line === undefined || !line.toLowerCase().includes(needle)) continue
    matched = true
    for (let row = Math.max(0, index - 2); row <= Math.min(lines.length - 1, index + 2); row++) {
      if (chosen.has(row)) continue
      if (chosen.size >= maxLines) {
        omitted = true
        continue
      }
      chosen.add(row)
    }
  }
  if (!matched) {
    return {
      text: scanComplete ? '[no matches]' : '[no matches within source scan limit]',
      start: 0,
      end: 0,
      omitted,
    }
  }
  const ordered = [...chosen].sort((a, b) => a - b)
  const rendered: string[] = []
  let previous = -2
  let start = 0
  let end = 0
  for (const index of ordered) {
    const line = lines[index]
    if (line === undefined) continue
    if (index > previous + 1) rendered.push('...')
    rendered.push(`${String(index + 1)}: ${line}`)
    if (start === 0) start = index + 1
    end = index + 1
    previous = index
  }
  return {
    text: rendered.join('\n'),
    start,
    end,
    omitted,
    ...partialTail && ordered.includes(lines.length - 1)
      ? { partialLine: lines.length }
      : {},
  }
}

function boundCodePoints(text: string, maxChars: number): string {
  const bounded = codePointPrefix(text, maxChars)
  if (bounded.complete) return text
  const marker = codePointPrefix(TRUNCATION_MARKER, maxChars)
  if (!marker.complete) return marker.text
  const body = codePointPrefix(text, maxChars - marker.count)
  return body.text + marker.text
}

function codePointPrefix(text: string, maxChars: number): {
  readonly text: string
  readonly count: number
  readonly complete: boolean
} {
  const output: string[] = []
  let count = 0
  for (const point of text) {
    if (count >= maxChars) return { text: output.join(''), count, complete: false }
    output.push(point)
    count++
  }
  return { text: output.join(''), count, complete: true }
}

function exceedsCodePointLimit(text: string, limit: number): boolean {
  let count = 0
  for (const _point of text) {
    count++
    if (count > limit) return true
  }
  return false
}

function codePointLength(text: string): number {
  let count = 0
  for (const _point of text) count++
  return count
}
