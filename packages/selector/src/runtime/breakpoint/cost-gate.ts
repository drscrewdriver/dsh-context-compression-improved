/**
 * Pre-step cost gate for segment cards (plan cci-breakpoint-hot-compression,
 * task_17).
 *
 * The `pre-step` band is the ONLY band that rewrites inside an open turn, so it
 * is the only one that can invalidate the provider's prefix KV cache: the
 * replaced region plus the retained suffix must be re-prefilled at the miss
 * price. `decideConservativeAdaptive` already answers "is the removal clearly
 * worth that risk" for the Adaptive History band; this module hands it the
 * segment card's own numbers instead of duplicating the arithmetic.
 *
 * Unknown bounds are a REFUSAL, never an optimistic allowance: the band is an
 * optimisation, and a wrong guess here costs real money per request.
 *
 * @module runtime/breakpoint/cost-gate
 */
import { decideConservativeAdaptive, type AdaptiveTokenBounds } from '../adaptive-cost.ts'

/** One candidate card measured against the previous request's cache split. */
export interface SegmentPreStepGateInput {
  /** Tokens the card removes from the surface (must be > 0). */
  readonly saving: number
  /** Conservative removal / retained-suffix bounds for this cut. */
  readonly bounds: AdaptiveTokenBounds
  /** Capacity pressure overrides the cost interval (same rule as History). */
  readonly capacityPressure: boolean
  readonly inputCacheHitRate?: string
  readonly inputCacheMissRate?: string
  readonly observedCacheReadTokens?: number
}

/** Allow/refuse plus the reason code that goes to the audit line. */
export interface SegmentPreStepGateResult {
  readonly allowed: boolean
  readonly reason: string
}

/**
 * Decide whether a pre-step segment card is worth its cache risk.
 * @param input - saving, bounds, capacity state and official input rates.
 * @returns the decision and its reason code.
 */
export function segmentPreStepAllowed(input: SegmentPreStepGateInput): SegmentPreStepGateResult {
  if (!(input.saving > 0)) return { allowed: false, reason: 'no-saving' }
  if (input.capacityPressure) return { allowed: true, reason: 'capacity-override' }
  const decision = decideConservativeAdaptive({
    capacityPressure: false,
    bounds: input.bounds,
    ...(input.inputCacheHitRate === undefined ? {} : { inputCacheHitRate: input.inputCacheHitRate }),
    ...(input.inputCacheMissRate === undefined ? {} : { inputCacheMissRate: input.inputCacheMissRate }),
    ...(input.observedCacheReadTokens === undefined
      ? {}
      : { observedCacheReadTokens: input.observedCacheReadTokens }),
  })
  return { allowed: decision.allowHistory, reason: decision.reason }
}