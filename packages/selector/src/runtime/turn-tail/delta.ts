/**
 * Turn delta extraction (plan turntail-fix, task_1.1).
 *
 * Pure function: one turn's projected surface events in, the material a
 * turn-tail card needs out — segments in time order, redundancy verdicts,
 * verbatim error lines, the set of events the replacement may shadow, and the
 * turn's closing body.
 *
 * Host-free by construction: the wiring site projects real session events into
 * `SurfaceEvent` (the sediment-span shape) and flags rich blocks; nothing here
 * touches a session, a model, or disk.
 *
 * Redundancy rules (spec A2.3), all scoped to THIS turn only:
 *   1. same path read several times → keep the last; a write to the same path
 *      between reads keeps the last read before AND after the write;
 *   2. a subset read (offset/limit fragment) covered by a later full read on
 *      the same path is redundant;
 *   3. same tool + byte-identical arguments repeated → keep the last only.
 *
 * Error capture (spec A2.1) is verbatim and independent of segment grouping:
 * the `linePool` families plus explicit non-zero exit-code lines, deduped by
 * exact text, never rewritten.
 *
 * @module runtime/turn-tail/delta
 */
import type { SurfaceEvent } from '../sediment-span.ts'
import { estimateTokens } from '../sediment-card.ts'
import { linePool, type LineRule } from '../triage/signals.ts'
import { isReadToolName, isWriteToolName } from '../triage/masks.ts'
import { CODE_MODE_OMNIBUS_TOOL_NAMES } from '../tool-names.ts'

/** Segment families the card groups by (spec). */
export type SegmentKind = 'read' | 'write' | 'exec' | 'assistant' | 'error' | 'rich'

/** Read coverage window parsed from call arguments (subset-coverage rule). */
export interface ReadRange {
  readonly offset?: number
  readonly limit?: number
}

/** One compressed segment of the turn. */
export interface DeltaSegment {
  readonly kind: SegmentKind
  readonly seqs: readonly number[]
  readonly toolName?: string
  readonly path?: string
  readonly argsJson?: string
  readonly readRange?: ReadRange
  /** Byte-identical arguments key (rule 3); absent for non-tool segments. */
  readonly argsKey?: string
  readonly facts: readonly string[]
  readonly textTokens: number
  /** Extra same-path reads folded into this segment by the redundancy rules. */
  readonly merged?: number
}

/**
 * One rich-content family found in this turn (plan cci-absorb-2026-12 R6).
 * `seqs` is filled from the owning event; the projection layer supplies the
 * rest through {@link RichBlockInfo}.
 */
export interface RichBlockFact {
  readonly type: string
  readonly count: number
  readonly seqs: readonly number[]
  /** Local path only when the attachment is readable here; never guessed. */
  readonly locality: 'local' | 'remote' | 'unknown'
  readonly path?: string
}

/** What the projection layer reports per event (the delta adds the seq). */
export interface RichBlockInfo {
  readonly type: string
  readonly count: number
  readonly locality: 'local' | 'remote' | 'unknown'
  readonly path?: string
}

/** Everything the card assembly needs for one turn. */
export interface TurnDelta {
  readonly turn: number
  readonly segments: readonly DeltaSegment[]
  readonly redundantSeqs: readonly number[]
  readonly errorLines: readonly { readonly seq: number; readonly line: string }[]
  readonly omittedSeqs: readonly number[]
  readonly closingText: string
  /**
   * Rich content facts (R6). The card now degrades a rich block to ONE
   * placeholder line instead of dropping the whole turn; only a rich-only turn
   * still skips (no compactable segment at all).
   */
  readonly hasRichBlocks: boolean
  /** Optional so hand-built deltas written before R6 stay type-valid. */
  readonly richBlocks?: readonly RichBlockFact[]
}

/** Projected event plus the facts the projection layer supplies. */
export type TurnDeltaEvent = SurfaceEvent & {
  readonly hasRichBlocks?: boolean
  readonly richBlocks?: readonly RichBlockInfo[]
  /** Provenance of a user/message, used by the R2 human-user discriminator. */
  readonly source?: { readonly kind?: unknown, readonly rpcId?: unknown }
}

/**
 * Omnibus / code-mode runners (plan cci-segment-denoise task_P5). The literal
 * list lives in `tool-names.ts` so the exec-line classifier, the PTC detector
 * and the retrieval guidance can never drift apart across host renames.
 */
