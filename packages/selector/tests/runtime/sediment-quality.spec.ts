/**
 * Sediment quality summariser (plan cci-forward-task-reference task_5.7).
 *
 * `DSH_HOME` is pinned to a temp dir by vitest.config.ts, so the two JSONL
 * indexes never land in the real `~/.dsh`.
 */
import { describe, expect, it } from 'vitest'
import { appendSegmentTrace, type SegmentTrace } from '../../src/runtime/denoise/segment-trace.ts'
import { summarizeQuality } from '../../src/runtime/sediment-quality.ts'
import {
  appendTurnTailDecision,
  type TurnTailDecision,
} from '../../src/runtime/turntail-index.ts'

function line(sessionId: string, turn: number, overrides: Partial<TurnTailDecision> = {}): TurnTailDecision {
  return {
    ts: new Date().toISOString(),
    sessionId,
    turn,
    mode: 'turn-card',
    decision: 'landed',
    reason: 'landed',
    tokensBefore: 1_000,
    tokensAfter: 200,
    errorLinesCount: 0,
    redundantCount: 0,
    ...overrides,
  }
}

function seg(sessionId: string, turn: number, overrides: Partial<SegmentTrace> = {}): SegmentTrace {
  return {
    ts: new Date().toISOString(),
    sessionId,
    turn,
    key: `k-${String(turn)}`,
    unitIndex: 0,
    verdict: 'accepted',
    reason: 'accepted',
    ms: 300,
    upcomingUsed: false,
    promptChars: 1_500,
    upcomingChars: 0,
    factsLines: 4,
    conclusionsLines: 1,
    literalCount: 2,
    retried: false,
    startSeq: turn * 2,
    endSeq: turn * 2 + 1,
    ...overrides,
  }
}

describe('sediment-quality', () => {
  it('returns zeroes for a session with no index at all', () => {
    const summary = summarizeQuality(`session-quality-none-${String(Date.now())}`)
    expect(summary.turns).toBe(0)
    expect(summary.landed).toBe(0)
    expect(summary.segments).toEqual({ accepted: 0, mechanical: 0, byReason: {} })
    expect(summary.forward.usageRate).toBe(0)
    expect(summary.avgRetainedRatio).toBe(0)
  })

  it('counts landed cards, skip reasons and the retained ratio', () => {
    const sessionId = `session-quality-seam-${String(Date.now())}`
    appendTurnTailDecision(line(sessionId, 1, { tokensBefore: 1_000, tokensAfter: 200 }))
    appendTurnTailDecision(line(sessionId, 2, { tokensBefore: 500, tokensAfter: 250 }))
    appendTurnTailDecision(line(sessionId, 3, {
      decision: 'skipped', reason: 'below-floor', tokensAfter: 0,
    }))
    appendTurnTailDecision(line(sessionId, 4, { decision: 'skipped', reason: 'below-floor', tokensAfter: 0 }))
    const summary = summarizeQuality(sessionId)
    expect(summary.landed).toBe(2)
    expect(summary.skippedReasons['below-floor']).toBe(2)
    // mean(0.2, 0.5) over the two landed lines
    expect(summary.avgRetainedRatio).toBeCloseTo(0.35, 5)
    expect(summary.turns).toBe(4)
  })

  it('merges segment traces into verdict and reason counters', () => {
    const sessionId = `session-quality-seg-${String(Date.now())}`
    appendSegmentTrace(seg(sessionId, 1))
    appendSegmentTrace(seg(sessionId, 1, { key: 'k1b', unitIndex: 1 }))
    appendSegmentTrace(seg(sessionId, 2, { verdict: 'mechanical', reason: 'timeout' }))
    appendSegmentTrace(seg(sessionId, 2, {
      key: 'k2b', verdict: 'mechanical', reason: 'foreign-echo', upcomingUsed: true,
    }))
    const summary = summarizeQuality(sessionId)
    expect(summary.segments.accepted).toBe(2)
    expect(summary.segments.mechanical).toBe(2)
    expect(summary.segments.byReason).toEqual({ accepted: 2, timeout: 1, 'foreign-echo': 1 })
    // turn 1 exists only in the segment index, turn 2 only there too
    expect(summary.turns).toBe(2)
  })

  it('measures forward usage over the lines that recorded a view', () => {
    const sessionId = `session-quality-forward-${String(Date.now())}`
    appendTurnTailDecision(line(sessionId, 1, {
      forward: { source: 'handoff', revision: 9, pending: 3, nextSteps: 2, files: 4, promptChars: 220 },
      cardSections: ['head', 'forward', 'semantics'],
    }))
    appendTurnTailDecision(line(sessionId, 2, {
      forward: { source: 'anchor-only', revision: 9, pending: 0, nextSteps: 0, files: 0, promptChars: 0, skipped: 'board-disabled' },
    }))
    appendTurnTailDecision(line(sessionId, 3, {
      forward: { source: 'handoff', revision: 10, pending: 1, nextSteps: 1, files: 0, promptChars: 90 },
    }))
    // Legacy line: written before this plan, carries neither field.
    appendTurnTailDecision(line(sessionId, 4))
    const summary = summarizeQuality(sessionId)
    expect(summary.forward.observed).toBe(3)
    expect(summary.forward.used).toBe(2)
    expect(summary.forward.usageRate).toBeCloseTo(2 / 3, 5)
    expect(summary.forward.skipReasons).toEqual({ 'board-disabled': 1 })
    expect(summary.turns).toBe(4)
  })

  it('caps the seam scan at `turns` without touching the segment count', () => {
    const sessionId = `session-quality-cap-${String(Date.now())}`
    for (let turn = 1; turn <= 6; turn += 1) {
      appendTurnTailDecision(line(sessionId, turn, { decision: 'skipped', reason: 'no-gain', tokensAfter: 0 }))
    }
    appendSegmentTrace(seg(sessionId, 7))
    const capped = summarizeQuality(sessionId, { turns: 3 })
    expect(Object.values(capped.skippedReasons)).toEqual([3])
    expect(capped.segments.accepted).toBe(1)
    expect(capped.turns).toBe(7)
    const full = summarizeQuality(sessionId)
    expect(full.skippedReasons['no-gain']).toBe(6)
  })
})
