/**
 * Turn-tail pre-processing noise rules (plan turntail-fix, spec B).
 *
 * The turn-tail pass excludes CROSS-TURN accumulated noise before the card is
 * built — the same place and the same way historical file reads are excluded:
 *
 *   1. `superseded-read` — an older read of a path that a later read on the
 *      surface already superseded;
 *   2. `progress-notice` — the progress-union protocol reminder injected once
 *      per turn while its board is off (883 chars / ~347 tok each; a real
 *      session held 7 of them at once, 2.4k tok, until native compaction ate
 *      them wholesale).
 *
 * A rule selects whole events, the plan merges contiguous seqs into one
 * replacement range per run, and the card assembly skips every excluded seq.
 * Only events that are CURRENT surface nodes are selectable: a replacement can
 * only shadow what the surface still holds.
 *
 * @module runtime/turn-tail/noise
 */
import { estimateTokens } from '../sediment-card.ts'
import { isReadToolName } from '../triage/masks.ts'
import { pathFromArgs, readRangeFromArgs, type ReadRange } from './delta.ts'

/** Rule ids the first release ships (B4: table-driven, one rule per noise class). */
export type NoiseRuleId = 'superseded-read' | 'progress-notice'

/** Minimal projection of one surface event for noise selection. */
export interface NoiseEvent {
  readonly seq: number
  readonly type: string
  /** user/message provenance triple (progress-union notices carry it). */
  readonly source?: {
    readonly kind?: string
    readonly form?: string
    readonly summary?: string
  }
  readonly toolName?: string
  readonly argsJson?: string
  readonly text?: string
  /**
   * Raw event data, carried so a replacement can be cloned from the original
   * event (turn / step / message.toolCallId / isError) instead of invented.
   */
  readonly data?: Record<string, unknown>
}

/** What the wiring site can see: the log projection plus the live surface. */
export interface NoiseScan {
  readonly events: readonly NoiseEvent[]
  readonly surfaceSeqs: readonly number[]
}

/** One noise class. `select` gets the whole projection because noise is cross-turn. */
export interface NoiseRule {
  readonly id: NoiseRuleId
  readonly label: string
  /** Keep the newest N selected events verbatim (0 = fold all). */
  readonly keepRecent: number
  /**
   * Event type the replacement is written as. A rule selecting `tool/result`
   * MUST replace in place: an assistant message that declares N tool calls has
   * to stay answered by N results, and a `user/message` replacement makes the
   * adapter serialize N calls against N-1 results (INVALID_REQUEST).
   */
  readonly replacementKind: 'user-message' | 'tool-result'
  /**
   * Whether contiguous seqs collapse into ONE replacement. Must be false for
   * `tool-result` rules: merging M results into one drops M-1 of them, which
   * is the same fault reached by another road.
   */
  readonly mergeRuns: boolean
  readonly select: (events: readonly NoiseEvent[]) => readonly NoiseEvent[]
}

/** One contiguous run of noise events, ready for one replacement append. */
export interface NoiseHit {
  readonly rule: NoiseRuleId
  readonly replacementKind: 'user-message' | 'tool-result'
  readonly seqs: readonly number[]
  readonly start: number
  readonly end: number
  readonly tokens: number
  readonly label: string
}

export interface NoisePlan {
  readonly hits: readonly NoiseHit[]
  readonly excludedSeqs: ReadonlySet<number>
  readonly tokens: number
  readonly rules: readonly NoiseRuleId[]
}

/** The exact provenance triple of a progress-union protocol reminder (B2). */
export function matchesProgressNotice(event: NoiseEvent): boolean {
  if (event.type !== 'user/message') return false
  const source = event.source
  return source?.kind === 'plugin:dsh-progress-union'
    && source.form === 'notice'
    && source.summary === '任务进度上报协议'
}

/** Historical progress-union reminders, newest `keepRecent` kept (B3, default 1). */
export function progressNoticeRule(keepRecent = 1): NoiseRule {
  return {
    id: 'progress-notice',
    label: '[progress-notice 已折叠]',
    keepRecent,
    replacementKind: 'user-message',
    mergeRuns: true,
    select: events => events.filter(matchesProgressNotice),
  }
}

/** Read-family event with its path and coverage window resolved. */
interface ReadCandidate {
  readonly event: NoiseEvent
  readonly path: string
  readonly range?: ReadRange
}

function readCandidates(events: readonly NoiseEvent[]): ReadCandidate[] {
  const out: ReadCandidate[] = []
  for (const event of events) {
    if (event.type !== 'tool/result' || !isReadToolName(event.toolName ?? '')) continue
    const path = pathFromArgs(event.argsJson)
    if (path === undefined) continue
    const range = readRangeFromArgs(event.argsJson)
    out.push({ event, ...(range === undefined ? {} : { range }), path })
  }
  return out
}

/**
 * Whether a later read on the same path already superseded this one — the
 * shared predicate the historical-read aging path and this rule both use.
 */
export function isSupersededRead(
  candidate: { readonly path: string; readonly range?: ReadRange },
  laterReads: readonly { readonly path: string; readonly range?: ReadRange }[],
): boolean {
  for (const later of laterReads) {
    if (later.path !== candidate.path) continue
    if (later.range === undefined) return true
    if (candidate.range === undefined) continue
    const aOffset = candidate.range.offset ?? 0
    const aLimit = candidate.range.limit
    if (aLimit === undefined) continue
    const bOffset = later.range.offset ?? 0
    const bLimit = later.range.limit
    if (bOffset <= aOffset && (bLimit === undefined || bOffset + bLimit >= aOffset + aLimit)) return true
  }
  return false
}

