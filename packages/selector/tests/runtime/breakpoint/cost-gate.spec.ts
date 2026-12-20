/**
 * Pre-step cost gate (plan cci-breakpoint-hot-compression, task_17).
 *
 * The three answers the seam can get: capacity pressure overrides, a derivable
 * interval that is clearly favourable, and everything else refused — an
 * underivable bound included, because "unknown" must never read as "yes" on the
 * one band that pays a cache-miss prefill.
 */
import { describe, expect, it } from 'vitest'
import { segmentPreStepAllowed } from '../../../src/runtime/breakpoint/cost-gate.ts'
import type { AdaptiveTokenBounds } from '../../../src/runtime/adaptive-cost.ts'

const favourable: AdaptiveTokenBounds = {
  kind: 'available',
  measurementKind: 'exact-tokenizer',
  reclaimedLowerBoundTokens: 50_000,
  affectedRetainedSuffixUpperBoundTokens: 1_000,
  exactPrefixLowerBoundTokens: 20_000,
}

const expensive: AdaptiveTokenBounds = {
  ...favourable,
  reclaimedLowerBoundTokens: 100,
  affectedRetainedSuffixUpperBoundTokens: 100_000,
}

describe('segmentPreStepAllowed', () => {
  it('allows under capacity pressure regardless of the interval', () => {
    const decision = segmentPreStepAllowed({
      saving: 500,
      bounds: expensive,
      capacityPressure: true,
      inputCacheHitRate: '0.07',
      inputCacheMissRate: '0.27',
    })
    expect(decision).toEqual({ allowed: true, reason: 'capacity-override' })
  })

  it('allows when removal value clearly beats the cache-miss penalty', () => {
    const decision = segmentPreStepAllowed({
      saving: 50_000,
      bounds: favourable,
      capacityPressure: false,
      inputCacheHitRate: '0.07',
      inputCacheMissRate: '0.27',
    })
    expect(decision.allowed).toBe(true)
    expect(decision.reason).toBe('cost-interval-clearly-favourable')
  })

  it('refuses when the removal does not pay for the cache loss', () => {
    const decision = segmentPreStepAllowed({
      saving: 100,
      bounds: expensive,
      capacityPressure: false,
      inputCacheHitRate: '0.07',
      inputCacheMissRate: '0.27',
    })
    expect(decision.allowed).toBe(false)
    expect(decision.reason).toBe('cache-risk-not-clearly-paid-back')
  })

  it('refuses when the bound cannot be derived (unknown is never an allowance)', () => {
    const decision = segmentPreStepAllowed({
      saving: 50_000,
      bounds: { kind: 'unknown', reason: 'usage-unavailable' },
      capacityPressure: false,
      inputCacheHitRate: '0.07',
      inputCacheMissRate: '0.27',
    })
    expect(decision.allowed).toBe(false)
    expect(decision.reason).toBe('usage-unavailable')
  })

  it('refuses a card that saves nothing before asking any cost question', () => {
    expect(segmentPreStepAllowed({
      saving: 0,
      bounds: favourable,
      capacityPressure: true,
    }).allowed).toBe(false)
  })
})