const OMNIBUS_TOOLS: ReadonlySet<string> = new Set(CODE_MODE_OMNIBUS_TOOL_NAMES)

const EXEC_TOOLS = /^(exec|shell|run|bash|sh|pwsh|powershell|terminal|cmd)$/i

/** Whether a tool name is an omnibus runner (run_code / code_run). */
export function isOmnibusToolName(name: string): boolean {
  return OMNIBUS_TOOLS.has(name)
}

/**
 * Boilerplate headers a `code` argument starts with. Printing them was the
 * measured defect: 5 sampled cards carried `const fs = await import(...)`
 * 67/67, 61/61, 68/68, 54/54, 69/69 times, while the omnibus call's own
 * `description` was present in 867/867 calls and unique within every card.
 */
const CODE_BOILERPLATE = /^(?:const|let|var|async|await|import|export|function|class|return|\/\/|\/\*|#!)/

/** First line of a `code` argument that is not boilerplate; '' when none. */
export function meaningfulCodeLine(code: string): string {
  for (const raw of code.split('\n')) {
    const line = raw.trim()
    if (line === '') continue
    if (CODE_BOILERPLATE.test(line)) continue
    return line.length > 80 ? `${line.slice(0, 80)} …` : line
  }
  return ''
}

/**
 * Block types that are NOT rich content: they carry no attachment and the card
 * may be built over them.
 *
 * `reasoning`/`thinking` MUST be here. Real-corpus replay found 521 reasoning
 * blocks across 577 assistant messages on this host, so treating them as "rich"
 * skipped EVERY card with reason `rich-blocks` — the feature never landed a
 * single turn card on a reasoning model (spec's rich-block fail-open is for
 * images/attachments, not for the model's scratchpad).
 */
const NON_RICH_BLOCK_TYPES = new Set(['text', 'tool-call', 'reasoning', 'thinking'])

/**
 * Rich blocks in one content array, family-grouped, with the ONLY locality the
 * card is allowed to promise: `local` means a path this host can open.
 * @param content - a message content value (string, block array, or unknown).
 * @returns one fact per rich family; empty for text-only content.
 */
export function richBlockFactsOf(content: unknown): RichBlockInfo[] {
  if (!Array.isArray(content)) return []
  const facts: RichBlockInfo[] = []
  for (const block of content) {
    const record = block as { readonly type?: unknown, readonly source?: unknown, readonly url?: unknown } | null
    const type = record?.type
    if (typeof type !== 'string' || NON_RICH_BLOCK_TYPES.has(type)) continue
    const source = record?.source as { readonly kind?: unknown, readonly path?: unknown } | undefined
    const url = record?.url
    let locality: RichBlockInfo['locality'] = 'unknown'
    let path: string | undefined
    if (source?.kind === 'path' && typeof source.path === 'string' && source.path !== '') {
      locality = 'local'
      path = source.path
    } else if (typeof url === 'string' && url.startsWith('file://')) {
      locality = 'local'
      path = decodeURIComponent(url.slice('file://'.length))
    } else if (source !== undefined || url !== undefined) {
      locality = 'remote'
    }
    facts.push({ type, count: 1, locality, ...(path === undefined ? {} : { path }) })
  }
  const grouped = new Map<string, RichBlockInfo>()
  for (const fact of facts) {
    const key = `${fact.type}\0${fact.locality}\0${fact.path ?? ''}`
    const existing = grouped.get(key)
    grouped.set(key, existing === undefined ? fact : { ...existing, count: existing.count + 1 })
  }
  return [...grouped.values()]
}

/** Whether a content array holds a block that must fail the whole card open. */
export function hasRichContentBlocks(content: unknown): boolean {
  if (!Array.isArray(content)) return false
  return content.some(block => {
    const type = (block as { readonly type?: unknown } | null)?.type
    return typeof type === 'string' && !NON_RICH_BLOCK_TYPES.has(type)
  })
}

/** Visible text of a content array: plain text blocks only (reasoning is not a message). */
export function visibleTextOf(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter(block => (block as { readonly type?: unknown } | null)?.type === 'text')
    .map(block => (block as { readonly text?: unknown }).text)
    .filter((text): text is string => typeof text === 'string')
    .join('\n')
}

const EXIT_CODE_LINE = /\[exit code:\s*(?!0\b)-?\d+\s*\]|\[Command finished with exit code\s+(?!0\b)-?\d+\]|^exit_code=\s*(?!0\b)-?\d+$/

/** First non-empty line of a tool result, capped. */
function firstLine(text: string, cap = 120): string {
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (line !== '') return line.length > cap ? `${line.slice(0, cap)} …` : line
  }
  return ''
}

