/**
 * Resolve a requested `session://…/event/<seq>` to the event that actually
 * carries the text the caller wants.
 *
 * The turn-tail card and the segment rows print a seq RANGE, so a reader
 * legitimately infers "the next seq" — and lands on a `tool/call`, which has
 * no body of its own. Today that is a dead end: the tool throws
 * `event N is a … boundary event with no recoverable text body` and the whole
 * round is lost, even though the body exists two events later under
 * `tool/result` with the same call id.
 *
 * The fix must be exact, never a guess: real corpus session
 * `session-8929fd39` had 543 `assistant/message` dispatch TWO calls — 544
 * `call_d08f…`, 545 `call_35f7…` — with 546 the result of `call_d08f…` and 547
 * the result of `call_35f7…`. "Take the next tool/result" would serve call A's
 * body for call B, which is worse than refusing. So a redirect is allowed only
 * when the body is PROVABLY the same one:
 *
 * 1. the requested seq is readable → serve it unchanged (zero behaviour change);
 * 2. it is a `tool/call` → its own `tool/result`, matched by call id, smallest
 *    seq on a multi-hit; no call id means THIS TIER DOES NOT APPLY (no
 *    adjacency fallback, ever);
 * 3. any other unreadable structural event (`turn/start`, `step/start`,
 *    `step/end`, `turn/end`) → the nearest readable event of the SAME turn,
 *    forward first then backward; a missing `data.turn` on either side means
 *    this tier does not apply;
 * 4. otherwise `null`, and the caller keeps its existing refusal text.
 *
 * This module is deliberately PURE — it imports only the recoverability reader
 * and the text-event set — so the host half and its tests can call it without
 * a session, a store, or IO.
 */

import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { TEXT_EVENT_TYPES, recoverableView } from './retrieve.ts'

/** One servable event, plus why it is not the seq the caller asked for. */
export interface RecallTarget {
  readonly seq: number
  readonly event: SessionEvent
  /** Why the requested seq was replaced; `undefined` means it was readable. */
  readonly redirect?: 'same-call' | 'same-turn'
  /** The seq that was requested but cannot be served (for the result head). */
  readonly fromSeq?: number
}

/** The event `seq` itself, when the snapshot has one. */
function eventAt(events: readonly SessionEvent[], seq: number): SessionEvent | undefined {
  return events.find(event => Number(event.seq) === seq)
}

/**
 * The call id an event carries, across both message envelopes.
 *
 * 0.1.x nests the id under `data.message`; the flat 0.2.0 shape keeps
 * `toolCallId` there too, with `data.callId` as the older spelling. Only a
 * non-empty string counts — anything else means the tier cannot apply.
 */
function callIdOf(event: SessionEvent): string | undefined {
  const data = event.data as unknown as {
    message?: { toolCallId?: unknown; callId?: unknown }
    callId?: unknown
  }
  const id = data.message?.toolCallId ?? data.message?.callId ?? data.callId
  return typeof id === 'string' && id.length > 0 ? id : undefined
}

/** The turn number an event belongs to, when the envelope states one. */
function turnOf(event: SessionEvent): number | undefined {
  const turn = (event.data as unknown as { turn?: unknown }).turn
  return typeof turn === 'number' && Number.isFinite(turn) ? turn : undefined
}

/** The paired `tool/result` of one call, smallest seq on a multi-hit. */
function pairedResult(events: readonly SessionEvent[], callId: string): SessionEvent | undefined {
  let best: SessionEvent | undefined
  for (const candidate of events) {
    if (candidate.type !== 'tool/result') continue
    if (callIdOf(candidate) !== callId) continue
    if (recoverableView(candidate) === null) continue
    const seq = Number(candidate.seq)
    if (best === undefined || seq < Number(best.seq)) best = candidate
  }
  return best
}

/**
 * The nearest readable event of the same turn: forward first, then backward.
 *
 * Forward-before-backward matches how a card span is read (the answer closes
 * the turn, so it lives after the boundary the reader landed on), and the
 * distance comparison is scoped to one turn so a redirect can never cross the
 * turn boundary into another exchange.
 */
function nearestInTurn(events: readonly SessionEvent[], turn: number, seq: number): SessionEvent | undefined {
  let forward: SessionEvent | undefined
  let backward: SessionEvent | undefined
  for (const candidate of events) {
    if (turnOf(candidate) !== turn) continue
    if (recoverableView(candidate) === null) continue
    const candidateSeq = Number(candidate.seq)
    if (candidateSeq > seq) {
      if (forward === undefined || candidateSeq < Number(forward.seq)) forward = candidate
    } else if (candidateSeq < seq) {
      if (backward === undefined || candidateSeq > Number(backward.seq)) backward = candidate
    }
  }
  return forward ?? backward
}

/**
 * Map a requested seq to a servable event.
 *
 * @param events - the immutable session event snapshot, in log order.
 * @param seq - the seq the caller cited.
 * @returns the target, or `null` when nothing provably equivalent is readable
 *   (the caller then keeps its own refusal, with nearest-seq hints).
 */
export function resolveRecallTarget(events: readonly SessionEvent[], seq: number): RecallTarget | null {
  const requested = eventAt(events, seq)
  if (requested === undefined) return null
  // Tier 1: the seq itself is readable — nothing is redirected.
  if (recoverableView(requested) !== null) return { seq, event: requested }

  const type = String(requested.type)
  // A text event that carries no blocks is a different defect (empty content);
  // redirecting it would hide the defect behind an unrelated body.
  if (TEXT_EVENT_TYPES.has(type)) return null

  // Tier 2: a call boundary is served by ITS OWN result, matched by call id.
  if (type === 'tool/call') {
    const callId = callIdOf(requested)
    if (callId === undefined) return null
    const result = pairedResult(events, callId)
    if (result === undefined) return null
    return { seq: Number(result.seq), event: result, redirect: 'same-call', fromSeq: seq }
  }

  // Tier 3: any other structural boundary is served by the same turn's nearest
  // readable body. Both sides must state a turn; a missing one is not a match.
  const turn = turnOf(requested)
  if (turn === undefined) return null
  const candidate = nearestInTurn(events, turn, seq)
  if (candidate === undefined) return null
  return { seq: Number(candidate.seq), event: candidate, redirect: 'same-turn', fromSeq: seq }
}
