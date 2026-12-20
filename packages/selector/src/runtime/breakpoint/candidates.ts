/**
 * Segment candidate filter chain (plan cci-breakpoint-hot-compression,
 * task_15).
 *
 * `planBreakpoints` answers "WHERE may a card land"; this module answers "is
 * it WORTH a card, and is it still legal to take one". The three refusals are
 * ordered cheapest-first so a unit is blamed for its most fundamental problem:
 *
 *  1. `already-applied` — a segment card already shadows these seqs. Taking
 *     them again would overwrite that card's recall pointer.
 *  2. `tail-round`      — the unit intersects the trailing `tailRoundsKept`
 *     rounds, which the turn-card contract keeps verbatim.
 *  3. `too-small`       — below `segmentMinTokens`; a card that saves less than
 *     the recall pointer costs the reader more than it recovers.
 *  4. `over-cap`        — past `segmentMaxPerTurn`, largest savers win.
 *
 * Pure: no session, no clock, no cache. The caller supplies the seq sets.
 *
 * @module runtime/breakpoint/candidates
 */
import type { BreakpointUnit } from './index.ts'

/** Why one unit was refused a segment card. */
export type SegmentRefusalReason =
  | 'already-applied'
  | 'tail-round'
  | 'too-small'
  | 'over-cap'
  /** Card-level decline decided by the renderer (empty card / no saving). */
  | 'card-declined'

/** One refused unit, kept so "why no card" stays answerable. */
export interface SegmentRefusal {
  readonly startSeq: number
  readonly endSeq: number
  readonly tokens: number
  readonly reason: SegmentRefusalReason
}

/** Filter knobs (all from the sediment section). */
export interface SegmentCandidateOptions {
  /** `segmentMinTokens`: smallest unit worth compressing. */
  readonly minTokens: number
  /** `segmentMaxPerTurn`: cards allowed to land per turn (0 = none). */
  readonly maxPerTurn: number
  /** Seqs of the trailing rounds that must stay verbatim. */
  readonly tailSeqs?: readonly number[]
  /** Seqs already shadowed by a landed segment card (registry read). */
  readonly appliedSeqs?: ReadonlySet<number>
}

/** The decision: accepted units (largest saving first) and every refusal. */
export interface SegmentCandidateDecision {
  readonly accepted: readonly BreakpointUnit[]
  readonly refused: readonly SegmentRefusal[]
}

/** Whether two seq sets intersect (either may be empty). */
function intersects(a: readonly number[], b: ReadonlySet<number> | readonly number[]): boolean {
  if (b instanceof Set) {
    for (const seq of a) if (b.has(seq)) return true
    return false
  }
  for (const seq of a) if ((b as readonly number[]).includes(seq)) return true
  return false
}

/**
 * Apply the filter chain.
 *
 * Accepting MORE than `maxPerTurn` cards would widen the surface rewrite for a
 * saving the reader cannot follow, so the cap is a hard cut, not a hint. Ties
 * are broken by `startSeq` so the decision is stable across runs.
 *
 * @param units - pairing-safe units from {@link planBreakpoints}.
 * @param options - the three gates plus the two seq sets.
 * @returns accepted units and every refusal with its reason.
 */
export function selectSegmentCandidates(
  units: readonly BreakpointUnit[],
  options: SegmentCandidateOptions,
): SegmentCandidateDecision {
  const applied = options.appliedSeqs
  const tail = options.tailSeqs ?? []
  const refused: SegmentRefusal[] = []
  const eligible: BreakpointUnit[] = []
  for (const unit of units) {
    const base = { startSeq: unit.startSeq, endSeq: unit.endSeq, tokens: unit.tokens }
    if (applied !== undefined && applied.size > 0 && intersects(unit.seqs, applied)) {
      refused.push({ ...base, reason: 'already-applied' })
      continue
    }
    if (tail.length > 0 && intersects(unit.seqs, tail)) {
      refused.push({ ...base, reason: 'tail-round' })
      continue
    }
    if (unit.tokens < options.minTokens) {
      refused.push({ ...base, reason: 'too-small' })
      continue
    }
    eligible.push(unit)
  }
  eligible.sort((left, right) => (right.tokens - left.tokens) || (left.startSeq - right.startSeq))
  const cap = Math.max(0, options.maxPerTurn)
  const accepted = eligible.slice(0, cap)
  for (const unit of eligible.slice(cap)) {
    refused.push({ startSeq: unit.startSeq, endSeq: unit.endSeq, tokens: unit.tokens, reason: 'over-cap' })
  }
  accepted.sort((left, right) => left.startSeq - right.startSeq)
  return { accepted, refused }
}