/** First sentence (or first line) of assistant text, capped. */
export function firstSentence(text: string, cap = 160): string {
  const collapsed = text.replace(/\s+/g, ' ').trim()
  if (collapsed === '') return ''
  const cjkStop = collapsed.search(/[。！？；]/)
  const latinStop = collapsed.search(/[.!?](?:\s|$)/)
  const stops = [cjkStop, latinStop].filter(index => index >= 0)
  const stop = stops.length === 0 ? -1 : Math.min(...stops)
  const sentence = stop >= 0 ? collapsed.slice(0, stop + 1) : collapsed
  return sentence.length > cap ? `${sentence.slice(0, cap)} …` : sentence
}

/** Line count of a read result, gutter-aware (host prefixes `N: `). */
function readLineCount(text: string): number {
  let count = 0
  for (const raw of text.split('\n')) {
    if (raw.trim() !== '') count += 1
  }
  return count
}

function argumentField(argsJson: string | undefined, keys: readonly string[]): unknown {
  if (argsJson === undefined || argsJson === '') return undefined
  try {
    const parsed: unknown = JSON.parse(argsJson)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined
    const record = parsed as Record<string, unknown>
    for (const key of keys) {
      if (record[key] !== undefined) return record[key]
    }
    return undefined
  } catch {
    return undefined
  }
}

