import { describe, expect, it } from 'vitest'
// @ts-expect-error - plain-JS script without a declaration file
import { DEFAULT_TOLERANCE, judgeMetrics } from '../../../../scripts/efficiency-gate.mjs'

interface Metrics { replayRetainedRatio: number, cardBytes: number, recallFailRate: number }
const base: Metrics = { replayRetainedRatio: 1, cardBytes: 1_000, recallFailRate: 0.02 }
const degraded = (delta: number): Metrics => ({
  replayRetainedRatio: 1 - delta,
  cardBytes: 1_000 * (1 + delta),
  recallFailRate: 0.02,
})

describe('efficiency gate tolerance (R4)', () => {
  it('has one tolerance constant: 20%', () => {
    expect(DEFAULT_TOLERANCE).toBe(0.20)
  })

  it('passes +19% and +20%, fails +21%', () => {
    expect(judgeMetrics(base, degraded(0.19)).failures).toEqual([])
    expect(judgeMetrics(base, degraded(0.20)).failures).toEqual([])
    expect(judgeMetrics(base, degraded(0.21)).failures.length).toBeGreaterThan(0)
  })

  it('keeps the +1pp recall floor next to the 20% relative limit', () => {
    expect(judgeMetrics(base, { ...base, recallFailRate: 0.024 }).failures).toEqual([])
    expect(judgeMetrics(base, { ...base, recallFailRate: 0.0301 }).failures.length).toBeGreaterThan(0)
  })
})
