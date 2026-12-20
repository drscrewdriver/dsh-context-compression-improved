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

/**
 * Rule ids (B4: table-driven, one rule per noise class). The `runtime-context`
 * and `progress-board` families were added by plan cci-breakpoint-hot-compression
 * §三 (R3): host/plugin history injections that re-land one user/message per
 * turn and accumulate.
 */
export type NoiseRuleId = 'superseded-read' | 'progress-notice' | 'runtime-context' | 'progress-board'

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
  readonly select: (events: readonly NoiseEvent[]) => readonly NoiseEvent[]
}

/** One contiguous run of noise events, ready for one replacement append. */
export interface NoiseHit {
  readonly rule: NoiseRuleId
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

/**
 * Which history-injection class a `user/message` belongs to, if any.
 *
 * The ONE judge shared by the turn-tail noise rules and the digest ingest
 * projection (spec §三.4): two seams that each re-derived "is this injected"
 * would drift apart, and a folded-late injection would silently become a
 * summarised "thing the user said".
 * @param source - the event's `data.source` triple.
 * @returns the noise class, or undefined for a real user message.
 */
export function historyInjectionClass(
  source: NoiseEvent['source'],
): 'runtime-context' | 'progress-board' | undefined {
  const kind = source?.kind
  if (kind === 'runtime-context') return 'runtime-context'
  if (kind === 'plugin:dsh-progress-union' && source?.form !== 'notice') return 'progress-board'
  return undefined
}

/** Per-turn runtime-context snapshot (accumulates one user/message per turn). */
export function matchesRuntimeContext(event: NoiseEvent): boolean {
  return event.type === 'user/message' && historyInjectionClass(event.source) === 'runtime-context'
}

/** Per-turn progress-board injection (protocol reminders are a separate class). */
export function matchesProgressBoard(event: NoiseEvent): boolean {
  return event.type === 'user/message' && historyInjectionClass(event.source) === 'progress-board'
}

/**
 * Historical runtime-context snapshots, newest `keepRecent` kept.
 *
 * The newest snapshot is the live one: folding it would blind the agent to the
 * board it is working against. Only the piled-up older copies are noise.
 * @param keepRecent - how many newest snapshots stay verbatim (default 1).
 * @returns the rule, ready for {@link collectNoise}.
 */
export function runtimeContextRule(keepRecent = 1): NoiseRule {
  return {
    id: 'runtime-context',
    label: '[runtime-context 已折叠]',
    keepRecent,
    select: events => events.filter(matchesRuntimeContext),
  }
}

/**
 * Historical progress-board injections, newest `keepRecent` kept.
 *
 * Off by default (spec §三.3): the card's own task-board anchor carries the
 * board forward, and that anchor has to land before the raw injection can be
 * folded without creating a task-state blind spot.
 * @param keepRecent - how many newest board injections stay verbatim.
 * @returns the rule, ready for {@link collectNoise}.
 */
export function progressBoardRule(keepRecent = 1): NoiseRule {
  return {
    id: 'progress-board',
    label: '[progress-board 已折叠]',
    keepRecent,
    select: events => events.filter(matchesProgressBoard),
  }
}

/** Historical progress-union reminders, newest `keepRecent` kept (B3, default 1). */
export function progressNoticeRule(keepRecent = 1): NoiseRule {
  return {
    id: 'progress-notice',
    label: '[progress-notice 已折叠]',
    keepRecent,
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
    for (const run of contiguousRuns(foldable.map(event => event.seq))) {
      const runEvents = run
        .map(seq => bySeq.get(seq))
        .filter((event): event is NoiseEvent => event !== undefined)
      const runTokens = runEvents.reduce((sum, event) => sum + estimateTokens(event.text ?? ''), 0)
      const first = run[0]
      const last = run[run.length - 1]
      if (first === undefined || last === undefined) continue
      hits.push({ rule: rule.id, seqs: run, start: first, end: last, tokens: runTokens, label: rule.label })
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

/** Minimal raw-event shape the noise projection reads (session log events). */
export interface NoiseProjectionEvent {
  readonly seq?: unknown
  readonly type?: unknown
  readonly data?: {
    readonly source?: unknown
    readonly message?: unknown
  }
}

/** Callback bag the projection needs from the wiring site. */
export interface NoiseProjectionOptions {
  /** Plain text of one event, computed by the caller's own content projection. */
  readonly textOf: (event: NoiseProjectionEvent) => string
  /** Resolve a tool call id to its name and raw argument JSON. */
  readonly callInfo: (callId: string | undefined) => { name: string, argsJson: string } | undefined
}

/**
 * Project raw session events into the events a noise rule can see.
 *
 * The `source` triple is passed through verbatim: it is the ONLY judge of the
 * `runtime-context` / `progress-board` classes (spec §三.5). Dropping it here
 * would leave those rules silently matching nothing — the failure mode this
 * function exists to make assertable.
 * @param events - raw session-log events, seq order.
 * @param options - text projection and call-id resolution.
 * @returns the projected noise events (user/assistant/tool results only).
 */
export function projectNoiseEvents(
  events: readonly NoiseProjectionEvent[],
  options: NoiseProjectionOptions,
): NoiseEvent[] {
  const out: NoiseEvent[] = []
  for (const event of events) {
    const seq = event.seq
    if (typeof seq !== 'number') continue
    const type = event.type as string
    if (type !== 'user/message' && type !== 'tool/result' && type !== 'assistant/message') continue
    const data = event.data
    const source = data?.source as NoiseEvent['source']
    const message = data?.message as { readonly toolCallId?: unknown } | undefined
    const callId = message?.toolCallId
    const info = options.callInfo(typeof callId === 'string' ? callId : undefined)
    out.push({
      seq,
      type,
      text: options.textOf(event),
      ...(source === undefined ? {} : { source }),
      ...(info === undefined ? {} : { toolName: info.name, argsJson: info.argsJson }),
    })
  }
  return out
}
