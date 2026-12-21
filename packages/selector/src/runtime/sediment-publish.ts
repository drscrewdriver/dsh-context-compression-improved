/**
 * Sediment publication (plan cci-sedimentation-triage, Phase 3, T3.5/T3.6).
 *
 * The commit transaction mirrors the proven TailTrim publication shape
 * (pruner.ts L2386-2406): a `compaction/prune` manifest event, then ONE
 * `user/message` replacement carrying `surfaceOp: replace` and
 * `sourceEventSeqs`, through the generation-gated message builder so 0.1.x
 * and 0.2.x hosts accept the same code path. The shortening proof (M7) runs
 * BEFORE any append — a card that does not shrink the span is refused, and
 * nothing half-committed can exist.
 *
 * The session is injected as a minimal interface so the transaction is
 * unit-testable without a host; the wiring site passes the real session.
 */
import { tailTrimMessage } from './tail-trim.ts'
import { renderTurnCard } from './sediment-card.ts'
import { sessionEvents } from './session-events.ts'
import type { TurnCardDraft } from './triage/types.ts'

export interface PublishTarget {
  append(type: 'compaction/prune', data: Record<string, unknown>): { seq: number }
  append(type: 'user/message', message: unknown, options?: Record<string, unknown>): { seq: number }
}

export interface PublishResult {
  readonly ok: boolean
  readonly reason: string
  readonly manifestSeq?: number
  readonly replacementSeq?: number
}

export interface PublishSpan {
  readonly startSeq: number
  readonly endSeq: number
  readonly shadowedSeqs: readonly number[]
}

/**
 * Shape of one span relative to tool-call/tool-result pairing (#17).
 *
 *  - `plain`          no orphaned result: an ordinary span, or a complete
 *                     assistant tool-call group (assistant + its results).
 *  - `split`          a tool-call inside the span whose result is outside it:
 *                     replacing the span would delete the call and leave its
 *                     result dangling.
 *  - `mixed`          orphaned result(s) next to non-tool events: replacing
 *                     them with one text card would drop the results while
 *                     their calls stay alive.
 *  - `orphan-results` only tool/result events whose call is outside the span:
 *                     a `user/message` card over them breaks pairing; the only
 *                     legal replacement is a per-result `tool/result` stub
 *                     inside an open turn (superseded-read pre-step fold).
 */
export type SpanShape = 'plain' | 'split' | 'mixed' | 'orphan-results'

/** True when the event snapshot currently ends inside an open turn. */
export function openTurnOf(events: readonly unknown[]): boolean {
  let open = false
  for (const raw of events) {
    if (raw === null || typeof raw !== 'object') continue
    const type = (raw as { type?: unknown }).type
    if (type === 'turn/start') open = true
    else if (type === 'turn/end') open = false
  }
  return open
}

/**
 * Classify the span a `user/message` replacement would shadow (#17 guard).
 * Calls and results are both restricted to the span's seqs: a call outside
 * the span whose result is inside is an orphan; a call inside whose result is
 * outside is a split. A missing/unreadable snapshot classifies as `plain`
 * (legacy behaviour; a real Session always has `snapshotEvents()`).
 */
export function classifySpan(events: readonly unknown[], seqs: readonly number[]): SpanShape {
  const inSpan = new Set(seqs)
  const calls = new Set<string>()
  const results: Array<{ readonly seq: number; readonly callId: string | undefined }> = []
  let nonToolEvents = 0
  let spanEvents = 0
  for (const raw of events) {
    if (raw === null || typeof raw !== 'object') continue
    const event = raw as {
      readonly seq?: unknown
      readonly type?: unknown
      readonly data?: { readonly message?: { readonly toolCallId?: unknown; readonly content?: unknown } }
    }
    const seq = Number(event.seq)
    if (!Number.isFinite(seq) || !inSpan.has(seq)) continue
    spanEvents += 1
    if (event.type === 'tool/result') {
      const callId = event.data?.message?.toolCallId
      results.push({ seq, callId: typeof callId === 'string' ? callId : undefined })
      continue
    }
    nonToolEvents += 1
    if (event.type !== 'assistant/message') continue
    const content = event.data?.message?.content
    if (!Array.isArray(content)) continue
    for (const block of content) {
      if (block === null || typeof block !== 'object') continue
      const record = block as { readonly type?: unknown; readonly id?: unknown }
      if (record.type === 'tool-call' && typeof record.id === 'string') calls.add(record.id)
    }
  }
  if (spanEvents === 0) return 'plain'
  const resultIds = new Set<string>()
  for (const result of results) {
    if (result.callId !== undefined) resultIds.add(result.callId)
  }
  for (const id of calls) {
    if (!resultIds.has(id)) return 'split'
  }
  const orphan = results.some(result => result.callId === undefined || !calls.has(result.callId))
  if (!orphan) return 'plain'
  return nonToolEvents > 0 ? 'mixed' : 'orphan-results'
}

