/**
 * Behavior-lock baseline: freezes the current profile defaults verbatim.
 *
 * Plan: cci-longterm-refactor v0.13.1 (F17 — three-stage pipeline step 1: lock baseline)
 *
 * RULE: Before ANY profile default value changes, this file MUST pass unchanged.
 * If it fails, the change is breaking and requires an explicit review + this file update.
 *
 * @module dsh-context-compression-improved/tests/behavior-lock-profiles
 */
import { describe, expect, it } from 'vitest'
import {
  COMPRESSION_PROFILES,
  AUTO_COMPACT_THRESHOLD_LIMITS,
  DEFAULT_CUSTOM_COMPRESSION_POLICY,
  DEFAULT_PTC_COMPRESSION_POLICY,
  DEFAULT_SEDIMENT_SETTINGS,
  decodeCodeSkeletonSettings,
  decodeMonitorPanelSettings,
  decodeAutoCompactSettings,
  type CompressionProfile,
} from '../../src/profiles.ts'

describe('behavior-lock: profile enumeration (v0.12.1 baseline)', () => {
  it('locks the exact profile list and order (v0.15.1: +flash-tuned)', () => {
    expect(COMPRESSION_PROFILES).toEqual([
      'off',
      'native',
      'balanced',
      'cache-strict',
      'savings',
      'adaptive',
      'tokenpilot-inspired',
      'ptc',
      'flash-tuned',
      'custom',
    ] as const satisfies readonly CompressionProfile[])
  })
})

describe('behavior-lock: AUTO_COMPACT defaults (v0.12.1 baseline)', () => {
  it('locks threshold limits', () => {
    expect(AUTO_COMPACT_THRESHOLD_LIMITS).toEqual({
      min: 50,
      max: 90,
      step: 1,
      default: 80,
    })
  })
  it('decode(undefined) returns the default 80%', () => {
    expect(decodeAutoCompactSettings(undefined)).toEqual({ thresholdPercent: 80 })
  })
})

describe('behavior-lock: codeSkeleton default (BREAKING CHANGE v0.13.2: OFF→ON)', () => {
  it('decode(undefined) returns enabled=true (F4转正)', () => {
    expect(decodeCodeSkeletonSettings(undefined)).toEqual({ enabled: true })
  })
  it('codeSkeleton is now default-enabled globally', () => {
    expect(decodeCodeSkeletonSettings(undefined)!.enabled).toBe(true)
  })
})

describe('behavior-lock: monitorPanel default (v0.12.1 baseline)', () => {
  it('decode(undefined) returns enabled=false', () => {
    expect(decodeMonitorPanelSettings(undefined)).toEqual({ enabled: false })
  })
})