/** Read the call's target path from its arguments (file_path/path/filePath). */
export function pathFromArgs(argsJson: string | undefined): string | undefined {
  const value = argumentField(argsJson, ['file_path', 'path', 'filePath'])
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

/** Read the call's offset/limit window when both look numeric. */
export function readRangeFromArgs(argsJson: string | undefined): ReadRange | undefined {
  const offset = argumentField(argsJson, ['offset'])
  const limit = argumentField(argsJson, ['limit'])
  const patch = (value: unknown): number | undefined =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
  const offsetValue = patch(offset)
  const limitValue = patch(limit)
  if (offsetValue === undefined && limitValue === undefined) return undefined
  return {
    ...(offsetValue === undefined ? {} : { offset: offsetValue }),
    ...(limitValue === undefined ? {} : { limit: limitValue }),
  }
}

/** Verbatim failure lines for one event: rule families plus non-zero exit codes. */
export function verbatimFailureLines(
  text: string,
  seq: number,
  role: 'tool' | 'assistant',
  rules: readonly LineRule[] | undefined,
): string[] {
  const pool = linePool(text, {
    seq,
    role,
    hardFailure: false,
    ...(rules === undefined ? {} : { extraPatterns: rules }),
  }).map(line => line.text)
  const exits: string[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (EXIT_CODE_LINE.test(line)) exits.push(line)
  }
  return [...pool, ...exits]
}

/**
 * The label one exec-family call shows in the card (plan cci-segment-denoise
 * task_P4). Priority: `description` (the omnibus runner's own semantic label)
 * → `command`/`cmd` → `script` → a non-boilerplate line of `code`.
 *
 * Why `description` first: `run_code`/`code_run` carry ONLY `code` +
 * `description`; printing `code` emitted the same import preamble on every
 * card (67/67 … 69/69 sampled), i.e. zero information. `description` was
 * present in 867/867 calls and never repeated inside a card.
 * @param name - tool name.
 * @param argsJson - raw call arguments.
 * @returns the label, or '' when nothing meaningful can be shown (the caller
 * then omits the line entirely rather than echoing a script header).
 */
export function execCommandLabel(name: string, argsJson: string | undefined): string {
  const description = argumentField(argsJson, ['description', 'summary', 'title'])
  if (typeof description === 'string' && description.trim() !== '') {
    return description.trim().replace(/\s+/gu, ' ').slice(0, 80)
  }
  const command = argumentField(argsJson, ['command', 'cmd'])
  if (typeof command === 'string' && command.trim() !== '') return command.trim().slice(0, 80)
  const script = argumentField(argsJson, ['script'])
  if (typeof script === 'string' && script.trim() !== '') return script.trim().slice(0, 80)
  if (!isOmnibusToolName(name)) return ''
  const code = argumentField(argsJson, ['code'])
  return typeof code === 'string' ? meaningfulCodeLine(code) : ''
}

/** Tool-result segment for the three grouped families. */
function toolSegment(event: TurnDeltaEvent): DeltaSegment | null {
  const name = event.toolName ?? ''
  const text = event.text ?? ''
  if (isReadToolName(name)) {
    const path = pathFromArgs(event.argsJson) ?? firstLine(text, 80)
    const range = readRangeFromArgs(event.argsJson)
    return {
      kind: 'read',
      seqs: [event.seq],
      toolName: name,
      ...(path === '' ? {} : { path }),
      ...(event.argsJson === undefined ? {} : { argsJson: event.argsJson }),
      ...(range === undefined ? {} : { readRange: range }),
      ...(event.argsJson === undefined ? {} : { argsKey: `${name}\u0000${event.argsJson}` }),
      facts: [`${readLineCount(text)} 行`],
      textTokens: estimateTokens(text),
    }
  }
  if (isWriteToolName(name)) {
    const path = pathFromArgs(event.argsJson)
    return {
      kind: 'write',
      seqs: [event.seq],
      toolName: name,
      ...(path === undefined ? {} : { path }),
      ...(event.argsJson === undefined ? {} : { argsJson: event.argsJson }),
      ...(event.argsJson === undefined ? {} : { argsKey: `${name}\u0000${event.argsJson}` }),
      facts: [path === undefined ? firstLine(text, 80) : path],
      textTokens: estimateTokens(text),
    }
  }
  const exec = EXEC_TOOLS.test(name) || isOmnibusToolName(name)
  return {
    kind: 'exec',
    seqs: [event.seq],
    toolName: name,
    ...(event.argsJson === undefined ? {} : { argsJson: event.argsJson }),
    ...(event.argsJson === undefined ? {} : { argsKey: `${name}\u0000${event.argsJson}` }),
    facts: [
      ...(execCommandLabel(name, event.argsJson) === ''
        ? (exec ? [] : [name === '' ? 'tool' : name])
        : [execCommandLabel(name, event.argsJson)]),
      firstLine(text, 120),
    ],
    textTokens: estimateTokens(text),
  }
}

/** Rule 3: byte-identical tool + arguments repeats keep the last occurrence. */
function dropDuplicateCalls(segments: readonly DeltaSegment[]): Set<number> {
  const redundant = new Set<number>()
  const lastByKey = new Map<string, number>()
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index]
    // Reads are governed by the per-path rules: an identical read AFTER a
    // write is a different fact (the file may have changed), so rule 3 skips
    // them entirely.
    if (segment?.kind === 'read') continue
    const key = segment?.argsKey
    if (key === undefined || key === '') continue
    const previous = lastByKey.get(key)
    if (previous !== undefined) redundant.add(previous)
    lastByKey.set(key, index)
  }
  return redundant
}

