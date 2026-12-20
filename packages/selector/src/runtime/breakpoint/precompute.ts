/**
 * Segment-card precompute (plan cci-breakpoint-hot-compression, task_14).
 *
 * The whole point of the plan is that "precompute ≠ pre-replace". This module
 * renders a card and stores the TEXT in the draft cache; it never touches a
 * session, never appends, and never publishes. Losing a draft costs a
 * recompute and nothing else — the session log is byte-identical either way.
 *
 * It is host-free so the seam wiring stays a thin adapter: the caller supplies
 * the turn projection, the live surface order, the raw snapshot and the cache.
 *
 * @module runtime/breakpoint/precompute
 */
import { computeTurnDelta, type TurnDelta, type TurnDeltaEvent } from '../turn-tail/delta.ts'
import { buildSegmentCard } from '../turn-tail/segment-card.ts'
import type { ForwardPlan } from '../forward/forward-plan.ts'
import { planBreakpoints, type AnchorKind, type BreakpointPlan, type BreakpointUnit } from './index.ts'
import { signatureOf, hashSeqs, type DraftCache, type SegmentCardDraft } from './draft-cache.ts'
import {
  selectSegmentCandidates,
  type SegmentCandidateOptions,
  type SegmentRefusal,
} from './candidates.ts'

/** Everything one precompute pass needs (no session handle on purpose). */
export interface SegmentPrecomputeInput {
  readonly sessionId: string
  readonly turn: number
  /** This turn's projection, as the turn-card seam builds it. */
  readonly events: readonly TurnDeltaEvent[]
  /** Live surface order (units are only made of these seqs). */
  readonly seqs: readonly number[]
  /** Raw event snapshot for the pairing guard. */
  readonly snapshot: readonly unknown[]
  /** `segmentAnchorKinds`: which anchors segment. */
  readonly anchorKinds: readonly AnchorKind[]
  /** The session's draft cache. */
  readonly cache: DraftCache
  /** Current clock reading (injected so tests can drive it). */
  readonly now: number
  /** Filter knobs (minTokens / maxPerTurn / tail / applied). */
  readonly options: SegmentCandidateOptions
  /** Optional parity with the turn card (never affects the first line). */
  readonly narrative?: string
  readonly forward?: ForwardPlan | null
}

/** One precompute pass: what got drafted and why anything else was refused. */
export interface SegmentPrecomputeResult {
  readonly plan: BreakpointPlan
  readonly drafts: readonly SegmentCardDraft[]
  readonly refused: readonly SegmentRefusal[]
}

/** Map a unit's deltas back to the events that produced them. */
function eventsOfUnit(unit: BreakpointUnit, events: readonly TurnDeltaEvent[]): TurnDeltaEvent[] {
  const inUnit = new Set(unit.seqs)
  return events.filter(event => inUnit.has(event.seq))
}

/**
 * Render one unit's card.
 *
 * Two refusals are possible here beyond the filter chain: the card builder can
 * decline (nothing worth saying) and the rendered card can fail to shorten the
 * span. Both are refusals, never writes.
 */
function draftOfUnit(
  unit: BreakpointUnit,
  input: SegmentPrecomputeInput,
  anchorsSignature: string,
): SegmentCardDraft | 'empty-card' | 'no-saving' {
  const events = eventsOfUnit(unit, input.events)
  if (events.length === 0) return 'empty-card'
  const delta: TurnDelta = computeTurnDelta(events, input.turn)
  const card = buildSegmentCard(delta, input.sessionId, {
    ...(input.narrative === undefined ? {} : { narrative: input.narrative }),
    forward: input.forward ?? null,
  })
  if (card === null) return 'empty-card'
  if (card.text.trim() === '' || card.retainedTokens >= card.sourceTokens) return 'no-saving'
  return {
    sessionId: input.sessionId,
    turn: input.turn,
    startSeq: unit.startSeq,
    endSeq: unit.endSeq,
    shadowedSeqs: [...unit.seqs],
    seqsHash: hashSeqs(unit.seqs),
    anchorsSignature,
    text: card.text,
    sourceTokens: card.sourceTokens,
    retainedTokens: card.retainedTokens,
    saving: card.sourceTokens - card.retainedTokens,
    createdAt: input.now,
    shape: 'plain',
  }
}

/**
 * Run one precompute pass.
 *
 * Zero writes by construction: the only side effect is `cache.store`, which is
 * memory (or an opt-in disk mirror the caller owns). A pass that computes
 * nothing is the normal outcome for most events; callers throttle it.
 *
 * @param input - projection, surface order, cache and knobs.
 * @returns the plan (for observability), the drafts stored, and the refusals.
 */
export function precomputeSegmentDrafts(input: SegmentPrecomputeInput): SegmentPrecomputeResult {
  const plan = planBreakpoints({
    events: input.events,
    seqs: input.seqs,
    anchorKinds: input.anchorKinds,
    snapshot: input.snapshot,
  })
  const decision = selectSegmentCandidates(plan.units, input.options)
  const anchorsSignature = signatureOf(plan.anchors)
  const drafts: SegmentCardDraft[] = []
  const refused: SegmentRefusal[] = [...decision.refused]
  for (const unit of decision.accepted) {
    const draft = draftOfUnit(unit, input, anchorsSignature)
    if (draft === 'empty-card' || draft === 'no-saving') {
      refused.push({
        startSeq: unit.startSeq,
        endSeq: unit.endSeq,
        tokens: unit.tokens,
        // A rendered card that says nothing or does not shorten the span is
        // its own refusal, never the `too-small` bucket: the unit was big
        // enough, the card simply could not beat its own recall pointer.
        reason: 'card-declined',
      })
      continue
    }
    input.cache.store(draft)
    drafts.push(draft)
  }
  return { plan, drafts, refused }
}