/** Historical file reads superseded by a later read of the same path. */
export function supersededReadRule(keepRecent = 0): NoiseRule {
  return {
    id: 'superseded-read',
    label: '[superseded-read 已折叠]',
    keepRecent,
    replacementKind: 'tool-result',
    mergeRuns: false,
    select: events => {
      const candidates = readCandidates(events)
      const selected: NoiseEvent[] = []
      for (let index = 0; index < candidates.length; index += 1) {
        const candidate = candidates[index]
        if (candidate === undefined) continue
        const later = candidates.slice(index + 1)
        if (isSupersededRead(candidate, later)) selected.push(candidate.event)
      }
      return selected
    },
  }
}

/** Merge an ascending seq list into contiguous runs. */
function contiguousRuns(seqs: readonly number[]): number[][] {
  const runs: number[][] = []
  for (const seq of [...seqs].sort((a, b) => a - b)) {
    const last = runs[runs.length - 1]
    const previous = last?.[last.length - 1]
    if (last !== undefined && previous !== undefined && seq === previous + 1) last.push(seq)
    else runs.push([seq])
  }
  return runs
}

/**
 * Collect the noise plan for one turn. Only current surface nodes are
 * selectable; `keepRecent` drops the newest selected events per rule.
 */
export function collectNoise(
  scan: NoiseScan,
  _turn: number,
  rules: readonly NoiseRule[],
): NoisePlan {
  const onSurface = new Set(scan.surfaceSeqs)
  const bySeq = new Map<number, NoiseEvent>()
  for (const event of scan.events) {
    if (onSurface.has(event.seq)) bySeq.set(event.seq, event)
  }
  const visible = [...bySeq.values()].sort((a, b) => a.seq - b.seq)
  const excludedSeqs = new Set<number>()
  const hits: NoiseHit[] = []
  let tokens = 0
  for (const rule of rules) {
    const selected = [...rule.select(visible)]
      .filter(event => onSurface.has(event.seq))
      .sort((a, b) => a.seq - b.seq)
    const keep = Math.max(0, rule.keepRecent)
    const foldable = keep === 0 ? selected : selected.slice(0, Math.max(0, selected.length - keep))
    // R2: a tool/result rule never merges — each seq is its own replacement,
    // because merging would answer N declared calls with fewer than N results.
    const runs = rule.mergeRuns
      ? contiguousRuns(foldable.map(event => event.seq))
      : foldable.map(event => [event.seq])
    for (const run of runs) {
      const runEvents = run
        .map(seq => bySeq.get(seq))
        .filter((event): event is NoiseEvent => event !== undefined)
      const runTokens = runEvents.reduce((sum, event) => sum + estimateTokens(event.text ?? ''), 0)
      const first = run[0]
      const last = run[run.length - 1]
      if (first === undefined || last === undefined) continue
      hits.push({
        rule: rule.id,
        replacementKind: rule.replacementKind,
        seqs: run,
        start: first,
        end: last,
        tokens: runTokens,
        label: rule.label,
      })
      for (const seq of run) excludedSeqs.add(seq)
      tokens += runTokens
    }
  }
  return { hits, excludedSeqs, tokens, rules: rules.map(rule => rule.id) }
}

/** Why one tool result counts as noise for the per-turn digest (plan Phase 2). */
export type ToolResultNoiseReason = 'superseded-read' | 'bulk-read'

/** Classification of one tool result body for the digest pre-processing step. */
export interface ToolResultClass {
  /** True when the body may be replaced by a `[noise: …]` locator line. */
  readonly noise: boolean
  /** Line count of the original body (survives masking). */
  readonly lines: number
  /** Meter of the original body. */
  readonly tokens: number
  readonly reason?: ToolResultNoiseReason
  readonly path?: string
}

/** Default body size above which a read-family result is bulk noise. */
export const DIGEST_BULK_READ_TOKENS = 1_200

/**
 * Shared tool-result classifier: the turn-tail noise rules and the per-turn
 * digest pre-processing both decide "is this body worth keeping verbatim"
 * through this one function, so the two seams can never drift.
 * @param toolName - name of the tool that produced the result.
 * @param text - the result body.
 * @param options - turn-local context: a later read of the same path, and the
 * bulk threshold (defaults to {@link DIGEST_BULK_READ_TOKENS}).
 * @returns whether the body is noise, plus the exact size that must survive.
 */
export function classifyToolResult(
  toolName: string,
  text: string,
  options: { readonly superseded?: boolean, readonly bulkTokens?: number, readonly path?: string } = {},
): ToolResultClass {
  const lines = text === '' ? 0 : text.split('\n').length
  const tokens = estimateTokens(text)
  const base = { lines, tokens, ...(options.path === undefined ? {} : { path: options.path }) }
  if (!isReadToolName(toolName)) return { noise: false, ...base }
  if (options.superseded === true) return { noise: true, reason: 'superseded-read', ...base }
  const bulk = options.bulkTokens ?? DIGEST_BULK_READ_TOKENS
  if (tokens >= bulk) return { noise: true, reason: 'bulk-read', ...base }
  return { noise: false, ...base }
}
