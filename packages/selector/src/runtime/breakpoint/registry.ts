/**
 * Segment-card registry (plan cci-breakpoint-hot-compression task_9).
 *
 * Remembers, per session, which seqs a landed SEGMENT card already shadows.
 * The whole-turn card reads this set at `turn/end` and must not span those
 * seqs again (task_20): a second summarization would overwrite the segment
 * card's recall pointer and re-compress text that is already compressed.
 *
 * Keyed by session id because one plugin instance serves every session in the
 * process: a single flat set would let session A's segment seq hide the same
 * seq in session B, which is a silent cross-session attribution bug.
 *
 * Memory-only by design: the set is a per-process, per-session fact. After a
 * restart the segment cards are still readable from the log (they are ordinary
 * `user/message` replacements), but the shortcut is gone — which only costs a
 * re-detection, never correctness.
 *
 * @module runtime/breakpoint/registry
 */

/** Per-session set of already-shadowed seqs. */
export interface SegmentRegistry {
  /** Mark every seq a segment card of `sessionId` shadows (idempotent). */
  register(sessionId: string, seqs: readonly number[]): void
  /** The seqs registered for one session (a live view, not a copy). */
  read(sessionId: string): ReadonlySet<number>
  /** Whether `seq` is already shadowed in `sessionId`. */
  has(sessionId: string, seq: number): boolean
  /** Highest registered seq of one session, or undefined when empty. */
  lastSeqOf(sessionId: string): number | undefined
  /** Number of registered seqs of one session. */
  size(sessionId: string): number
  /** Drop one session, or every session when omitted. */
  clear(sessionId?: string): void
}

/** Create one registry for the whole process (sessions are keys). */
export function createSegmentRegistry(): SegmentRegistry {
  const bySession = new Map<string, Set<number>>()
  const setOf = (sessionId: string): Set<number> | undefined => bySession.get(sessionId)
  return {
    register(sessionId: string, next: readonly number[]): void {
      let seqs = setOf(sessionId)
      if (seqs === undefined) {
        seqs = new Set<number>()
        bySession.set(sessionId, seqs)
      }
      for (const seq of next) {
        if (Number.isFinite(seq)) seqs.add(seq)
      }
    },
    read(sessionId: string): ReadonlySet<number> {
      return setOf(sessionId) ?? EMPTY
    },
    has(sessionId: string, seq: number): boolean {
      return setOf(sessionId)?.has(seq) ?? false
    },
    lastSeqOf(sessionId: string): number | undefined {
      let last: number | undefined
      for (const seq of setOf(sessionId) ?? []) {
        if (last === undefined || seq > last) last = seq
      }
      return last
    },
    size(sessionId: string): number {
      return setOf(sessionId)?.size ?? 0
    },
    clear(sessionId?: string): void {
      if (sessionId === undefined) bySession.clear()
      else bySession.delete(sessionId)
    },
  }
}

/** Shared empty set so `read` of an unknown session allocates nothing. */
const EMPTY: ReadonlySet<number> = new Set<number>()