describe('behavior-lock: sediment default (v0.12.1 baseline)', () => {
  it('DEFAULT_SEDIMENT_SETTINGS is disabled with known parameters', () => {
    expect(DEFAULT_SEDIMENT_SETTINGS).toEqual({
      enabled: false,
      // v0.20.0 D2: no fold route configured with the default document, so the
      // narrative starts in the zero-LLM mechanical mode.
      mode: 'mechanical',
      granularity: 'turn',
      minClosingTokens: 120,
      rewriteGuardRatio: 3,
      maxTurnSpanTokens: 32_000,
      // plan turntail-fix keys
      tailRoundsKept: 0,
      // Turn-tail is ungated by default: 450k is the HOST's global-compaction
      // threshold, not a per-turn trigger (spec A4 corrected 2026-12-01).
      floorFraction: 0,
      floorCapTokens: 0,
      noiseProgressNotice: true,
      noiseKeepRecentNotices: 1,
      // plan cci-breakpoint-hot-compression §三: the runtime snapshot folds by
      // default (older copies only); the board injection stays raw until the
      // card's own board anchor ships.
      noiseRuntimeContext: true,
      noiseKeepRecentRuntimeContext: 1,
      noiseProgressBoard: false,
      // plan cci-forward-task-reference: the board's forward view is read by
      // default (an absent board already yields nothing, so ON is the no-op).
      // plan turntail-compaction-takeover: per-turn digest, every knob neutral.
      digestEnabled: false,
      digestProviderKind: 'aux',
      digestChunkMaxTokens: 3_500,
      digestConcurrency: 2,
      digestCoverageMin: 0.6,
      digestBudgetMs: 20_000,
      // plan cci-segment-denoise: semantic denoise tier, every knob neutral.
      denoiseEnabled: false,
      denoiseTailWaitMs: 2_500,
      denoiseConcurrency: 2,
      denoiseMaxSegmentsPerTurn: 12,
      denoiseProviderKind: 'aux',
      denoiseChunkTokens: 8_000,
      denoiseMaxChunks: 4,
      denoiseReasoningTokens: 2_000,
      // plan cci-breakpoint-hot-compression: precompute is ON (zero-append by
      // construction), the apply band defaults to `turn-end` (no in-turn prefix
      // rewrite), and the disk mirror stays off (a restart rarely reuses it).
      segmentPrecompute: true,
      segmentApplyAt: 'turn-end',
      segmentTtlMs: 1_800_000,
      segmentCacheMax: 8,
      segmentDiskCache: false,
      segmentMinTokens: 8_000,
      segmentCacheGate: 'strict',
      segmentMaxPerTurn: 2,
      segmentAnchorKinds: ['failure', 'user', 'write', 'stub'],
      // plan cci-breakpoint-hot-compression phase 4: the global-compaction
      // takeover is OFF and every band neutral, so the default document keeps
      // delegating to the Host engine (zero-drift baseline).
      compactTakeover: false,
      compactTriggerTokens: 350_000,
      compactUrgentTokens: 400_000,
      compactUpgradeConfirmed: false,
      compactRetainTokens: 20_000,
      compactHeadroomTokens: 20_000,
      compactThresholdPercent: null,
      compactBoundarySnap: 'natural',
      compactEarlyRequiresCoverage: true,
      takeoverThrottleMs: 15_000,
      takeoverMaxPerTurn: 2,
      // plan cci-breakpoint-hot-compression phase 6: the lean tier follows the
      // `savings` profile (`auto`), so the default document stays dormant, and
      // its deny list is exactly this plugin's three convenience tools.
      leanSurface: 'auto',
      leanPromptFree: true,
      leanToolDeny: ['context_compression_probe', 'context_compression_shallow', 'context_compression_discard'],
      leanCompactRatio: 0.25,
      leanCompactImmediate: false,
      leanNoPtc: true,
      forwardEnabled: true,
    })
  })
})

describe('behavior-lock: custom policy default (v0.12.1 baseline)', () => {
  it('DEFAULT_CUSTOM_COMPRESSION_POLICY locks all stage parameters', () => {
    expect(DEFAULT_CUSTOM_COMPRESSION_POLICY).toEqual({
      version: 3,
      unit: 'tokens',
      fresh: { enabled: true, trigger: 8_192, target: 3_072 },
      aggregate: { enabled: true, trigger: 32_768, target: 12_288 },
      history: {
        enabled: true,
        trigger: 500_000,
        keepRecentToolCalls: 10,
        keepRecentTokens: 64_000,
        minReclaim: 96_000,
      },
      prefixPolicy: 'pressure-break',
      tailTrim: { enabled: false, trigger: 700_000 },
    })
  })
})

describe('behavior-lock: PTC policy default (v0.12.1 baseline)', () => {
  it('DEFAULT_PTC_COMPRESSION_POLICY locks all stage parameters', () => {
    expect(DEFAULT_PTC_COMPRESSION_POLICY).toEqual({
      version: 3,
      unit: 'tokens',
      fresh: { enabled: true, trigger: 4_096, target: 1_536 },
      aggregate: { enabled: true, trigger: 16_384, target: 4_096 },
      history: {
        enabled: true,
        trigger: 20_000,
        keepRecentToolCalls: 8,
        keepRecentTokens: 8_000,
        minReclaim: 6_000,
      },
      prefixPolicy: 'pressure-break',
      tailTrim: { enabled: false, trigger: 700_000 },
    })
  })
})
