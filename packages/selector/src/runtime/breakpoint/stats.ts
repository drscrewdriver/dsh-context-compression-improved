/**
 * Segment-card counters (plan cci-breakpoint-hot-compression, task_24).
 *
 * Four numbers answer every "why did/didn't a segment card land" question:
 *
 *  - `precomputed` — drafts actually rendered (not units considered),
 *  - `hit`         — drafts a seam looked at,
 *  - `applied`     — cards that landed on the surface,
 *  - `expired`     — drafts dropped because their span left the surface.
 *
 * Module-level (like the savings ledger and the cut index) because the reader
 * is the `/ccip` command, which has no session object of its own. Memory-only:
 * a restart resets the counters, and every counter is an observation, never an
 * input to a decision.
 *
 * @module runtime/breakpoint/stats
 */

/** The four observable segment-card facts for one session. */
export interface SegmentCounters {
  readonly precomputed: number
  readonly hit: number
  readonly applied: number
  readonly expired: number
}

const EMPTY: SegmentCounters = { precomputed: 0, hit: 0, applied: 0, expired: 0 }
const counters = new Map<string, { precomputed: number, hit: number, applied: number, expired: number }>()

function bucket(sessionId: string): { precomputed: number, hit: number, applied: number, expired: number } {
  let entry = counters.get(sessionId)
  if (entry === undefined) {
    entry = { ...EMPTY }
    counters.set(sessionId, entry)
  }
  return entry
}

/** Add `by` to one counter (default 1). */
export function bumpSegmentCounter(
  sessionId: string,
  key: keyof SegmentCounters,
  by = 1,
): void {
  if (!Number.isFinite(by) || by === 0) return
  bucket(sessionId)[key] += by
}

/** Read one session's counters (zeros when the session never precomputed). */
export function segmentCounters(sessionId: string): SegmentCounters {
  const entry = counters.get(sessionId)
  return entry === undefined ? EMPTY : { ...entry }
}

/** Drop one session's counters (or all of them). */
export function clearSegmentCounters(sessionId?: string): void {
  if (sessionId === undefined) counters.clear()
  else counters.delete(sessionId)
}

/** One-line rendering for the command surface. */
export function formatSegmentCounters(sessionId: string): string {
  const entry = segmentCounters(sessionId)
  return `segment: precomputed=${String(entry.precomputed)} hit=${String(entry.hit)} applied=${String(entry.applied)} expired=${String(entry.expired)} (session ${sessionId})`
}