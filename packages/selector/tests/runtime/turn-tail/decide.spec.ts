import { describe, expect, it } from 'vitest'
import {
  evaluateTurnTailGate,
  isMidTurnForcedCompaction,
  resolveTurnTailFloor,
  resolveTurnTailMode,
  TURN_TAIL_FLOOR_CAP_TOKENS,
} from '../../../src/runtime/turn-tail/decide.ts'

describe('resolveTurnTailMode', () => {
  it('sediment wins and turns on the fold narrative only with intentSummary', () => {
    expect(resolveTurnTailMode({ sediment: { enabled: true }, intentSummary: { enabled: false } }))
      .toEqual({ mode: 'turn-card', useFold: false, tailRoundsKept: 0 })
    expect(resolveTurnTailMode({ sediment: { enabled: true }, intentSummary: { enabled: true } }))
      .toEqual({ mode: 'turn-card', useFold: true, tailRoundsKept: 0 })
  })

  it('sediment wins over an enabled tailTrim', () => {
    expect(resolveTurnTailMode({ sediment: { enabled: true }, tailTrim: { enabled: true } }).mode).toBe('turn-card')
  })

  it('falls back to tail-trim, then off', () => {
    expect(resolveTurnTailMode({ tailTrim: { enabled: true } })).toEqual({
      mode: 'tail-trim', reason: 'single-round', tailRoundsKept: 1,
    })
    expect(resolveTurnTailMode({})).toEqual({ mode: 'off', reason: 'no-switch-enabled' })
    expect(resolveTurnTailMode(undefined).mode).toBe('off')
  })

  it('clamps tailRoundsKept into [0, 3]', () => {
    expect(resolveTurnTailMode({ sediment: { enabled: true, tailRoundsKept: 1 } }))
      .toMatchObject({ tailRoundsKept: 1 })
    expect(resolveTurnTailMode({ sediment: { enabled: true, tailRoundsKept: 9 } }))
      .toMatchObject({ tailRoundsKept: 3 })
  })
})

describe('evaluateTurnTailGate', () => {
  const base = { enabled: true, baselineTokens: 0 }

  it('1M window floors at the 450k cap (MP-5)', () => {
    expect(evaluateTurnTailGate({ ...base, liveTokens: 500_000, contextWindow: 1_000_000 }).floor)
      .toBe(TURN_TAIL_FLOOR_CAP_TOKENS)
    expect(evaluateTurnTailGate({ ...base, liveTokens: 450_000, contextWindow: 1_000_000 }).decision).toBe(false)
    expect(evaluateTurnTailGate({ ...base, liveTokens: 450_001, contextWindow: 1_000_000 }).decision).toBe(true)
  })

  it('200k window floors at 0.8 × window (MP-5)', () => {
    const snapshot = evaluateTurnTailGate({ ...base, liveTokens: 200_000, contextWindow: 200_000 })
    expect(snapshot.floor).toBe(160_000)
    expect(snapshot.decision).toBe(true)
    expect(evaluateTurnTailGate({ ...base, liveTokens: 160_000, contextWindow: 200_000 }).decision).toBe(false)
  })

  it('an unknown window fails closed (MP-5)', () => {
    const snapshot = evaluateTurnTailGate({ ...base, liveTokens: 10_000_000, contextWindow: undefined })
    expect(snapshot.decision).toBe(false)
    expect(snapshot.reason).toBe('no-window')
  })

  it('requires growth over the baseline beyond 50k', () => {
    const passed = evaluateTurnTailGate({ enabled: true, liveTokens: 500_000, baselineTokens: 400_000, contextWindow: 1_000_000 })
    expect(passed.decision).toBe(true)
    const blocked = evaluateTurnTailGate({ enabled: true, liveTokens: 500_000, baselineTokens: 480_000, contextWindow: 1_000_000 })
    expect(blocked.reason).toBe('below-growth')
  })
})

describe('resolveTurnTailFloor', () => {
  it('applies min(fraction × window, cap) with defaults and overrides', () => {
    expect(resolveTurnTailFloor(1_000_000)).toBe(450_000)
    expect(resolveTurnTailFloor(200_000)).toBe(160_000)
    expect(resolveTurnTailFloor(undefined)).toBe(Number.POSITIVE_INFINITY)
    expect(resolveTurnTailFloor(1_000_000, { floorCapTokens: 60_000 })).toBe(60_000)
    expect(resolveTurnTailFloor(1_000_000, { floorFraction: 0.05 })).toBe(50_000)
  })
})

describe('isMidTurnForcedCompaction', () => {
  it('true while a compaction/start is unclosed', () => {
    const events = [
      { seq: 1, type: 'turn/end', data: { turn: 1 } },
      { seq: 2, type: 'compaction/start' },
      { seq: 3, type: 'assistant/message', data: { turn: 2 } },
    ]
    expect(isMidTurnForcedCompaction(events, 2)).toBe(true)
  })

  it('true when a checkpoint shadowed window covers the turn', () => {
    const events = [
      { seq: 1, type: 'assistant/message', data: { turn: 2 } },
      { seq: 2, type: 'tool/result', data: { turn: 2 } },
      { seq: 3, type: 'user/message', data: { shadowedSeqs: [1, 2] } },
      { seq: 4, type: 'compaction/end' },
    ]
    expect(isMidTurnForcedCompaction(events, 2)).toBe(true)
  })

  it('ignores our own publication artifacts on the following turn', () => {
    // A landed card/noise stub writes a compaction/prune manifest (untagged) and
    // a marker whose sourceEventSeqs lists it. The next turn must NOT read that
    // as "a checkpoint swallowed this turn" — the marker shadows PREVIOUS turn
    // events only (real-corpus replay found this false positive).
    const events = [
      { seq: 1, type: 'assistant/message', data: { turn: 1 } },
      { seq: 2, type: 'tool/result', data: { turn: 1 } },
      { seq: 3, type: 'compaction/prune' },
      { seq: 4, type: 'user/message', data: { source: { kind: 'plugin:dsh-context-compression-improved' }, shadowedSeqs: [3, 1, 2] } },
      { seq: 5, type: 'assistant/message', data: { turn: 2 } },
      { seq: 6, type: 'turn/end', data: { turn: 2 } },
    ]
    expect(isMidTurnForcedCompaction(events, 2)).toBe(false)
  })

  it('false for a normal turn after compaction/end', () => {
    const events = [
      { seq: 1, type: 'compaction/start' },
      { seq: 2, type: 'compaction/end' },
      { seq: 3, type: 'assistant/message', data: { turn: 3 } },
      { seq: 4, type: 'turn/end', data: { turn: 3 } },
    ]
    expect(isMidTurnForcedCompaction(events, 3)).toBe(false)
  })
})
