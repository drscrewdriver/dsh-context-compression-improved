/** Public Session event-log compatibility across Harness 0.1.x releases. */

import type { Session, SessionEvent } from '@deepseek-ai/dsh-session'

/**
 * Read one immutable Session event snapshot.
 *
 * Harness rc.2 exposed `events`; Alpha 5 replaced it with the public
 * `snapshotEvents()` method. Prefer the new API when present and retain the
 * old accessor as the compatibility fallback for already-supported hosts.
 */
export function sessionEvents(session: Session): readonly SessionEvent[] {
  const snapshot = (session as unknown as {
    snapshotEvents?: () => readonly SessionEvent[]
  }).snapshotEvents
  if (typeof snapshot === 'function') return snapshot.call(session)
  return (session as unknown as { events?: readonly SessionEvent[] }).events ?? []
}

/** Minimal event face a seq lookup needs; both SessionEvent and the loose
 * accounting record satisfy it, so callers keep their own element type. */
interface SeqBearing {
  readonly seq?: unknown
}

/**
 * Resolve one surface-node seq to its event. 0.1.5 surface nodes are
 * positional and may replace earlier ranges, so a node's seq is not
 * guaranteed to equal the snapshot array index: always resolve by seq.
 *
 * Real snapshots usually carry a seq-less session header at index 0, which
 * shifts every later event by one (seq 0 lives at index 1). The array-index
 * fast path covers the dense shape (seq === index) and the sorted binary
 * search covers the shifted shape, with a linear scan as the fail-open net.
 *
 * @param events - immutable event snapshot in log order.
 * @param seq - host sequence number (number, bigint, or a numeric wrapper).
 * @returns the event carrying that exact seq, or undefined on a miss.
 */
export function eventBySeq<E extends SeqBearing>(
  events: readonly E[],
  seq: number | bigint | { valueOf(): number },
): E | undefined {
  const target = Number(seq)
  if (!Number.isFinite(target) || target < 0) return undefined
  // Fast path: the dense shape (no seq-less header), where seq === index.
  const direct = events[target]
  if (direct !== undefined && Number(direct.seq) === target) return direct
  // Slow path: the snapshot is ordered by seq, so binary search the seq key.
  // A seq-less entry (the header) has no key and falls through to the scan.
  let low = 0
  let high = events.length - 1
  while (low <= high) {
    const mid = (low + high) >> 1
    const candidate = events[mid]
    if (candidate === undefined) break
    const value = Number(candidate.seq)
    if (!Number.isFinite(value)) break
    if (value === target) return candidate
    if (value < target) low = mid + 1
    else high = mid - 1
  }
  // Fail-open net: unordered or duplicate-key snapshots still resolve exactly.
  return events.find(event => Number(event.seq) === target)
}
