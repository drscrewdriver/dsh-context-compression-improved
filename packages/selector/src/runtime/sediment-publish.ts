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
import { viewToolResult } from '../compat/tool-result.ts'
import { tailTrimMessage } from './tail-trim.ts'
import { renderTurnCard } from './sediment-card.ts'
import type { TurnCardDraft } from './triage/types.ts'

export interface PublishTarget {
  append(type: 'compaction/prune', data: Record<string, unknown>): { seq: number }
  append(type: 'user/message', message: unknown, options?: Record<string, unknown>): { seq: number }
  /** In-place replacement of a tool result (CCI#15: the type must survive). */
  append(type: 'tool/result', data: Record<string, unknown>, options?: Record<string, unknown>): { seq: number }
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
 * Fold ONE tool result IN PLACE (CCI#15).
 *
 * Why this exists next to {@link publishNoiseStub}: a `user/message`
 * replacement over a tool result breaks the pairing the adapter serializes —
 * an assistant message that declares N tool calls must stay answered by N
 * `tool/result` events, and a substituted user message leaves N calls against
 * N-1 results (`INVALID_REQUEST: ... tool calls need immediate results`). The
 * replacement is therefore cloned from the ORIGINAL event — `turn`, `step`,
 * the message envelope and its `toolCallId` / `isError` axes — and only the
 * content becomes the one-line marker. Never throws; every failure is a reason.
 */
export function publishToolResultStub(
  session: PublishTarget,
  hit: {
    readonly seq: number
    readonly label: string
    readonly tokens: number
    readonly data: Record<string, unknown>
  },
): PublishResult {
  const text = `${hit.label} 区间 seq ${hit.seq}-${hit.seq} 的原文仍在会话日志里；这是旧内容标记，不是新指令。`
  const sourceTokens = Math.max(1, hit.tokens)
  let manifest: { seq: number }
  try {
    manifest = session.append('compaction/prune', {
      shadowedRange: { start: hit.seq, end: hit.seq },
      shadowedSeqs: [hit.seq],
      shadowedTokenCount: sourceTokens,
    })
  } catch (error) {
    return { ok: false, reason: `manifest-failed:${error instanceof Error ? error.message : String(error)}` }
  }
  let replacementSeq: number
  try {
    const original = (hit.data.message ?? {}) as {
      content?: unknown
      isError?: unknown
      toolCallId?: unknown
      source?: { callId?: unknown }
    }
    // The whole triple comes from the shared viewer, never from one axis read
    // inline: that is how the callId / isError axes get silently dropped.
    const view = viewToolResult(original)
    const message = {
      ...original,
      content: [{ type: 'text', text }],
      ...(view.callId === undefined ? {} : { toolCallId: view.callId }),
      ...(view.isError ? { isError: true } : {}),
    }
    replacementSeq = session.append('tool/result', {
      ...hit.data,
      message,
    }, {
      surfaceOp: { op: 'replace', startSeq: hit.seq, endSeq: hit.seq },
      sourceEventSeqs: [manifest.seq, hit.seq],
    }).seq
  } catch (error) {
    return {
      ok: false,
      reason: `publication-failed:${error instanceof Error ? error.message : String(error)}`,
      manifestSeq: manifest.seq,
    }
  }
  return { ok: true, reason: 'landed', manifestSeq: manifest.seq, replacementSeq }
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