/** Rules 1 + 2: per-path read folding with write interruption and subset coverage. */
function dropSupersededReads(segments: readonly DeltaSegment[], redundant: Set<number>): void {
  const pending = new Map<string, number[]>()
  for (let index = 0; index < segments.length; index += 1) {
    if (redundant.has(index)) continue
    const segment = segments[index]
    if (segment === undefined) continue
    if (segment.kind === 'read' && segment.path !== undefined) {
      const bucket = pending.get(segment.path) ?? []
      bucket.push(index)
      pending.set(segment.path, bucket)
      continue
    }
    if (segment.kind === 'write' && segment.path !== undefined) {
      const bucket = pending.get(segment.path) ?? []
      // Rule 1: the pre-write read stays; only older duplicates of it fold.
      for (const older of bucket.slice(0, -1)) redundant.add(older)
      pending.set(segment.path, [])
    }
  }
  for (const bucket of pending.values()) {
    for (const older of bucket.slice(0, -1)) redundant.add(older)
  }
  // Rule 2: a later full read (or a covering window) supersedes earlier reads.
  const readsByPath = new Map<string, number[]>()
  for (let index = 0; index < segments.length; index += 1) {
    if (redundant.has(index)) continue
    const segment = segments[index]
    if (segment?.kind !== 'read' || segment.path === undefined) continue
    const bucket = readsByPath.get(segment.path) ?? []
    bucket.push(index)
    readsByPath.set(segment.path, bucket)
  }
  for (const bucket of readsByPath.values()) {
    for (let later = 1; later < bucket.length; later += 1) {
      const laterIndex = bucket[later]
      if (laterIndex === undefined) continue
      const laterSegment = segments[laterIndex]
      if (laterSegment === undefined) continue
      const laterFull = laterSegment.readRange === undefined
      for (let earlier = 0; earlier < later; earlier += 1) {
        const earlierIndex = bucket[earlier]
        if (earlierIndex === undefined || redundant.has(earlierIndex)) continue
        const earlierSegment = segments[earlierIndex]
        if (earlierSegment === undefined) continue
        // Only a SUBSET read can be superseded this way: a full read is a
        // distinct fact (especially across an intervening write).
        const covered = earlierSegment.readRange !== undefined && (laterFull || (() => {
          const aOffset = earlierSegment.readRange?.offset ?? 0
          const aLimit = earlierSegment.readRange?.limit
          if (aLimit === undefined) return false
          const bOffset = laterSegment.readRange?.offset ?? 0
          const bLimit = laterSegment.readRange?.limit
          return bOffset <= aOffset && (bLimit === undefined || bOffset + bLimit >= aOffset + aLimit)
        })())
        if (covered) redundant.add(earlierIndex)
      }
    }
  }
}

/**
 * Compute one turn's delta. Never throws; every shape decision fails open
 * toward "less compression" (kept segments, kept lines).
 */
export function computeTurnDelta(
  events: readonly TurnDeltaEvent[],
  turn: number,
  rules?: readonly LineRule[],
): TurnDelta {
  const segments: DeltaSegment[] = []
  const errorLines: { seq: number; line: string }[] = []
  const omittedSeqs: number[] = []
  const seenLines = new Set<string>()
  let closingText = ''
  let hasRichBlocks = false
  const richBlocks: RichBlockFact[] = []

  const pushLines = (text: string, seq: number, role: 'tool' | 'assistant'): void => {
    for (const line of verbatimFailureLines(text, seq, role, rules)) {
      if (seenLines.has(line)) continue
      seenLines.add(line)
      errorLines.push({ seq, line })
    }
  }

  for (const event of events) {
    if (event.hasRichBlocks === true) hasRichBlocks = true
    for (const info of event.richBlocks ?? []) {
      richBlocks.push({ ...info, seqs: [event.seq] })
    }
    if (event.type === 'turn/end' || event.type === 'user/message') continue
    omittedSeqs.push(event.seq)
    pushLines(event.text ?? '', event.seq, event.type === 'assistant/message' ? 'assistant' : 'tool')
    if (event.type === 'assistant/message') {
      if (event.text.trim() === '') continue
      if ((event.toolCalls ?? 0) === 0) closingText = event.text.trim()
      segments.push({
        kind: 'assistant',
        seqs: [event.seq],
        facts: [firstSentence(event.text)],
        textTokens: estimateTokens(event.text),
      })
      continue
    }
    if (event.type === 'tool/result') {
      const segment = toolSegment(event)
      if (segment !== null) segments.push(segment)
    }
  }
  // ── redundancy: rule 3 first (identical calls), then rules 1+2 per path ──
  const redundantSegments = dropDuplicateCalls(segments)
  dropSupersededReads(segments, redundantSegments)

  const kept: DeltaSegment[] = []
  const redundantSeqs: number[] = []
  const foldedByPath = new Map<string, number>()
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index]
    if (segment === undefined) continue
    if (!redundantSegments.has(index)) continue
    redundantSeqs.push(...segment.seqs)
    if (segment.path !== undefined) {
      foldedByPath.set(segment.path, (foldedByPath.get(segment.path) ?? 0) + 1)
    }
  }
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index]
    if (segment === undefined || redundantSegments.has(index)) continue
    const folded = segment.path === undefined ? 0 : foldedByPath.get(segment.path) ?? 0
    kept.push(folded === 0
      ? segment
      : { ...segment, merged: (segment.merged ?? 1) + folded })
  }
  return {
    turn,
    segments: kept,
    redundantSeqs,
    errorLines,
    omittedSeqs,
    closingText,
    hasRichBlocks,
    richBlocks,
  }
}
