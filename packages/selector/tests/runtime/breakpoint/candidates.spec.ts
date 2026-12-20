/**
 * Segment candidate filter + precompute (plan cci-breakpoint-hot-compression,
 * task_15 / task_14).
 *
 * The load-bearing claim under test: precompute renders and CACHES but never
 * appends — the cache is the only side effect, and a refused unit is reported
 * with the most fundamental reason rather than guessed at.
 */
import { describe, expect, it } from 'vitest'
import { selectSegmentCandidates } from '../../../src/runtime/breakpoint/candidates.ts'
import { precomputeSegmentDrafts } from '../../../src/runtime/breakpoint/precompute.ts'
import { createDraftCache } from '../../../src/runtime/breakpoint/draft-cache.ts'
import type { BreakpointUnit } from '../../../src/runtime/breakpoint/index.ts'
import type { TurnDeltaEvent } from '../../../src/runtime/turn-tail/delta.ts'

function unit(startSeq: number, endSeq: number, tokens: number, seqs?: readonly number[]): BreakpointUnit {
  const span = seqs ?? Array.from({ length: endSeq - startSeq + 1 }, (_, index) => startSeq + index)
  return { startSeq, endSeq, seqs: span, tokens, shape: 'plain', rounds: 1 }
}

describe('selectSegmentCandidates', () => {
  it('refuses a unit below segmentMinTokens', () => {
    const decision = selectSegmentCandidates([unit(10, 12, 900)], { minTokens: 8_000, maxPerTurn: 2 })
    expect(decision.accepted).toEqual([])
    expect(decision.refused).toEqual([{ startSeq: 10, endSeq: 12, tokens: 900, reason: 'too-small' }])
  })

  it('refuses a unit that touches the kept tail rounds', () => {
    const decision = selectSegmentCandidates([unit(10, 14, 20_000)], {
      minTokens: 1_000,
      maxPerTurn: 2,
      tailSeqs: [14, 15],
    })
    expect(decision.accepted).toEqual([])
    expect(decision.refused[0]?.reason).toBe('tail-round')
  })

  it('refuses a unit a landed segment card already shadows', () => {
    const applied = new Set([12])
    const decision = selectSegmentCandidates([unit(10, 14, 20_000)], {
      minTokens: 1_000,
      maxPerTurn: 2,
      appliedSeqs: applied,
    })
    expect(decision.accepted).toEqual([])
    expect(decision.refused[0]?.reason).toBe('already-applied')
  })

  it('caps at segmentMaxPerTurn, largest saver first, output in seq order', () => {
    const decision = selectSegmentCandidates([
      unit(10, 14, 12_000),
      unit(30, 34, 40_000),
      unit(50, 54, 25_000),
    ], { minTokens: 1_000, maxPerTurn: 2 })
    expect(decision.accepted.map(entry => entry.startSeq)).toEqual([30, 50])
    expect(decision.refused).toEqual([{ startSeq: 10, endSeq: 14, tokens: 12_000, reason: 'over-cap' }])
  })

  it('maxPerTurn=0 accepts nothing (the off switch must not leak a card)', () => {
    const decision = selectSegmentCandidates([unit(10, 14, 40_000)], { minTokens: 1_000, maxPerTurn: 0 })
    expect(decision.accepted).toEqual([])
    expect(decision.refused.map(entry => entry.reason)).toEqual(['over-cap'])
  })

  it('blames the most fundamental reason when several apply', () => {
    const decision = selectSegmentCandidates([unit(10, 14, 100)], {
      minTokens: 8_000,
      maxPerTurn: 0,
      tailSeqs: [12],
      appliedSeqs: new Set([10]),
    })
    expect(decision.refused[0]?.reason).toBe('already-applied')
  })
})

/** One projected event, minimal but shaped like the real projection. */
function event(seq: number, type: string, text: string, extra: Partial<TurnDeltaEvent> = {}): TurnDeltaEvent {
  return { seq, type, text, ...extra } as unknown as TurnDeltaEvent
}

/** Big tool result so a unit clears any sane token floor. */
function bigResult(seq: number, callId: string): TurnDeltaEvent {
  return event(seq, 'tool/result', 'line of tool output\n'.repeat(300), { toolCallId: callId } as never)
}

/** Big assistant call so the result has a legal caller inside the unit. */
function call(seq: number, callId: string): TurnDeltaEvent {
  return event(seq, 'assistant/message', 'working on it', { toolCalls: 1, toolCallId: callId } as never)
}

describe('precomputeSegmentDrafts', () => {
  it('caches a draft and never touches a session (there is no session to touch)', () => {
    const cache = createDraftCache({ ttlMs: 60_000, max: 4 })
    const events = [call(10, 'c1'), bigResult(11, 'c1')]
    const result = precomputeSegmentDrafts({
      sessionId: 's1',
      turn: 3,
      events,
      seqs: [10, 11],
      snapshot: [],
      anchorKinds: ['failure', 'user', 'write', 'stub'],
      cache,
      now: 1_000,
      options: { minTokens: 100, maxPerTurn: 2 },
    })
    expect(result.drafts).toHaveLength(1)
    expect(cache.size('s1')).toBe(1)
    const draft = result.drafts[0]
    expect(draft?.startSeq).toBe(10)
    expect(draft?.endSeq).toBe(11)
    expect(draft?.text.startsWith('CCI 分段卡')).toBe(true)
    expect(draft?.text).toContain('session://s1/event/')
    // The card only exists if it actually shortens the span.
    expect(draft?.saving).toBeGreaterThan(0)
  })

  it('a second pass over unchanged events replaces the same key, not a second entry', () => {
    const cache = createDraftCache({ ttlMs: 60_000, max: 4 })
    const events = [call(10, 'c1'), bigResult(11, 'c1')]
    const pass = () => precomputeSegmentDrafts({
      sessionId: 's1',
      turn: 3,
      events,
      seqs: [10, 11],
      snapshot: [],
      anchorKinds: ['failure', 'user', 'write', 'stub'],
      cache,
      now: 1_000,
      options: { minTokens: 100, maxPerTurn: 2 },
    })
    pass()
    pass()
    expect(cache.size('s1')).toBe(1)
  })

  it('an anchor inside the span yields no unit, so nothing is cached', () => {
    const cache = createDraftCache({ ttlMs: 60_000, max: 4 })
    const events = [
      call(10, 'c1'),
      event(11, 'tool/result', 'ENOENT: no such file\n'.repeat(200), { isError: true } as never),
    ]
    const result = precomputeSegmentDrafts({
      sessionId: 's1',
      turn: 3,
      events,
      seqs: [10, 11],
      snapshot: [],
      anchorKinds: ['failure', 'user', 'write', 'stub'],
      cache,
      now: 1_000,
      options: { minTokens: 10, maxPerTurn: 2 },
    })
    expect(result.plan.units).toEqual([])
    expect(result.drafts).toEqual([])
    expect(cache.size('s1')).toBe(0)
  })
})