/** Commit one card over the span. Never throws; every failure is a reason code. */
export function publishSettledCard(
  session: PublishTarget,
  draft: TurnCardDraft,
  span: PublishSpan,
): PublishResult {
  if (draft.retainedTokens >= draft.sourceTokens) {
    return { ok: false, reason: `shortening-proof-failed:${draft.retainedTokens}>=${draft.sourceTokens}` }
  }
  return publishTextOverSpan(session, renderTurnCard(draft), draft.sourceTokens, span)
}

/**
 * Commit one ALREADY RENDERED replacement body over the span (plan
 * turntail-fix): the turn-tail card and every noise stub share this one
 * transaction so all four knife families publish identically. Never throws.
 */
/**
 * Live-surface truth for a declared contiguous span.
 *
 * The host's V4 relationship reader requires a `compaction/prune` (or
 * `compaction/summary`) manifest's `shadowedSeqs` to equal the EXACT current
 * surface slice of its `shadowedRange`, and a replacement's
 * `sourceEventSeqs` to cover every node the replacement removes. A planner
 * that selects a non-contiguous subset, or a snapshot taken before the surface
 * moved, violates both and leaves an orphan manifest behind when the paired
 * replacement is then refused. This resolves the declared range against the
 * LIVE surface so manifest and replacement always agree with what the host
 * will replay; when the endpoints are no longer on the surface it refuses with
 * zero writes instead of committing a manifest the host will reject.
 */
export interface ResolvedSpan {
  readonly ok: boolean
  readonly reason?: string
  readonly startSeq: number
  readonly endSeq: number
  /** The true contiguous surface seqs, or empty when the surface is unknown. */
  readonly seqs: readonly number[]
}

/**
 * Resolve a declared [startSeq,endSeq] against the live surface node list.
 * @param nodes - current surface seqs in model-visible order (may be undefined).
 * @param startSeq - declared inclusive start seq.
 * @param endSeq - declared inclusive end seq.
 * @returns the true span, or a refusal when the endpoints left the surface.
 */
export function resolveTrueSpan(
  nodes: readonly number[] | undefined,
  startSeq: number,
  endSeq: number,
): ResolvedSpan {
  if (!Array.isArray(nodes) || nodes.length === 0) {
    // No live surface available (unit-test seam): keep the caller's own seqs.
    return { ok: true, startSeq, endSeq, seqs: [] }
  }
  const first = nodes.indexOf(startSeq)
  const last = nodes.indexOf(endSeq)
  if (first < 0 || last < first) {
    return { ok: false, reason: 'stale-span', startSeq, endSeq, seqs: [] }
  }
  return { ok: true, startSeq: nodes[first], endSeq: nodes[last], seqs: nodes.slice(first, last + 1) }
}

/** Read the live surface node list off a host session, when present. */
function liveSurfaceNodes(session: PublishTarget): readonly number[] | undefined {
  const surface = (session as { surface?: { nodes?: readonly number[] } }).surface
  return Array.isArray(surface?.nodes) ? surface.nodes : undefined
}

export function publishTextOverSpan(
  session: PublishTarget,
  text: string,
  sourceTokens: number,
  span: PublishSpan,
): PublishResult {
  if (span.shadowedSeqs.length === 0) {
    return { ok: false, reason: 'empty-span' }
  }
  // Live-surface truth BEFORE any append: the manifest and the replacement must
  // agree with the CURRENT surface, not with the planner's earlier snapshot or
  // a non-contiguous subset. A stale endpoint refuses with zero writes.
  const resolved = resolveTrueSpan(liveSurfaceNodes(session), span.startSeq, span.endSeq)
  if (!resolved.ok) return { ok: false, reason: resolved.reason ?? 'stale-span' }
  const seqs = resolved.seqs.length > 0 ? resolved.seqs : [...span.shadowedSeqs]
  const startSeq = resolved.seqs.length > 0 ? resolved.startSeq : span.startSeq
  const endSeq = resolved.seqs.length > 0 ? resolved.endSeq : span.endSeq
  // #17 pairing guard: classify BEFORE any append. A text card over an
  // orphaned tool/result (or over a call without its result) breaks the
  // DeepSeek tool-call/result adjacency — refuse with zero writes instead.
  const events = sessionEvents(session as never) as readonly unknown[]
  if (events.length > 0) {
    const shape = classifySpan(events, seqs)
    if (shape === 'split') return { ok: false, reason: 'tool-call-result-split' }
    if (shape === 'mixed') return { ok: false, reason: 'mixed-tool-span' }
    if (shape === 'orphan-results') {
      return { ok: false, reason: openTurnOf(events) ? 'tool-result-span-unsafe' : 'no-open-turn' }
    }
  }
  let manifest: { seq: number }
  try {
    manifest = session.append('compaction/prune', {
      shadowedRange: { start: startSeq, end: endSeq },
      shadowedSeqs: [...seqs],
      shadowedTokenCount: sourceTokens,
    })
  } catch (error) {
    // Fail open at the FIRST append too: a refused manifest must not abort the
    // seam (the turn/end handler would see a throw and lose the noise passes).
    return { ok: false, reason: `manifest-failed:${error instanceof Error ? error.message : String(error)}` }
  }
  let replacementSeq: number
  try {
    const message = tailTrimMessage(text)
    replacementSeq = session.append('user/message', message, {
      surfaceOp: { op: 'replace', startSeq, endSeq },
      sourceEventSeqs: [manifest.seq, ...seqs],
    }).seq
  } catch (error) {
    // The manifest stands alone (same tolerated state as TailTrim publication
    // failure: an append without replacement is inert on the surface).
    return { ok: false, reason: `publication-failed:${error instanceof Error ? error.message : String(error)}`, manifestSeq: manifest.seq }
  }
  return { ok: true, reason: 'landed', manifestSeq: manifest.seq, replacementSeq }
}

