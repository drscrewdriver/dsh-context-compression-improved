/**
 * Digest coverage over a candidate span (plan cci-breakpoint-hot-compression,
 * task_38 / spec E3 step 3).
 *
 * Three cases the pressure band must distinguish: a fully digested span compacts
 * early, a half-digested one waits, and a span with no digests at all must not
 * be guessed at — `coverageSatisfied` says no even when the threshold is 0.
 */
import { describe, expect, it } from 'vitest'
import {
  coverageSatisfied,
  coveredMessageIds,
  measureIdCoverage,
  measureSpanCoverage,
} from '../../../src/runtime/takeover/coverage.ts'

const node = (seq: number, messageId: string | undefined, tokens: number): { seq: number, messageId?: string, tokens: number } =>
  messageId === undefined ? { seq, tokens } : { seq, messageId, tokens }

describe('coveredMessageIds', () => {
  it('unions every id a set of digest rows covers', () => {
    const ids = coveredMessageIds([{ messageIds: ['a', 'b'] }, { messageIds: ['c'] }])
    expect([...ids].sort()).toEqual(['a', 'b', 'c'])
  })
})

describe('measureSpanCoverage — weighted, not id-counted', () => {
  it('full coverage: 100% of the span tokens are covered', () => {
    const report = measureSpanCoverage(
      [node(1, 'a', 10_000), node(2, 'b', 5_000), node(3, undefined, 200)],
      new Set(['a', 'b']),
    )
    expect(report.coveredTokens).toBe(15_000)
    expect(report.totalTokens).toBe(15_200)
    expect(report.ratio).toBeCloseTo(15_000 / 15_200, 6)
    expect(report.hasMessages).toBe(true)
    expect(report.messageIds).toEqual(['a', 'b'])
  })

  it('half coverage: one digested turn of two, weighed by tokens', () => {
    const report = measureSpanCoverage(
      [node(1, 'a', 3_000), node(2, 'b', 9_000)],
      new Set(['a']),
    )
    expect(report.coveredTokens).toBe(3_000)
    expect(report.totalTokens).toBe(12_000)
    expect(report.ratio).toBe(0.25)
  })

  it('no digest: zero ratio but the span still weighs', () => {
    const report = measureSpanCoverage([node(1, 'a', 4_000), node(2, 'b', 6_000)], new Set())
    expect(report.coveredTokens).toBe(0)
    expect(report.totalTokens).toBe(10_000)
    expect(report.ratio).toBe(0)
    expect(report.hasMessages).toBe(true)
  })

  it('an empty span reports zero instead of dividing by zero', () => {
    const report = measureSpanCoverage([], new Set(['a']))
    expect(report.totalTokens).toBe(0)
    expect(report.ratio).toBe(0)
    expect(report.hasMessages).toBe(false)
  })

  it('repeated ids are listed once and their tokens still count', () => {
    const report = measureSpanCoverage(
      [node(1, 'a', 100), node(2, 'a', 50)],
      new Set(['a']),
    )
    expect(report.messageIds).toEqual(['a'])
    expect(report.coveredTokens).toBe(150)
  })
})

describe('measureIdCoverage', () => {
  it('weighs an id-only span the same way', () => {
    const report = measureIdCoverage(
      [{ messageId: 'a', tokens: 1_000 }, { messageId: 'b', tokens: 3_000 }],
      new Set(['b']),
    )
    expect(report.ratio).toBe(0.75)
  })
})

describe('coverageSatisfied — the pressure-band gate', () => {
  it('passes at or above digestCoverageMin', () => {
    const report = measureSpanCoverage([node(1, 'a', 6_000), node(2, 'b', 4_000)], new Set(['a']))
    expect(coverageSatisfied(report, 0.6)).toBe(true)
    expect(coverageSatisfied(report, 0.61)).toBe(false)
  })

  it('never fires on a span with no message ids, not even at threshold 0', () => {
    const report = measureSpanCoverage([node(1, undefined, 5_000)], new Set(['a']))
    expect(coverageSatisfied(report, 0)).toBe(false)
  })

  it('clamps an out-of-range threshold instead of trusting it', () => {
    const report = measureSpanCoverage([node(1, 'a', 1_000)], new Set(['a']))
    expect(coverageSatisfied(report, 1.4)).toBe(true)
    expect(coverageSatisfied(report, -1)).toBe(true)
  })
})