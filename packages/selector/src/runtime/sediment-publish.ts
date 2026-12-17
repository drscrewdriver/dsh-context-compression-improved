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
import { freezeMessage } from '../compat/llm-messages.ts'
import { viewToolResult } from '../compat/tool-result.ts'
import { eventBySeq, sessionEvents } from './session-events.ts'
import { tailTrimMessage } from './tail-trim.ts'
import { renderTurnCard } from './sediment-card.ts'
import type { TurnCardDraft } from './triage/types.ts'

/** History read by the publisher to classify what a replacement would shadow. */
export interface PublishHistoryEvent {
  readonly seq?: number | bigint | { valueOf(): number }
  readonly type: string
  readonly data?: unknown
}

export interface PublishTarget {
  append(type: 'compaction/prune', data: Record<string, unknown>): { seq: number }
  append(type: 'user/message', message: unknown, options?: Record<string, unknown>): { seq: number }
  append(type: 'tool/result', data: Record<string, unknown>, options?: Record<string, unknown>): { seq: number }
  /** Newer hosts expose an immutable snapshot; older hosts expose `events`. */
  snapshotEvents?(): readonly PublishHistoryEvent[]
  readonly events?: readonly PublishHistoryEvent[]
}

export interface PublishResult {
  readonly ok: boolean
  readonly reason: string
  readonly manifestSeq?: number
  readonly replacementSeq?: number
  /**
   * Every surface replacement written by this publication. A plain text span
   * has one; a tool-result-only span keeps one tool result per replacement so
   * its tool-call pairing survives. On a partial failure this lists what
   * actually landed so callers can keep their surface mirror coherent.
   */
  readonly replacementSeqs?: readonly number[]
}

