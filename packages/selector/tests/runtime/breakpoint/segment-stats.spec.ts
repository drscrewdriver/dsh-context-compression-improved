/**
 * Segment-card observability (plan cci-breakpoint-hot-compression, task_24).
 *
 * The four counters have to be READABLE, not merely correct: `/ccip segment`
 * prints them, and a focused session shows the same line in `/ccip status`.
 * The store itself is memory-only and observation-only (it can never change a
 * decision), so the tests pin the arithmetic and the命令 wiring, not a schema.
 */
import { describe, expect, it } from 'vitest'
import {
  bumpSegmentCounter,
  clearSegmentCounters,
  formatSegmentCounters,
  segmentCounters,
} from '../../../src/runtime/breakpoint/stats.ts'
import { executePanelCommand, parsePanelCommandArgs } from '../../../src/runtime/panel-command.ts'

describe('segment counters', () => {
  it('start at zero and accumulate independently', () => {
    clearSegmentCounters()
    expect(segmentCounters('s1')).toEqual({ precomputed: 0, hit: 0, applied: 0, expired: 0 })
    bumpSegmentCounter('s1', 'precomputed', 3)
    bumpSegmentCounter('s1', 'hit')
    bumpSegmentCounter('s1', 'applied')
    bumpSegmentCounter('s1', 'expired', 2)
    expect(segmentCounters('s1')).toEqual({ precomputed: 3, hit: 1, applied: 1, expired: 2 })
    // Per-session isolation: a second session never inherits a count.
    expect(segmentCounters('s2')).toEqual({ precomputed: 0, hit: 0, applied: 0, expired: 0 })
    clearSegmentCounters()
  })

  it('ignores non-finite or zero increments', () => {
    clearSegmentCounters()
    bumpSegmentCounter('s1', 'precomputed', Number.NaN)
    bumpSegmentCounter('s1', 'precomputed', 0)
    expect(segmentCounters('s1').precomputed).toBe(0)
  })

  it('formats one line naming the session', () => {
    clearSegmentCounters()
    bumpSegmentCounter('s1', 'applied', 2)
    const line = formatSegmentCounters('s1')
    expect(line).toBe('segment: precomputed=0 hit=0 applied=2 expired=0 (session s1)')
    clearSegmentCounters()
  })
})

describe('/ccip segment', () => {
  it('parses an explicit session, latest and the bare form', () => {
    expect(parsePanelCommandArgs('segment')).toEqual({ op: 'segment' })
    expect(parsePanelCommandArgs('segment latest')).toEqual({ op: 'segment' })
    expect(parsePanelCommandArgs('segment session-abc')).toEqual({ op: 'segment', sessionId: 'session-abc' })
    expect(parsePanelCommandArgs('segment a b')).toBeUndefined()
  })

  it('prints the four counters for the named session', () => {
    clearSegmentCounters()
    bumpSegmentCounter('session-abc', 'precomputed', 4)
    bumpSegmentCounter('session-abc', 'hit', 3)
    bumpSegmentCounter('session-abc', 'applied', 2)
    bumpSegmentCounter('session-abc', 'expired', 1)
    const result = executePanelCommand({ op: 'segment', sessionId: 'session-abc' })
    expect(result.kind).toBe('success')
    expect(result.text).toBe('segment: precomputed=4 hit=3 applied=2 expired=1 (session session-abc)')
    clearSegmentCounters()
  })
})