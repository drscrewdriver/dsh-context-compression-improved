/**
 * Candidate compact boundaries (plan cci-breakpoint-hot-compression Phase 5,
 * task_39; spec §四 E4 step 2).
 *
 * The takeover keeps the session tail verbatim, so the cut point should land on
 * something meaningful rather than mid-sentence. Candidate boundaries are, in
 * ascending order:
 *
 *   1. breakpoint unit starts (`planBreakpoints().units[].startSeq`, §一),
 *   2. complete turn starts,
 *   3. sequence numbers of cards/stubs this plugin already landed (a landing
 *      boundary is by construction a safe place to resume reading).
 *
 * Pure: callers pass the three collections in, so this module never reaches for
 * a session, a registry or the clock.
 *
 * @module runtime/takeover/boundaries
 */
export interface BoundaryInput {
  /** Breakpoint units, already planned for this session (`{ startSeq }` shape). */
  readonly units?: readonly { readonly startSeq: number }[]
  /** First surface seq of every COMPLETE turn. */
  readonly turnStarts?: readonly number[]
  /** Seqs of cards/stubs this plugin already appended (segment cards, cleanup stubs). */
  readonly landedSeqs?: readonly number[]
  /** Optional lower bound: boundaries below it are dropped (the span start). */
  readonly from?: number
  /** Optional inclusive upper bound: boundaries above it are dropped. */
  readonly to?: number
}

/**
 * Collect the ascending, duplicate-free candidate boundaries for one cut.
 *
 * Ordering is deterministic (numeric ascending) because `select.ts` binary-searches
 * the snapped position inside it; a set is not enough.
 */
export function collectCompactBoundaries(input: BoundaryInput): number[] {
  const seen = new Set<number>()
  const push = (seq: number): void => {
    if (!Number.isSafeInteger(seq) || seq < 0) return
    if (input.from !== undefined && seq < input.from) return
    if (input.to !== undefined && seq > input.to) return
    seen.add(seq)
  }
  for (const unit of input.units ?? []) push(unit.startSeq)
  for (const seq of input.turnStarts ?? []) push(seq)
  for (const seq of input.landedSeqs ?? []) push(seq)
  return [...seen].sort((left, right) => left - right)
}

/**
 * Snap `value` to the nearest candidate inside `[min, max]` (inclusive bands).
 *
 * Returns `undefined` when the band holds no candidate — the caller then keeps
 * the Host's own balanced position rather than inventing one.
 */
export function nearestBoundary(candidates: readonly number[], value: number, min: number, max: number): number | undefined {
  const low = Math.min(min, max)
  const high = Math.max(min, max)
  let best: number | undefined
  let bestDistance = Number.POSITIVE_INFINITY
  for (const candidate of candidates) {
    if (candidate < low || candidate > high) continue
    const distance = Math.abs(candidate - value)
    // Ties go to the LATER boundary: keeping slightly more context is the safer
    // side of the verbatim-retain contract.
    if (distance < bestDistance || (distance === bestDistance && best !== undefined && candidate > best)) {
      best = candidate
      bestDistance = distance
    }
  }
  return best
}