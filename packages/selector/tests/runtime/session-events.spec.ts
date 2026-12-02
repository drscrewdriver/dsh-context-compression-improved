/**
 * eventBySeq: seq resolution across both real snapshot shapes.
 *
 * Plan: cci-turn-tail-stats-fix
 *
 * @module dsh-context-compression-improved/tests/runtime/session-events
 */
import { describe, expect, it } from 'vitest'
import { eventBySeq } from '../../src/runtime/session-events.ts'

interface FixtureEvent {
  seq?: number
  type: string
}

/** Real host shape: a seq-less session header at index 0, then seq 0..n-1. */
function shiftedSnapshot(count: number): FixtureEvent[] {
  const events: FixtureEvent[] = [{ type: 'session' }]
  for (let seq = 0; seq < count; seq += 1) {
    events.push({ seq, type: seq % 4 === 3 ? 'assistant/message' : seq % 4 === 2 ? 'user/message' : 'request/header' })
  }
  return events
}

/** Dense shape: seq === index (fast path). */
function denseSnapshot(count: number): FixtureEvent[] {
  return Array.from({ length: count }, (_, seq) => ({ seq, type: seq % 2 === 0 ? 'user/message' : 'assistant/message' }))
}

describe('eventBySeq: shifted snapshot (seq-less session header)', () => {
  it('resolves seq 19 to its own event, not the array neighbor at index 19', () => {
    const events = shiftedSnapshot(40)
    // Array index 19 is seq 18; the real seq 19 lives at index 20.
    expect(events[19]?.seq).toBe(18)
    const resolved = eventBySeq(events, 19)
    expect(resolved?.seq).toBe(19)
    expect(resolved?.type).toBe('assistant/message')
  })

  it('resolves every seq in the snapshot to exactly the event carrying it', () => {
    const events = shiftedSnapshot(200)
    for (let seq = 0; seq < 200; seq += 1) {
      expect(eventBySeq(events, seq)).toBe(events[seq + 1])
    }
  })

  it('keeps the dense shape (seq === index) on the fast path with zero regression', () => {
    const events = denseSnapshot(64)
    for (let seq = 0; seq < 64; seq += 1) {
      expect(eventBySeq(events, seq)).toBe(events[seq])
    }
  })
})

describe('eventBySeq: accepted seq inputs', () => {
  it('accepts number, bigint and a numeric wrapper', () => {
    const events = shiftedSnapshot(10)
    const expected = events[8]
    expect(eventBySeq(events, 7)).toBe(expected)
    expect(eventBySeq(events, 7n)).toBe(expected)
    expect(eventBySeq(events, { valueOf: () => 7 })).toBe(expected)
  })
})

describe('eventBySeq: fail-open misses', () => {
  it('returns undefined for an absent seq and never throws', () => {
    const events = shiftedSnapshot(10)
    expect(eventBySeq(events, 999)).toBeUndefined()
  })

  it('returns undefined for negative and NaN seqs', () => {
    const events = shiftedSnapshot(10)
    expect(eventBySeq(events, -1)).toBeUndefined()
    expect(eventBySeq(events, Number.NaN)).toBeUndefined()
  })

  it('returns undefined on an empty snapshot', () => {
    expect(eventBySeq([], 0)).toBeUndefined()
  })
})
