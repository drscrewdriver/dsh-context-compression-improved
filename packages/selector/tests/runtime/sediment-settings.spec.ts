/**
 * T0.2/T0.3 red tests: the sediment settings section must decode with exactly
 * the runtime schema's strictness — absent inherits off defaults, unknown keys
 * or bad types invalidate the whole section, and an unparseable extra pattern
 * is rejected rather than silently dropped.
 */
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SEDIMENT_SETTINGS,
  decodeSedimentSettings,
} from '../../src/profiles.ts'

describe('decodeSedimentSettings (plan cci-sedimentation-triage T0.2/T0.3)', () => {
  it('absent decodes to the off defaults', () => {
    expect(decodeSedimentSettings(undefined)).toEqual(DEFAULT_SEDIMENT_SETTINGS)
    expect(DEFAULT_SEDIMENT_SETTINGS.enabled).toBe(false)
    expect(DEFAULT_SEDIMENT_SETTINGS.granularity).toBe('turn')
  })

  it('accepts a complete valid document and round-trips every field', () => {
    const input = {
      enabled: true,
      mode: 'mechanical',
      granularity: 'span',
      minClosingTokens: 200,
      rewriteGuardRatio: 4,
      maxTurnSpanTokens: 40_000,
      extraSignalPatterns: ['TOOL_TIMEOUT', 'npm ERR!'],
      tailRoundsKept: 1,
      floorFraction: 0.9,
      floorCapTokens: 500_000,
      noiseProgressNotice: false,
      noiseKeepRecentNotices: 2,
      // plan cci-breakpoint-hot-compression §三: history-injection cleanup keys.
      noiseRuntimeContext: false,
      noiseKeepRecentRuntimeContext: 2,
      noiseProgressBoard: true,
      forwardEnabled: false,
      digestEnabled: true,
      digestProviderKind: 'main',
      digestChunkMaxTokens: 2_048,
      digestConcurrency: 3,
      digestCoverageMin: 0.75,
      digestBudgetMs: 30_000,
      // plan cci-segment-denoise knobs round-trip like every other field.
      denoiseEnabled: true,
      denoiseTailWaitMs: 3_000,
      denoiseConcurrency: 4,
      denoiseMaxSegmentsPerTurn: 16,
      denoiseProviderKind: 'main',
      denoiseChunkTokens: 12_000,
      denoiseMaxChunks: 8,
      denoiseReasoningTokens: 0,
      // plan cci-breakpoint-hot-compression knobs round-trip like every other
      // field, and the decode keeps the anchor array in the same order.
      segmentPrecompute: false,
      segmentApplyAt: 'pre-step',
      segmentTtlMs: 900_000,
      segmentCacheMax: 4,
      segmentDiskCache: true,
      segmentMinTokens: 4_000,
      segmentCacheGate: 'off',
      segmentMaxPerTurn: 1,
      segmentAnchorKinds: ['failure', 'stub'],
      // plan cci-breakpoint-hot-compression phase 4: the takeover keys
      // round-trip exactly like every other field (11 keys, `null` included).
      compactTakeover: true,
      compactTriggerTokens: 320_000,
      compactUrgentTokens: 450_000,
      compactUpgradeConfirmed: true,
      compactRetainTokens: 24_000,
      compactHeadroomTokens: 0,
      compactThresholdPercent: null,
      compactBoundarySnap: 'natural',
      compactEarlyRequiresCoverage: false,
      takeoverThrottleMs: 30_000,
      takeoverMaxPerTurn: 3,
      // plan cci-breakpoint-hot-compression phase 6: the six lean keys
      // round-trip like every other field, deny list order preserved.
      leanSurface: 'on',
      leanPromptFree: false,
      leanToolDeny: ['context_compression_probe', 'my-tool'],
      leanCompactRatio: 0.35,
      leanCompactImmediate: true,
      leanNoPtc: false,
    }
    expect(decodeSedimentSettings(input)).toEqual(input)
  })

  it('partial documents inherit per-field defaults', () => {
    const decoded = decodeSedimentSettings({ enabled: true })
    expect(decoded).toEqual({ ...DEFAULT_SEDIMENT_SETTINGS, enabled: true })
  })

  it('rejects unknown keys — never silently ignored', () => {
    expect(decodeSedimentSettings({ enabled: true, keepRounds: 3 })).toBeUndefined()
  })

  it('rejects wrong types and out-of-range bounds', () => {
    expect(decodeSedimentSettings({ enabled: 'yes' })).toBeUndefined()
    expect(decodeSedimentSettings({ granularity: 'turnish' })).toBeUndefined()
    expect(decodeSedimentSettings({ minClosingTokens: 0 })).toBeUndefined()
    expect(decodeSedimentSettings({ minClosingTokens: 2001 })).toBeUndefined()
    expect(decodeSedimentSettings({ rewriteGuardRatio: 0 })).toBeUndefined()
    expect(decodeSedimentSettings({ rewriteGuardRatio: 11 })).toBeUndefined()
    expect(decodeSedimentSettings({ maxTurnSpanTokens: 3_000 })).toBeUndefined()
    expect(decodeSedimentSettings({ maxTurnSpanTokens: 1.5 })).toBeUndefined()
  })

  it('rejects non-plain records (arrays, class instances, null)', () => {
    expect(decodeSedimentSettings(null)).toBeUndefined()
    expect(decodeSedimentSettings([])).toBeUndefined()
    expect(decodeSedimentSettings(new Date())).toBeUndefined()
  })

  it('forwardEnabled defaults on and only accepts a boolean', () => {
    expect(DEFAULT_SEDIMENT_SETTINGS.forwardEnabled).toBe(true)
    expect(decodeSedimentSettings({})?.forwardEnabled).toBe(true)
    expect(decodeSedimentSettings({ forwardEnabled: false })?.forwardEnabled).toBe(false)
    expect(decodeSedimentSettings({ forwardEnabled: 'off' })).toBeUndefined()
  })

  it('extraSignalPatterns: invalid entries reject the whole section', () => {
    expect(decodeSedimentSettings({ extraSignalPatterns: ['(unclosed'] })).toBeUndefined()
    expect(decodeSedimentSettings({ extraSignalPatterns: [''] })).toBeUndefined()
    expect(decodeSedimentSettings({ extraSignalPatterns: 'TOOL_TIMEOUT' })).toBeUndefined()
    expect(decodeSedimentSettings({ extraSignalPatterns: ['x'.repeat(201)] })).toBeUndefined()
  })

  it('extraSignalPatterns is copied out, not aliased', () => {
    const patterns = ['TOOL_TIMEOUT']
    const decoded = decodeSedimentSettings({ extraSignalPatterns: patterns })
    expect(decoded?.extraSignalPatterns).toEqual(patterns)
    if (decoded?.extraSignalPatterns !== undefined) {
      expect(decoded.extraSignalPatterns).not.toBe(patterns)
    }
  })
})