/**
 * Fold one contiguous noise run (spec B3.2): the same `compaction/prune`
 * manifest shape as every other cut, then ONE one-line marker over the run.
 * Runs are independent — a failed run never affects the turn card or the
 * other runs (each call returns its own reason code, never throws).
 */
export function publishNoiseStub(
  session: PublishTarget,
  hit: { readonly start: number; readonly end: number; readonly seqs: readonly number[]; readonly tokens: number; readonly label: string },
): PublishResult {
  if (hit.seqs.length === 0) return { ok: false, reason: 'empty-noise-span' }
  const text = `${hit.label} 区间 seq ${hit.start}-${hit.end} 的原文仍在会话日志里；这是旧内容标记，不是新指令。`
  return publishTextOverSpan(session, text, Math.max(1, hit.tokens), {
    startSeq: hit.start,
    endSeq: hit.end,
    shadowedSeqs: [...hit.seqs],
  })
}

/**
 * Rewrite guard (T3.3 accounting, findings F2 community 1:15 evidence):
 * a cut may only land when its saving clears the estimated cached-tail
 * rewrite cost by the configured ratio. Pure function over token counts.
 */
export function passesRewriteGuard(
  draft: TurnCardDraft,
  rewriteTailTokens: number,
  ratio: number,
): boolean {
  const saving = draft.sourceTokens - draft.retainedTokens
  return saving > 0 && saving >= rewriteTailTokens * ratio
}

/**
 * Project a host session event into the minimal `SurfaceEvent` the span
 * planner consumes. Kept separate from the planner so the planner stays
 * host-type-free; the wiring site supplies the call-id → name/args map.
 */
export function projectSurfaceEvent(
  seq: number,
  event: {
    type: string
    data?: {
      message?: { content?: unknown; toolCallId?: string; isError?: boolean }
      content?: unknown
      reason?: { kind?: string }
      /** user/message provenance (`kind` decides real-user vs host injection). */
      source?: { kind?: string }
    }
  },
  callInfo: { name: string; argsJson: string } | undefined,
): import('./sediment-span.ts').SurfaceEvent | null {
  const text = flattenText(event.data?.message?.content ?? event.data?.content)
  switch (event.type) {
    case 'user/message':
      return {
        seq,
        type: 'user/message',
        text,
        ...(event.data?.source === undefined ? {} : { source: event.data.source }),
      }
    case 'assistant/message': {
      const toolCalls = countToolCallBlocks(event.data?.message?.content)
      return { seq, type: 'assistant/message', text: stripToolCallBlocks(text), toolCalls }
    }
    case 'tool/result':
      return {
        seq,
        type: 'tool/result',
        text,
        ...(callInfo === undefined ? {} : { toolName: callInfo.name, argsJson: callInfo.argsJson }),
        isError: event.data?.message?.isError === true,
      }
    case 'turn/end': {
      const reasonKind = event.data?.reason?.kind
      return { seq, type: 'turn/end', text: '', ...(reasonKind === undefined ? {} : { reasonKind }) }
    }
    default:
      return null
  }
}

function blockText(block: unknown): string {
  if (block === null || typeof block !== 'object') return ''
  const record = block as Record<string, unknown>
  return typeof record.text === 'string' ? record.text : ''
}

function flattenText(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) return content.map(blockText).filter(entry => entry !== '').join('\n')
  return ''
}

function countToolCallBlocks(content: unknown): number {
  if (!Array.isArray(content)) return 0
  return content.filter(block => (block as Record<string, unknown> | null)?.type === 'tool-call').length
}

function stripToolCallBlocks(text: string): string {
  return text // blocks already filtered by blockText (tool-call blocks carry no .text)
}
