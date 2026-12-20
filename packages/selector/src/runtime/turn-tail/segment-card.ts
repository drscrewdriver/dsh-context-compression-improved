/**
 * Segment card assembly (plan cci-breakpoint-hot-compression, task_11).
 *
 * A segment card IS the turn-tail card over a breakpoint unit: same sections,
 * same order, same retrieve pointer — only the first line is relabelled so a
 * reader can tell "this covered seq 120-141 of the open turn" from "this is
 * the whole turn". Everything else is delegated to `buildTurnTailCard`, which
 * is why no section logic is duplicated here.
 *
 * @module runtime/turn-tail/segment-card
 */
import {
  buildTurnTailCard,
  turnCardHead,
  type ProtectedUserEntry,
  type TurnTailCard,
} from './card.ts'
import type { ForwardPlan } from '../forward/forward-plan.ts'
import type { TurnDelta } from './delta.ts'

/** First-line label of a segment card (also a `stub` anchor prefix). */
export const SEGMENT_HEAD = 'CCI 分段卡'

/** Everything a segment card may carry beyond its delta (turn-card parity). */
export interface SegmentCardOptions {
  readonly narrative?: string
  readonly semantics?: string
  readonly forward?: ForwardPlan | null
  readonly protectedUserEntries?: readonly ProtectedUserEntry[]
}

/**
 * Build the card for one breakpoint unit.
 * @param delta - the unit's mechanical delta (its `omittedSeqs` are the span).
 * @param sessionId - owning session id, used for the recall pointer.
 * @param options - optional narrative/semantics/forward/protected-user parity.
 * @returns the card, or null when the unit must not be carded.
 */
export function buildSegmentCard(
  delta: TurnDelta,
  sessionId?: string,
  options: SegmentCardOptions = {},
): TurnTailCard | null {
  const head = turnCardHead(delta, sessionId, SEGMENT_HEAD)
  return buildTurnTailCard(
    delta,
    options.narrative,
    options.semantics,
    sessionId,
    options.forward ?? null,
    options.protectedUserEntries,
    { headOverride: head },
  )
}