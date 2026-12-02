/**
 * Denoise knobs, folded out of the persisted `sediment` section
 * (plan cci-segment-denoise §配置键). Every knob defaults OFF so an
 * unconfigured host behaves exactly like the mechanical card.
 *
 * @module runtime/denoise/config
 */
import type { SedimentSettings } from '../types.ts'

/** Resolved denoise configuration. */
export interface DenoiseConfig {
  readonly enabled: boolean
  readonly tailWaitMs: number
  readonly concurrency: number
  readonly maxSegmentsPerTurn: number
  readonly providerKind: 'aux' | 'main'
  /** Per-segment material budget sent to the model. */
  readonly chunkTokens: number
  /** Segment ceiling per turn (chunks, not units). */
  readonly maxChunks: number
  /** Reasoning budget kept in the material (0 = drop reasoning entirely). */
  readonly reasoningTokens: number
}

/** Neutral defaults: everything off, nothing changes for an unconfigured host. */
export const DEFAULT_DENOISE_CONFIG: DenoiseConfig = Object.freeze({
  enabled: false,
  tailWaitMs: 2_500,
  concurrency: 2,
  maxSegmentsPerTurn: 12,
  providerKind: 'aux',
  chunkTokens: 8_000,
  maxChunks: 4,
  reasoningTokens: 2_000,
})

function clamp(value: number | undefined, min: number, max: number, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

/**
 * Project the persisted sediment section onto the denoise knobs.
 *
 * `enabled` additionally requires a configured fold endpoint (`foldMode`):
 * switching denoise on without an endpoint would only ever produce mechanical
 * lines while paying the dispatch cost, so it reads as off.
 * @param settings - the sediment section (may be undefined).
 * @returns the resolved knobs.
 */
export function denoiseConfigFromSettings(settings: SedimentSettings | undefined): DenoiseConfig {
  if (settings === undefined) return DEFAULT_DENOISE_CONFIG
  const foldConfigured = settings.foldMode === 'host' || settings.foldMode === 'direct'
  return {
    enabled: settings.denoiseEnabled === true && foldConfigured,
    tailWaitMs: clamp(settings.denoiseTailWaitMs, 0, 5_000, DEFAULT_DENOISE_CONFIG.tailWaitMs),
    concurrency: clamp(settings.denoiseConcurrency, 1, 4, DEFAULT_DENOISE_CONFIG.concurrency),
    maxSegmentsPerTurn: clamp(settings.denoiseMaxSegmentsPerTurn, 1, 16, DEFAULT_DENOISE_CONFIG.maxSegmentsPerTurn),
    providerKind: settings.denoiseProviderKind === 'main' ? 'main' : 'aux',
    chunkTokens: clamp(settings.denoiseChunkTokens, 1_000, 16_000, DEFAULT_DENOISE_CONFIG.chunkTokens),
    maxChunks: clamp(settings.denoiseMaxChunks, 1, 8, DEFAULT_DENOISE_CONFIG.maxChunks),
    reasoningTokens: clamp(settings.denoiseReasoningTokens, 0, 8_000, DEFAULT_DENOISE_CONFIG.reasoningTokens),
  }
}

/**
 * Resolve the tail wait budget from the measured single-chunk latency
 * (checklist: `tailWaitMs = max(1500, 2×p95)`). Kept here so the rule lives
 * next to the knob it feeds instead of being re-derived at the wiring site.
 * @param p95Ms - measured p95 of one chunk (0/absent = unknown).
 * @param configured - the persisted value (wins when it is above the floor).
 * @returns the budget in ms, clamped to the accepted range.
 */
export function resolveTailWaitMs(p95Ms: number | undefined, configured?: number): number {
  const measured = p95Ms === undefined || !Number.isFinite(p95Ms) || p95Ms <= 0 ? 0 : Math.ceil(2 * p95Ms)
  const floor = Math.max(1_500, measured)
  const value = configured === undefined ? floor : Math.max(floor, Math.round(configured))
  return Math.min(5_000, value)
}