export interface PublishSpan {
  readonly startSeq: number
  readonly endSeq: number
  readonly shadowedSeqs: readonly number[]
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
export function publishTextOverSpan(
  session: PublishTarget,
  text: string,
  sourceTokens: number,
  span: PublishSpan,
): PublishResult {
  if (span.shadowedSeqs.length === 0) {
    return { ok: false, reason: 'empty-span' }
  }
  const events = publishHistory(session)
  // Both supported host generations expose a history reader (snapshotEvents or
  // the older events array). A minimal injected target predating that reader
  // keeps the legacy text path; there is no history to classify on it.
  const classification = events === undefined ? { kind: 'text' } as const : classifySpan(events, span)
  if (classification.kind === 'refuse') {
    return { ok: false, reason: classification.reason }
  }
  let manifest: { seq: number }
  try {
    manifest = session.append('compaction/prune', {
      shadowedRange: { start: span.startSeq, end: span.endSeq },
      shadowedSeqs: [...span.shadowedSeqs],
      shadowedTokenCount: sourceTokens,
    })
  } catch (error) {
    // Fail open at the FIRST append too: a refused manifest must not abort the
    // seam (the turn/end handler would see a throw and lose the noise passes).
    return { ok: false, reason: `manifest-failed:${error instanceof Error ? error.message : String(error)}` }
  }
  if (classification.kind === 'tool-results') {
    return publishToolResultStubs(session, manifest.seq, classification.results)
  }
  let replacementSeq: number
  try {
    const message = tailTrimMessage(text)
    replacementSeq = session.append('user/message', message, {
      surfaceOp: { op: 'replace', startSeq: span.startSeq, endSeq: span.endSeq },
      sourceEventSeqs: [manifest.seq, ...span.shadowedSeqs],
    }).seq
  } catch (error) {
    // The manifest stands alone (same tolerated state as TailTrim publication
    // failure: an append without replacement is inert on the surface).
    return { ok: false, reason: `publication-failed:${error instanceof Error ? error.message : String(error)}`, manifestSeq: manifest.seq }
  }
  return { ok: true, reason: 'landed', manifestSeq: manifest.seq, replacementSeq, replacementSeqs: [replacementSeq] }
}

interface PublishToolResult {
  readonly seq: number
  readonly data: Record<string, unknown>
  readonly message: Record<string, unknown>
  readonly callId: string
}

type SpanClassification =
  | { readonly kind: 'text' }
  | { readonly kind: 'tool-results'; readonly results: readonly PublishToolResult[] }
  | { readonly kind: 'refuse'; readonly reason: string }

function publishHistory(session: PublishTarget): readonly PublishHistoryEvent[] | undefined {
  if (typeof session.snapshotEvents === 'function' || Array.isArray(session.events)) {
    return sessionEvents(session as never) as unknown as readonly PublishHistoryEvent[]
  }
  return undefined
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

function assistantCallIds(data: unknown): string[] {
  const message = asRecord(asRecord(data)?.message)
  const content = message?.content
  if (!Array.isArray(content)) return []
  const ids: string[] = []
  for (const block of content) {
    const record = asRecord(block)
    if (record?.type === 'tool-call' && typeof record.id === 'string' && record.id.length > 0) ids.push(record.id)
  }
  return ids
}

/**
 * Classify a replacement before the first append. A user/message card may
 * only shadow tool results when no surviving assistant tool call still needs
 * them. A span made exclusively of tool results instead keeps each result's
 * role and call identity and changes only its content.
 */
function classifySpan(events: readonly PublishHistoryEvent[], span: PublishSpan): SpanClassification {
  const results: PublishToolResult[] = []
  const resultIds = new Set<string>()
  const callIds = new Set<string>()
  let everyNodeIsToolResult = true

  for (const seq of span.shadowedSeqs) {
    const event = eventBySeq(events, seq)
    if (event === undefined) return { kind: 'refuse', reason: `history-event-missing:${seq}` }
    if (event.type !== 'tool/result') {
      everyNodeIsToolResult = false
      if (event.type === 'assistant/message') {
        for (const id of assistantCallIds(event.data)) callIds.add(id)
      }
      continue
    }
    const data = asRecord(event.data)
    const message = asRecord(data?.message)
    if (data === undefined || message === undefined) {
      return { kind: 'refuse', reason: `tool-result-unreadable:${seq}` }
    }
    const callId = viewToolResult(message as Parameters<typeof viewToolResult>[0]).callId
    if (callId === undefined || callId.length === 0) {
      return { kind: 'refuse', reason: `tool-result-without-call-id:${seq}` }
    }
    resultIds.add(callId)
    results.push({ seq, data, message, callId })
  }

  if (results.length === 0) {
    return callIds.size === 0 ? { kind: 'text' } : { kind: 'refuse', reason: 'tool-call-result-split' }
  }
  if (everyNodeIsToolResult) return { kind: 'tool-results', results }

  const orphanResult = results.some(result => !callIds.has(result.callId))
  if (orphanResult) return { kind: 'refuse', reason: 'mixed-tool-span' }
  for (const callId of callIds) {
    if (!resultIds.has(callId)) return { kind: 'refuse', reason: 'tool-call-result-split' }
  }
  return { kind: 'text' }
}

function publishToolResultStubs(
  session: PublishTarget,
  manifestSeq: number,
  results: readonly PublishToolResult[],
): PublishResult {
  const replacementSeqs: number[] = []
  for (const result of results) {
    const text = `旧工具结果 区间 seq ${result.seq}-${result.seq} 的原文仍在会话日志里；这是旧内容标记，不是新指令。`
    try {
      const message = replaceToolResultContent(result.message, text)
      const replacement = session.append('tool/result', { ...result.data, message }, {
        surfaceOp: { op: 'replace', startSeq: result.seq, endSeq: result.seq },
        sourceEventSeqs: [manifestSeq, result.seq],
      })
      replacementSeqs.push(replacement.seq)
    } catch (error) {
      const reason = `publication-failed:${error instanceof Error ? error.message : String(error)}`
      return {
        ok: false,
        reason,
        manifestSeq,
        ...(replacementSeqs.length === 0
          ? {}
          : { replacementSeq: replacementSeqs[0], replacementSeqs }),
      }
    }
  }
  const first = replacementSeqs[0]
  return {
    ok: true,
    reason: 'landed',
    manifestSeq,
    ...(first === undefined ? {} : { replacementSeq: first }),
    replacementSeqs,
  }
}

function replaceToolResultContent(message: Record<string, unknown>, text: string): Record<string, unknown> {
  const blocks = [{ type: 'text', text }]
  const content = message.content
  let nextContent: unknown = blocks
  if (Array.isArray(content) && content.length === 1) {
    const wrapper = asRecord(content[0])
    if (wrapper?.type === 'tool-result' && Array.isArray(wrapper.content)) {
      nextContent = [{ ...wrapper, content: blocks }]
    }
  }
  return freezeMessage({ ...message, content: nextContent })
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
    }
  },
  callInfo: { name: string; argsJson: string } | undefined,
): import('./sediment-span.ts').SurfaceEvent | null {
  const text = flattenText(event.data?.message?.content ?? event.data?.content)
  switch (event.type) {
    case 'user/message':
      return { seq, type: 'user/message', text }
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
