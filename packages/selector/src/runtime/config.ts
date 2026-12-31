/** Configuration resolution for the mixed deterministic context-compression selector. */

import z from '@deepseek-ai/schemastery'
import type {
  AutoCompactSettings,
  CodeSkeletonSettings,
  CompressionPolicy,
  MonitorPanelSettings,
  SedimentSettings,
  CompressionProfile,
  CustomCompressionPolicy,
  PresetOptions,
  PresetOptionsSettings,
  ContextCompressionSettings,
  ResolvedConfig,
  ToolResultPruneConfig,
} from './types.ts'
import { COMPRESSION_PROFILES } from './types.ts'
import {
  CustomCompressionPolicySchema,
  DEFAULT_CUSTOM_COMPRESSION_POLICY,
  DEFAULT_PTC_COMPRESSION_POLICY,
  resolveCustomPolicy,
  type CustomPolicyResolutionOptions,
} from './custom-policy.ts'
import { deepFreeze } from './value.ts'
import { migrateLegacyIntentSummary } from '../profiles.ts'

/** Settings namespace shared by the Host service and browser selector. */
export const CONTEXT_COMPRESSION_SETTINGS_NAMESPACE = 'context-compression'

/** Fixed native fallback marker. */
export const PRUNE_MARKER = '\n\n[... tool result middle pruned ...]\n\n'

/**
 * The one Auto Compact threshold contract shared by the settings UI, the
 * persisted settings schema, and the runtime resolver. Every integer in the
 * range is valid and entered directly in the UI.
 */
export const AUTO_COMPACT_THRESHOLD_LIMITS = deepFreeze({
  min: 50,
  max: 90,
  step: 1,
  default: 80,
} as const)

/** Narrow one untrusted value to a valid Auto Compact threshold percent. */
export function isValidAutoCompactThresholdPercent(value: unknown): value is number {
  return typeof value === 'number'
    && Number.isSafeInteger(value)
    && value >= AUTO_COMPACT_THRESHOLD_LIMITS.min
    && value <= AUTO_COMPACT_THRESHOLD_LIMITS.max
}

const AUTO_COMPACT_DEFAULT: AutoCompactSettings = deepFreeze({ thresholdPercent: AUTO_COMPACT_THRESHOLD_LIMITS.default })

/** Accept JSON-object records while rejecting class instances and exotic prototypes. */
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value) as object | null
  return prototype === Object.prototype || prototype === null
}

/** Reject exotic prototypes anywhere in the JSON-like settings tree. */
function assertPlainDataTree(value: unknown, seen: WeakSet<object> = new WeakSet()): void {
  if (value === null || typeof value !== 'object') return
  if (seen.has(value)) return
  seen.add(value)
  if (Array.isArray(value)) {
    for (const entry of value) assertPlainDataTree(entry, seen)
    return
  }
  if (!isPlainRecord(value)) {
    throw new TypeError('Context-compression settings must contain only plain objects')
  }
  for (const entry of Object.values(value)) assertPlainDataTree(entry, seen)
}

/**
 * Strictly parse the persisted autoCompact section. Schemastery object
 * defaults silently absorb null, empty, and extra-key sections, so this stays
 * hand-validated beside the top-level unknown-key check.
 */
function parseAutoCompactSettings(value: unknown): AutoCompactSettings {
  if (value === undefined) return AUTO_COMPACT_DEFAULT
  if (!isPlainRecord(value)) {
    throw new TypeError('Context-compression autoCompact must be a plain object')
  }
  const keys = Object.keys(value)
  if (keys.length !== 1 || keys[0] !== 'thresholdPercent') {
    throw new TypeError(`Context-compression autoCompact: expected exactly "thresholdPercent", got "${keys.join('", "')}"`)
  }
  const thresholdPercent = (value as Record<string, unknown>).thresholdPercent
  if (!isValidAutoCompactThresholdPercent(thresholdPercent)) {
    throw new TypeError(`Context-compression autoCompact.thresholdPercent (${String(thresholdPercent)}) must be an integer between ${String(AUTO_COMPACT_THRESHOLD_LIMITS.min)} and ${String(AUTO_COMPACT_THRESHOLD_LIMITS.max)}`)
  }
  return { thresholdPercent }
}

/**
 * Strictly parse the persisted codeSkeleton section. The gate is orthogonal
 * to every profile: absent inherits the lossless `false` default, while a
 * present-but-invalid section is an explicitly invalid document.
 */
function parseCodeSkeletonSettings(value: unknown): CodeSkeletonSettings {
  if (value === undefined) return { enabled: true } // F4: default ON since v0.13.2
  if (!isPlainRecord(value)) {
    throw new TypeError('Context-compression codeSkeleton must be a plain object')
  }
  const keys = Object.keys(value)
  if (keys.length !== 1 || keys[0] !== 'enabled') {
    throw new TypeError(`Context-compression codeSkeleton: expected exactly "enabled", got "${keys.join('", "')}"`)
  }
  const enabled = (value as Record<string, unknown>).enabled
  if (typeof enabled !== 'boolean') {
    throw new TypeError('Context-compression codeSkeleton.enabled must be a boolean')
  }
  return { enabled }
}

/**
 * Strictly parse the persisted monitorPanel section. Mirrors the codeSkeleton
 * section semantics: absent inherits the hidden default, while a
 * present-but-invalid section is an explicitly invalid document.
 */
function parseMonitorPanelSettings(value: unknown): MonitorPanelSettings {
  if (value === undefined) return { enabled: false }
  if (!isPlainRecord(value)) {
    throw new TypeError('Context-compression monitorPanel must be a plain object')
  }
  const keys = Object.keys(value)
  if (keys.length !== 1 || keys[0] !== 'enabled') {
    throw new TypeError(`Context-compression monitorPanel: expected exactly "enabled", got "${keys.join('", "')}"`)
  }
  const enabled = (value as Record<string, unknown>).enabled
  if (typeof enabled !== 'boolean') {
    throw new TypeError('Context-compression monitorPanel.enabled must be a boolean')
  }
  return { enabled }
}

/**
 * Concrete (non-optional) digest defaults. Declared separately so the parsed
 * section carries real values instead of `undefined` under
 * `exactOptionalPropertyTypes`.
 */
export const DIGEST_DEFAULTS = Object.freeze({
  digestEnabled: false,
  digestProviderKind: 'aux' as const,
  digestChunkMaxTokens: 3_500,
  digestConcurrency: 2,
  digestCoverageMin: 0.6,
  digestBudgetMs: 20_000,
})

/** Denoise defaults (plan cci-segment-denoise): every knob neutral until switched on. */
export const DENOISE_DEFAULTS = Object.freeze({
  denoiseEnabled: false,
  denoiseTailWaitMs: 2_500,
  denoiseConcurrency: 2,
  denoiseMaxSegmentsPerTurn: 12,
  denoiseProviderKind: 'aux' as const,
  denoiseChunkTokens: 8_000,
  denoiseMaxChunks: 4,
  denoiseReasoningTokens: 2_000,
})

/**
 * Segment-card defaults (plan cci-breakpoint-hot-compression): concrete so the
 * parser's per-field fallbacks survive `exactOptionalPropertyTypes` — the
 * interface's optional fields would otherwise widen each default to
 * `T | undefined`, which is exactly the drift these constants prevent.
 */
export const SEGMENT_DEFAULTS = Object.freeze({
  segmentPrecompute: true,
  segmentApplyAt: 'turn-end' as const,
  segmentTtlMs: 1_800_000,
  segmentCacheMax: 8,
  segmentDiskCache: false,
  segmentMinTokens: 8_000,
  segmentCacheGate: 'strict' as const,
  segmentMaxPerTurn: 2,
  segmentAnchorKinds: Object.freeze(['failure', 'user', 'write', 'stub'] as const),
})

/**
 * Global-compaction takeover defaults (plan cci-breakpoint-hot-compression
 * Phase 4, spec B7). OFF by default: the bands below only matter once
 * `compactTakeover` is on, and the row config only changes when
 * `digestEnabled` is on — so this whole block is inert for existing users.
 */
export const TAKEOVER_DEFAULTS = Object.freeze({
  compactTakeover: false,
  compactTriggerTokens: 350_000,
  compactUrgentTokens: 400_000,
  compactUpgradeConfirmed: false,
  compactRetainTokens: 20_000,
  compactHeadroomTokens: 20_000,
  compactThresholdPercent: null as number | null,
  compactBoundarySnap: 'natural' as const,
  compactEarlyRequiresCoverage: true,
  takeoverThrottleMs: 15_000,
  takeoverMaxPerTurn: 2,
})

/**
 * Lean equivalent-tier defaults (plan cci-breakpoint-hot-compression Phase 6,
 * spec §五 F7). `auto` keeps the tier dormant outside the `savings` profile, so
 * the shipped behaviour of every other profile is unchanged. The default deny
 * list holds exactly this plugin's three convenience tools: `retrieve` stays
 * registered because the compaction chain uses it as the recall fallback.
 */
export const LEAN_DEFAULTS = Object.freeze({
  leanSurface: 'auto' as const,
  leanPromptFree: true,
  leanToolDeny: Object.freeze([
    'context_compression_probe',
    'context_compression_shallow',
    'context_compression_discard',
  ] as const),
  leanCompactRatio: 0.25,
  leanCompactImmediate: false,
  leanNoPtc: true,
})

/** Off defaults for the sediment gate; mirrored browser-side in profiles.ts DEFAULT_SEDIMENT_SETTINGS. */
export const DEFAULT_SEDIMENT_SETTINGS: SedimentSettings = {
  enabled: false,
  mode: 'mechanical',
  granularity: 'turn',
  minClosingTokens: 120,
  rewriteGuardRatio: 3,
  maxTurnSpanTokens: 32_000,
  tailRoundsKept: 0,
  // Turn-tail is GATED OFF by default: the 450k figure belongs to the HOST's
  // global compaction, not to per-turn tail compression. Turn-tail compresses
  // every turn regardless of turn index or context-window size; these two keys
  // are an opt-in emergency brake (set either above 0 to re-enable a floor).
  floorFraction: 0,
  floorCapTokens: 0,
  noiseProgressNotice: true,
  noiseKeepRecentNotices: 1,
  // History-injection cleanup (plan cci-breakpoint-hot-compression §三.3). The
  // runtime snapshot accumulates one user/message per turn, so folding the
  // older copies is ON by default; the board injection stays raw until the
  // card's own board anchor ships (folding it early would hide task state).
  noiseRuntimeContext: true,
  noiseKeepRecentRuntimeContext: 1,
  noiseProgressBoard: false,
  // Forward view of the progress board (plan cci-forward-task-reference): ON by
  // default. A host without the board already produces nothing, so the switch
  // only suppresses the read itself, never a behaviour users had before.
  forwardEnabled: true,
  // Per-turn digest (plan turntail-compaction-takeover): every knob is neutral
  // by default — the feature is inert until `digestEnabled` is turned on.
  digestEnabled: false,
  digestProviderKind: 'aux',
  digestChunkMaxTokens: 3_500,
  digestConcurrency: 2,
  digestCoverageMin: 0.6,
  digestBudgetMs: 20_000,
  denoiseEnabled: false,
  denoiseTailWaitMs: 2_500,
  denoiseConcurrency: 2,
  denoiseMaxSegmentsPerTurn: 12,
  denoiseProviderKind: 'aux',
  denoiseChunkTokens: 8_000,
  denoiseMaxChunks: 4,
  denoiseReasoningTokens: 2_000,
  // Breakpoint segment cards (plan cci-breakpoint-hot-compression phase 2).
  // Precompute is ON but apply lands at `turn-end` only: the two bands are
  // independent, and `off` is the zero-drift switch (no append, no cost).
  segmentPrecompute: true,
  segmentApplyAt: 'turn-end',
  segmentTtlMs: 1_800_000,
  segmentCacheMax: 8,
  segmentDiskCache: false,
  segmentMinTokens: 8_000,
  segmentCacheGate: 'strict',
  segmentMaxPerTurn: 2,
  segmentAnchorKinds: ['failure', 'user', 'write', 'stub'],
  // Global-compaction takeover (Phase 4): OFF, and every band neutral — the
  // engine delegates to the Host until `compactTakeover` is turned on.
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
  // Lean equivalent tier (Phase 6): `auto` keeps it dormant outside the savings
  // profile; the deny list is this plugin's three convenience tools.
  leanSurface: 'auto',
  leanPromptFree: true,
  leanToolDeny: ['context_compression_probe', 'context_compression_shallow', 'context_compression_discard'],
  leanCompactRatio: 0.25,
  leanCompactImmediate: false,
  leanNoPtc: true,
}

const SEDIMENT_KEYS: ReadonlySet<string> = new Set([
  'enabled', 'mode', 'granularity', 'minClosingTokens', 'rewriteGuardRatio', 'maxTurnSpanTokens', 'extraSignalPatterns',
  'tailRoundsKept', 'floorFraction', 'floorCapTokens', 'noiseProgressNotice', 'noiseKeepRecentNotices',
  'noiseRuntimeContext', 'noiseKeepRecentRuntimeContext', 'noiseProgressBoard',
  'forwardEnabled',
  'foldMode', 'foldBaseUrl', 'foldBaseUrlKey', 'foldStrataProvider', 'foldStrataModel', 'foldLocal35Provider', 'foldLocal35Model',
  'digestEnabled', 'digestProviderKind', 'digestChunkMaxTokens', 'digestConcurrency', 'digestCoverageMin', 'digestBudgetMs',
  'denoiseEnabled', 'denoiseTailWaitMs', 'denoiseConcurrency', 'denoiseMaxSegmentsPerTurn', 'denoiseProviderKind',
  'denoiseChunkTokens', 'denoiseMaxChunks', 'denoiseReasoningTokens',
  'segmentPrecompute', 'segmentApplyAt', 'segmentTtlMs', 'segmentCacheMax', 'segmentDiskCache',
  'segmentMinTokens', 'segmentCacheGate', 'segmentMaxPerTurn', 'segmentAnchorKinds',
  'compactTakeover', 'compactTriggerTokens', 'compactUrgentTokens', 'compactUpgradeConfirmed',
  'compactRetainTokens', 'compactHeadroomTokens', 'compactThresholdPercent', 'compactBoundarySnap',
  'compactEarlyRequiresCoverage', 'takeoverThrottleMs', 'takeoverMaxPerTurn',
  'leanSurface', 'leanPromptFree', 'leanToolDeny', 'leanCompactRatio', 'leanCompactImmediate', 'leanNoPtc',
])

function isSafeSignalPatternSource(entry: unknown): boolean {
  return typeof entry === 'string' && entry.length > 0 && entry.length <= 200
    && (() => { try { new RegExp(entry); return true } catch { return false } })()
}

/**
 * Strictly parse the persisted sediment section (plan cci-sedimentation-triage
 * T0.2/T0.3): absent inherits the off defaults; present-but-invalid values
 * throw — never coerced, never silently dropped.
 */
function parseSedimentSettings(value: unknown): SedimentSettings {
  if (value === undefined) return { ...DEFAULT_SEDIMENT_SETTINGS }
  if (!isPlainRecord(value)) {
    throw new TypeError('Context-compression sediment must be a plain object')
  }
  const unknownKey = Object.keys(value).find(key => !SEDIMENT_KEYS.has(key))
  if (unknownKey !== undefined) {
    throw new TypeError(`Context-compression sediment: unknown key "${unknownKey}"`)
  }
  if (value.enabled !== undefined && typeof value.enabled !== 'boolean') {
    throw new TypeError('Context-compression sediment.enabled must be a boolean')
  }
  if (value.granularity !== undefined && value.granularity !== 'turn' && value.granularity !== 'span') {
    throw new TypeError('Context-compression sediment.granularity must be "turn" or "span"')
  }
  if (value.mode !== undefined && value.mode !== 'mechanical' && value.mode !== 'llm-first') {
    throw new TypeError('Context-compression sediment.mode must be "mechanical" or "llm-first"')
  }
  const bounded: Array<[string, unknown, number, number]> = [
    ['minClosingTokens', value.minClosingTokens, 40, 2_000],
    ['rewriteGuardRatio', value.rewriteGuardRatio, 1, 10],
    ['maxTurnSpanTokens', value.maxTurnSpanTokens, 4_000, 64_000],
  ]
  for (const [name, entry, min, max] of bounded) {
    if (entry !== undefined
      && (typeof entry !== 'number' || !Number.isSafeInteger(entry) || entry < min || entry > max)) {
      throw new TypeError(`Context-compression sediment.${name} must be an integer in [${min}, ${max}]`)
    }
  }
  if (value.extraSignalPatterns !== undefined) {
    if (!Array.isArray(value.extraSignalPatterns)
      || value.extraSignalPatterns.some(entry => !isSafeSignalPatternSource(entry))) {
      throw new TypeError('Context-compression sediment.extraSignalPatterns must be parseable non-empty patterns')
    }
  }
  if (value.tailRoundsKept !== undefined
    && (typeof value.tailRoundsKept !== 'number' || !Number.isSafeInteger(value.tailRoundsKept)
      || value.tailRoundsKept < 0 || value.tailRoundsKept > 3)) {
    throw new TypeError('Context-compression sediment.tailRoundsKept must be an integer in [0, 3]')
  }
  if (value.noiseKeepRecentNotices !== undefined
    && (typeof value.noiseKeepRecentNotices !== 'number' || !Number.isSafeInteger(value.noiseKeepRecentNotices)
      || value.noiseKeepRecentNotices < 0 || value.noiseKeepRecentNotices > 3)) {
    throw new TypeError('Context-compression sediment.noiseKeepRecentNotices must be an integer in [0, 3]')
  }
  if (value.floorFraction !== undefined
    && (typeof value.floorFraction !== 'number' || !Number.isFinite(value.floorFraction)
      || value.floorFraction < 0 || value.floorFraction > 1)) {
    throw new TypeError('Context-compression sediment.floorFraction must be a number in [0, 1] (0 = no floor)')
  }
  if (value.floorCapTokens !== undefined
    && (typeof value.floorCapTokens !== 'number' || !Number.isSafeInteger(value.floorCapTokens)
      || value.floorCapTokens < 0)) {
    throw new TypeError('Context-compression sediment.floorCapTokens must be a non-negative integer (0 = no floor)')
  }
  if (value.noiseProgressNotice !== undefined && typeof value.noiseProgressNotice !== 'boolean') {
    throw new TypeError('Context-compression sediment.noiseProgressNotice must be a boolean')
  }
  if (value.noiseRuntimeContext !== undefined && typeof value.noiseRuntimeContext !== 'boolean') {
    throw new TypeError('Context-compression sediment.noiseRuntimeContext must be a boolean')
  }
  if (value.noiseProgressBoard !== undefined && typeof value.noiseProgressBoard !== 'boolean') {
    throw new TypeError('Context-compression sediment.noiseProgressBoard must be a boolean')
  }
  if (value.noiseKeepRecentRuntimeContext !== undefined
    && (typeof value.noiseKeepRecentRuntimeContext !== 'number'
      || !Number.isSafeInteger(value.noiseKeepRecentRuntimeContext)
      || value.noiseKeepRecentRuntimeContext < 0 || value.noiseKeepRecentRuntimeContext > 3)) {
    throw new TypeError('Context-compression sediment.noiseKeepRecentRuntimeContext must be an integer in [0, 3]')
  }
  if (value.forwardEnabled !== undefined && typeof value.forwardEnabled !== 'boolean') {
    throw new TypeError('Context-compression sediment.forwardEnabled must be a boolean')
  }
  if (value.foldMode !== undefined && value.foldMode !== '' && value.foldMode !== 'host' && value.foldMode !== 'direct') {
    throw new TypeError('Context-compression sediment.foldMode must be "", "host", or "direct"')
  }
  for (const key of ['foldBaseUrl', 'foldBaseUrlKey', 'foldStrataProvider', 'foldStrataModel', 'foldLocal35Provider', 'foldLocal35Model'] as const) {
    if (value[key] !== undefined && typeof value[key] !== 'string') {
      throw new TypeError(`Context-compression sediment.${key} must be a string`)
    }
  }
  // Per-turn digest knobs (plan turntail-compaction-takeover): closed enum plus
  // four bounded integers — never coerced, and the message names the field.
  if (value.digestEnabled !== undefined && typeof value.digestEnabled !== 'boolean') {
    throw new TypeError('Context-compression sediment.digestEnabled must be a boolean')
  }
  if (value.digestProviderKind !== undefined
    && value.digestProviderKind !== 'aux' && value.digestProviderKind !== 'main') {
    throw new TypeError('Context-compression sediment.digestProviderKind must be "aux" or "main"')
  }
  const digestBounded: Array<[string, unknown, number, number]> = [
    ['digestChunkMaxTokens', value.digestChunkMaxTokens, 1_000, 8_000],
    ['digestConcurrency', value.digestConcurrency, 1, 4],
    ['digestBudgetMs', value.digestBudgetMs, 2_000, 60_000],
  ]
  for (const [name, entry, min, max] of digestBounded) {
    if (entry !== undefined
      && (typeof entry !== 'number' || !Number.isSafeInteger(entry) || entry < min || entry > max)) {
      throw new TypeError(`Context-compression sediment.${name} must be an integer in [${min}, ${max}]`)
    }
  }
  if (value.digestCoverageMin !== undefined
    && (typeof value.digestCoverageMin !== 'number' || !Number.isFinite(value.digestCoverageMin)
      || value.digestCoverageMin < 0.3 || value.digestCoverageMin > 1)) {
    throw new TypeError('Context-compression sediment.digestCoverageMin must be a number in [0.3, 1]')
  }
  // Semantic denoise knobs (plan cci-segment-denoise): same discipline — a
  // closed enum plus bounded integers, never coerced, and the message names
  // the field so a bad profile is fixable from the error alone.
  if (value.denoiseEnabled !== undefined && typeof value.denoiseEnabled !== 'boolean') {
    throw new TypeError('Context-compression sediment.denoiseEnabled must be a boolean')
  }
  if (value.denoiseProviderKind !== undefined
    && value.denoiseProviderKind !== 'aux' && value.denoiseProviderKind !== 'main') {
    throw new TypeError('Context-compression sediment.denoiseProviderKind must be "aux" or "main"')
  }
  const denoiseBounded: Array<[string, unknown, number, number]> = [
    ['denoiseTailWaitMs', value.denoiseTailWaitMs, 0, 5_000],
    ['denoiseConcurrency', value.denoiseConcurrency, 1, 4],
    ['denoiseMaxSegmentsPerTurn', value.denoiseMaxSegmentsPerTurn, 1, 16],
    ['denoiseChunkTokens', value.denoiseChunkTokens, 1_000, 16_000],
    ['denoiseMaxChunks', value.denoiseMaxChunks, 1, 8],
    ['denoiseReasoningTokens', value.denoiseReasoningTokens, 0, 8_000],
  ]
  for (const [name, entry, min, max] of denoiseBounded) {
    if (entry !== undefined
      && (typeof entry !== 'number' || !Number.isSafeInteger(entry) || entry < min || entry > max)) {
      throw new TypeError(`Context-compression sediment.${name} must be an integer in [${min}, ${max}]`)
    }
  }
  // Breakpoint segment keys (plan cci-breakpoint-hot-compression, task_21).
  // Every bound names its own key: a rejected document must tell the user which
  // of nine new keys is wrong, never a generic "bad sediment section".
  for (const name of ['segmentPrecompute', 'segmentDiskCache'] as const) {
    const entry = value[name]
    if (entry !== undefined && typeof entry !== 'boolean') {
      throw new TypeError(`Context-compression sediment.${name} must be a boolean`)
    }
  }
  if (value.segmentApplyAt !== undefined
    && value.segmentApplyAt !== 'turn-end' && value.segmentApplyAt !== 'pre-step' && value.segmentApplyAt !== 'off') {
    throw new TypeError('Context-compression sediment.segmentApplyAt must be "turn-end", "pre-step", or "off"')
  }
  if (value.segmentCacheGate !== undefined
    && value.segmentCacheGate !== 'strict' && value.segmentCacheGate !== 'off') {
    throw new TypeError('Context-compression sediment.segmentCacheGate must be "strict" or "off"')
  }
  const segmentBounds: ReadonlyArray<readonly [string, number, number]> = [
    ['segmentTtlMs', 60_000, 21_600_000],
    ['segmentCacheMax', 1, 64],
    ['segmentMinTokens', 1_000, 100_000],
    ['segmentMaxPerTurn', 0, 8],
  ]
  for (const [name, min, max] of segmentBounds) {
    const entry = value[name]
    if (entry !== undefined
      && (typeof entry !== 'number' || !Number.isSafeInteger(entry) || entry < min || entry > max)) {
      throw new TypeError(`Context-compression sediment.${name} must be an integer in [${min}, ${max}]`)
    }
  }
  if (value.segmentAnchorKinds !== undefined) {
    const kinds = value.segmentAnchorKinds
    if (!Array.isArray(kinds)
      || kinds.some((entry: unknown) => entry !== 'failure' && entry !== 'user' && entry !== 'write' && entry !== 'stub')
      || new Set(kinds).size !== kinds.length) {
      throw new TypeError('Context-compression sediment.segmentAnchorKinds must be a duplicate-free subset of ["failure","user","write","stub"]')
    }
  }
  // Global-compaction takeover keys (plan cci-breakpoint-hot-compression
  // Phase 4, task_32 + task_34). Same discipline as the segment block: every
  // rejection names its own key, `0` is a legitimate lower bound for the
  // headroom (it means "no reservation"), and `null` is a value — not an
  // omission — for the ratio percent.
  for (const name of ['compactTakeover', 'compactUpgradeConfirmed', 'compactEarlyRequiresCoverage'] as const) {
    const entry = value[name]
    if (entry !== undefined && typeof entry !== 'boolean') {
      throw new TypeError(`Context-compression sediment.${name} must be a boolean`)
    }
  }
  if (value.compactBoundarySnap !== undefined
    && value.compactBoundarySnap !== 'natural' && value.compactBoundarySnap !== 'round'
    && value.compactBoundarySnap !== 'off') {
    throw new TypeError('Context-compression sediment.compactBoundarySnap must be "natural", "round", or "off"')
  }
  if (value.compactThresholdPercent !== undefined && value.compactThresholdPercent !== null
    && (typeof value.compactThresholdPercent !== 'number'
      || !Number.isSafeInteger(value.compactThresholdPercent)
      || value.compactThresholdPercent < 20 || value.compactThresholdPercent > 90)) {
    throw new TypeError('Context-compression sediment.compactThresholdPercent must be null or an integer in [20, 90]')
  }
  const takeoverBounds: ReadonlyArray<readonly [string, number, number]> = [
    ['compactTriggerTokens', 300_000, 400_000],
    ['compactUrgentTokens', 400_000, 500_000],
    ['compactRetainTokens', 2_000, 200_000],
    ['compactHeadroomTokens', 0, 200_000],
    ['takeoverThrottleMs', 5_000, 120_000],
    ['takeoverMaxPerTurn', 1, 4],
  ]
  for (const [name, min, max] of takeoverBounds) {
    const entry = value[name]
    if (entry !== undefined
      && (typeof entry !== 'number' || !Number.isSafeInteger(entry) || entry < min || entry > max)) {
      throw new TypeError(`Context-compression sediment.${name} must be an integer in [${min}, ${max}]`)
    }
  }
  const takeTrigger = (value.compactTriggerTokens as number | undefined) ?? TAKEOVER_DEFAULTS.compactTriggerTokens
  const takeUrgent = (value.compactUrgentTokens as number | undefined) ?? TAKEOVER_DEFAULTS.compactUrgentTokens
  const takeConfirmed = (value.compactUpgradeConfirmed as boolean | undefined) ?? TAKEOVER_DEFAULTS.compactUpgradeConfirmed
  if (takeUrgent <= takeTrigger) {
    throw new TypeError('Context-compression sediment.compactUrgentTokens must be greater than sediment.compactTriggerTokens')
  }
  if (takeUrgent > 400_000 && !takeConfirmed) {
    throw new TypeError('Context-compression sediment.compactUrgentTokens above 400000 requires sediment.compactUpgradeConfirmed')
  }
  // Lean equivalent tier (plan cci-breakpoint-hot-compression Phase 6, spec F7).
  // Every rejection names its own key: the GUI shows the thrown message verbatim
  // and the settings document is written path-addressed, so a generic "invalid
  // sediment" would tell the user nothing about which knob to fix.
  if (value.leanSurface !== undefined
    && value.leanSurface !== 'auto' && value.leanSurface !== 'on' && value.leanSurface !== 'off') {
    throw new TypeError('Context-compression sediment.leanSurface must be "auto", "on", or "off"')
  }
  for (const name of ['leanPromptFree', 'leanCompactImmediate', 'leanNoPtc'] as const) {
    const entry = value[name]
    if (entry !== undefined && typeof entry !== 'boolean') {
      throw new TypeError(`Context-compression sediment.${name} must be a boolean`)
    }
  }
  if (value.leanCompactRatio !== undefined
    && (typeof value.leanCompactRatio !== 'number' || !Number.isFinite(value.leanCompactRatio)
      || value.leanCompactRatio < 0.15 || value.leanCompactRatio > 0.40)) {
    throw new TypeError('Context-compression sediment.leanCompactRatio must be a number in [0.15, 0.40]')
  }
  if (value.leanToolDeny !== undefined) {
    const list = value.leanToolDeny
    if (!Array.isArray(list)) {
      throw new TypeError('Context-compression sediment.leanToolDeny must be an array of tool names')
    }
    if (list.length > 16) {
      throw new TypeError('Context-compression sediment.leanToolDeny allows at most 16 tool names')
    }
    if (list.some(entry => typeof entry !== 'string' || entry.trim() === '')) {
      throw new TypeError('Context-compression sediment.leanToolDeny entries must be non-empty strings')
    }
  }
  return {
    enabled: value.enabled as boolean | undefined ?? DEFAULT_SEDIMENT_SETTINGS.enabled,
    // D2: an explicit value wins; a configured fold route implies llm-first so
    // upgrading never silently downgrades an existing LLM narration user.
    mode: (value.mode as 'mechanical' | 'llm-first' | undefined)
      ?? (((value.foldMode as string | undefined) ?? '') === '' ? 'mechanical' : 'llm-first'),
    granularity: value.granularity as 'turn' | 'span' | undefined ?? DEFAULT_SEDIMENT_SETTINGS.granularity,
    minClosingTokens: value.minClosingTokens as number | undefined ?? DEFAULT_SEDIMENT_SETTINGS.minClosingTokens,
    rewriteGuardRatio: value.rewriteGuardRatio as number | undefined ?? DEFAULT_SEDIMENT_SETTINGS.rewriteGuardRatio,
    maxTurnSpanTokens: value.maxTurnSpanTokens as number | undefined ?? DEFAULT_SEDIMENT_SETTINGS.maxTurnSpanTokens,
    tailRoundsKept: value.tailRoundsKept as number | undefined ?? 0,
    floorFraction: value.floorFraction as number | undefined ?? 0,
    floorCapTokens: value.floorCapTokens as number | undefined ?? 0,
    noiseProgressNotice: value.noiseProgressNotice as boolean | undefined ?? true,
    noiseKeepRecentNotices: value.noiseKeepRecentNotices as number | undefined ?? 1,
    noiseRuntimeContext: value.noiseRuntimeContext as boolean | undefined ?? true,
    noiseKeepRecentRuntimeContext: value.noiseKeepRecentRuntimeContext as number | undefined ?? 1,
    noiseProgressBoard: value.noiseProgressBoard as boolean | undefined ?? false,
    forwardEnabled: value.forwardEnabled as boolean | undefined ?? true,
    ...value.extraSignalPatterns === undefined
      ? {}
      : { extraSignalPatterns: [...value.extraSignalPatterns as string[]] },
    ...(value.foldMode === undefined ? {} : { foldMode: value.foldMode as '' | 'host' | 'direct' }),
    ...(value.foldBaseUrl === undefined ? {} : { foldBaseUrl: value.foldBaseUrl as string }),
    ...(value.foldBaseUrlKey === undefined ? {} : { foldBaseUrlKey: value.foldBaseUrlKey as string }),
    ...(value.foldStrataProvider === undefined ? {} : { foldStrataProvider: value.foldStrataProvider as string }),
    ...(value.foldStrataModel === undefined ? {} : { foldStrataModel: value.foldStrataModel as string }),
    ...(value.foldLocal35Provider === undefined ? {} : { foldLocal35Provider: value.foldLocal35Provider as string }),
    ...(value.foldLocal35Model === undefined ? {} : { foldLocal35Model: value.foldLocal35Model as string }),
    digestEnabled: value.digestEnabled as boolean | undefined ?? DIGEST_DEFAULTS.digestEnabled,
    digestProviderKind: value.digestProviderKind as 'aux' | 'main' | undefined ?? DIGEST_DEFAULTS.digestProviderKind,
    digestChunkMaxTokens: value.digestChunkMaxTokens as number | undefined ?? DIGEST_DEFAULTS.digestChunkMaxTokens,
    digestConcurrency: value.digestConcurrency as number | undefined ?? DIGEST_DEFAULTS.digestConcurrency,
    digestCoverageMin: value.digestCoverageMin as number | undefined ?? DIGEST_DEFAULTS.digestCoverageMin,
    digestBudgetMs: value.digestBudgetMs as number | undefined ?? DIGEST_DEFAULTS.digestBudgetMs,
    denoiseEnabled: value.denoiseEnabled as boolean | undefined ?? DENOISE_DEFAULTS.denoiseEnabled,
    denoiseTailWaitMs: value.denoiseTailWaitMs as number | undefined ?? DENOISE_DEFAULTS.denoiseTailWaitMs,
    denoiseConcurrency: value.denoiseConcurrency as number | undefined ?? DENOISE_DEFAULTS.denoiseConcurrency,
    denoiseMaxSegmentsPerTurn: value.denoiseMaxSegmentsPerTurn as number | undefined
      ?? DENOISE_DEFAULTS.denoiseMaxSegmentsPerTurn,
    denoiseProviderKind: value.denoiseProviderKind as 'aux' | 'main' | undefined
      ?? DENOISE_DEFAULTS.denoiseProviderKind,
    denoiseChunkTokens: value.denoiseChunkTokens as number | undefined ?? DENOISE_DEFAULTS.denoiseChunkTokens,
    denoiseMaxChunks: value.denoiseMaxChunks as number | undefined ?? DENOISE_DEFAULTS.denoiseMaxChunks,
    denoiseReasoningTokens: value.denoiseReasoningTokens as number | undefined
      ?? DENOISE_DEFAULTS.denoiseReasoningTokens,
    segmentPrecompute: value.segmentPrecompute as boolean | undefined ?? SEGMENT_DEFAULTS.segmentPrecompute,
    segmentApplyAt: value.segmentApplyAt as 'turn-end' | 'pre-step' | 'off' | undefined
      ?? SEGMENT_DEFAULTS.segmentApplyAt,
    segmentTtlMs: value.segmentTtlMs as number | undefined ?? SEGMENT_DEFAULTS.segmentTtlMs,
    segmentCacheMax: value.segmentCacheMax as number | undefined ?? SEGMENT_DEFAULTS.segmentCacheMax,
    segmentDiskCache: value.segmentDiskCache as boolean | undefined ?? SEGMENT_DEFAULTS.segmentDiskCache,
    segmentMinTokens: value.segmentMinTokens as number | undefined ?? SEGMENT_DEFAULTS.segmentMinTokens,
    segmentCacheGate: value.segmentCacheGate as 'strict' | 'off' | undefined ?? SEGMENT_DEFAULTS.segmentCacheGate,
    segmentMaxPerTurn: value.segmentMaxPerTurn as number | undefined ?? SEGMENT_DEFAULTS.segmentMaxPerTurn,
    segmentAnchorKinds: value.segmentAnchorKinds === undefined
      ? [...SEGMENT_DEFAULTS.segmentAnchorKinds]
      : [...value.segmentAnchorKinds as Array<'failure' | 'user' | 'write' | 'stub'>],
    compactTakeover: value.compactTakeover as boolean | undefined ?? TAKEOVER_DEFAULTS.compactTakeover,
    compactTriggerTokens: value.compactTriggerTokens as number | undefined ?? TAKEOVER_DEFAULTS.compactTriggerTokens,
    compactUrgentTokens: value.compactUrgentTokens as number | undefined ?? TAKEOVER_DEFAULTS.compactUrgentTokens,
    compactUpgradeConfirmed: value.compactUpgradeConfirmed as boolean | undefined
      ?? TAKEOVER_DEFAULTS.compactUpgradeConfirmed,
    compactRetainTokens: value.compactRetainTokens as number | undefined ?? TAKEOVER_DEFAULTS.compactRetainTokens,
    compactHeadroomTokens: value.compactHeadroomTokens as number | undefined
      ?? TAKEOVER_DEFAULTS.compactHeadroomTokens,
    compactThresholdPercent: value.compactThresholdPercent === undefined
      ? TAKEOVER_DEFAULTS.compactThresholdPercent
      : value.compactThresholdPercent as number | null,
    compactBoundarySnap: value.compactBoundarySnap as 'natural' | 'round' | 'off' | undefined
      ?? TAKEOVER_DEFAULTS.compactBoundarySnap,
    compactEarlyRequiresCoverage: value.compactEarlyRequiresCoverage as boolean | undefined
      ?? TAKEOVER_DEFAULTS.compactEarlyRequiresCoverage,
    takeoverThrottleMs: value.takeoverThrottleMs as number | undefined ?? TAKEOVER_DEFAULTS.takeoverThrottleMs,
    takeoverMaxPerTurn: value.takeoverMaxPerTurn as number | undefined ?? TAKEOVER_DEFAULTS.takeoverMaxPerTurn,
    leanSurface: value.leanSurface as 'auto' | 'on' | 'off' | undefined ?? LEAN_DEFAULTS.leanSurface,
    leanPromptFree: value.leanPromptFree as boolean | undefined ?? LEAN_DEFAULTS.leanPromptFree,
    // A fresh array each parse: the frozen default must never leak into a
    // mutable settings document (a caller push would poison every later parse).
    leanToolDeny: value.leanToolDeny === undefined
      ? [...LEAN_DEFAULTS.leanToolDeny]
      : [...value.leanToolDeny as string[]],
    leanCompactRatio: value.leanCompactRatio as number | undefined ?? LEAN_DEFAULTS.leanCompactRatio,
    leanCompactImmediate: value.leanCompactImmediate as boolean | undefined ?? LEAN_DEFAULTS.leanCompactImmediate,
    leanNoPtc: value.leanNoPtc as boolean | undefined ?? LEAN_DEFAULTS.leanNoPtc,
  }
}

/**
 * Parse the optional tokenpilot-inspired preset sub-capability section. Absent
 * inherits the preset defaults; present-but-invalid is rejected, mirroring the
 * codeSkeleton section semantics.
 */
export function parsePresetOptionsSettings(value: unknown): PresetOptionsSettings | undefined {
  if (value === undefined) return undefined
  if (!isPlainRecord(value)) {
    throw new TypeError('Context-compression presetOptions must be a plain object')
  }
  const allowed = new Set([
    'dedupeToolResults', 'summaryLocator', 'prefixStabilizer', 'readState', 'estimatorMode',
    'estimatorProvider', 'estimatorModel', 'estimatorBaseUrl', 'estimatorApiKey', 'estimatorTimeoutMs',
    // Legacy keys of the retired human-gated review pipeline. They stay in the
    // ACCEPTED set on purpose: the keys are persisted in existing settings
    // documents, and rejecting them would make this plugin fail to load on an
    // upgrade. They are read by nothing — the gate they configured no longer
    // exists, and a reduction never blocks automatic processing.
    'reviewMode', 'reviewTimeoutTurns', 'cacheHitDiscountAlpha', 'reviewHighImpactTokens',
    'advisorMode', 'advisorTimeoutMs', 'advisorRefreshTurns', 'advisorScoreThreshold', 'advisorSampleLimit',
    'advisorMinTokens',
  ])
  const unknown = Object.keys(value).find(key => !allowed.has(key))
  if (unknown !== undefined) {
    throw new TypeError(`Context-compression presetOptions: unknown key "${unknown}"`)
  }
  const booleans = ['dedupeToolResults', 'summaryLocator', 'prefixStabilizer', 'readState'] as const
  for (const key of booleans) {
    const entry = value[key]
    if (entry !== undefined && typeof entry !== 'boolean') {
      throw new TypeError(`Context-compression presetOptions.${key} must be a boolean`)
    }
  }
  const estimatorMode = value.estimatorMode
  if (estimatorMode !== undefined && estimatorMode !== '' && estimatorMode !== 'host' && estimatorMode !== 'direct') {
    throw new TypeError('Context-compression presetOptions.estimatorMode must be "", "host", or "direct"')
  }
  const advisorMode = value.advisorMode
  if (advisorMode !== undefined && advisorMode !== '' && advisorMode !== 'host' && advisorMode !== 'direct') {
    throw new TypeError('Context-compression presetOptions.advisorMode must be "", "host", or "direct"')
  }
  const advisorTimeoutMs = value.advisorTimeoutMs
  if (advisorTimeoutMs !== undefined
    && (typeof advisorTimeoutMs !== 'number' || !Number.isSafeInteger(advisorTimeoutMs)
      || advisorTimeoutMs < 100 || advisorTimeoutMs > 60_000)) {
    throw new TypeError('Context-compression presetOptions.advisorTimeoutMs must be an integer between 100 and 60000')
  }
  const advisorRefreshTurns = value.advisorRefreshTurns
  if (advisorRefreshTurns !== undefined
    && (typeof advisorRefreshTurns !== 'number' || !Number.isSafeInteger(advisorRefreshTurns)
      || advisorRefreshTurns < 1)) {
    throw new TypeError('Context-compression presetOptions.advisorRefreshTurns must be an integer of at least 1')
  }
  const advisorScoreThreshold = value.advisorScoreThreshold
  if (advisorScoreThreshold !== undefined
    && (typeof advisorScoreThreshold !== 'number' || !Number.isFinite(advisorScoreThreshold)
      || advisorScoreThreshold <= 0 || advisorScoreThreshold >= 1)) {
    throw new TypeError('Context-compression presetOptions.advisorScoreThreshold must be a number strictly between 0 and 1')
  }
  const advisorSampleLimit = value.advisorSampleLimit
  if (advisorSampleLimit !== undefined
    && (typeof advisorSampleLimit !== 'number' || !Number.isSafeInteger(advisorSampleLimit)
      || advisorSampleLimit < 1 || advisorSampleLimit > 64)) {
    throw new TypeError('Context-compression presetOptions.advisorSampleLimit must be an integer between 1 and 64')
  }
  const advisorMinTokens = value.advisorMinTokens
  if (advisorMinTokens !== undefined
    && (typeof advisorMinTokens !== 'number' || !Number.isSafeInteger(advisorMinTokens) || advisorMinTokens < 1)) {
    throw new TypeError('Context-compression presetOptions.advisorMinTokens must be a positive integer')
  }
  const estimatorTimeoutMs = value.estimatorTimeoutMs
  if (estimatorTimeoutMs !== undefined
    && (typeof estimatorTimeoutMs !== 'number' || !Number.isSafeInteger(estimatorTimeoutMs)
      || estimatorTimeoutMs < 100 || estimatorTimeoutMs > 60_000)) {
    throw new TypeError('Context-compression presetOptions.estimatorTimeoutMs must be an integer between 100 and 60000')
  }
  for (const key of ['estimatorProvider', 'estimatorModel', 'estimatorBaseUrl', 'estimatorApiKey'] as const) {
    const entry = value[key]
    if (entry !== undefined && typeof entry !== 'string') {
      throw new TypeError(`Context-compression presetOptions.${key} must be a string`)
    }
  }
  const result: {
    -readonly [K in keyof PresetOptionsSettings]: PresetOptionsSettings[K]
  } = {}
  if (value.dedupeToolResults !== undefined) result.dedupeToolResults = value.dedupeToolResults as boolean
  if (value.summaryLocator !== undefined) result.summaryLocator = value.summaryLocator as boolean
  if (value.prefixStabilizer !== undefined) result.prefixStabilizer = value.prefixStabilizer as boolean
  if (value.readState !== undefined) result.readState = value.readState as boolean
  if (estimatorMode !== undefined) result.estimatorMode = estimatorMode as '' | 'host' | 'direct'
  if (value.estimatorProvider !== undefined) result.estimatorProvider = value.estimatorProvider as string
  if (value.estimatorModel !== undefined) result.estimatorModel = value.estimatorModel as string
  if (value.estimatorBaseUrl !== undefined) result.estimatorBaseUrl = value.estimatorBaseUrl as string
  if (value.estimatorApiKey !== undefined) result.estimatorApiKey = value.estimatorApiKey as string
  if (estimatorTimeoutMs !== undefined) result.estimatorTimeoutMs = estimatorTimeoutMs as number
  if (advisorMode !== undefined) result.advisorMode = advisorMode as '' | 'host' | 'direct'
  if (advisorTimeoutMs !== undefined) result.advisorTimeoutMs = advisorTimeoutMs as number
  if (advisorRefreshTurns !== undefined) result.advisorRefreshTurns = advisorRefreshTurns as number
  if (advisorScoreThreshold !== undefined) result.advisorScoreThreshold = advisorScoreThreshold as number
  if (advisorSampleLimit !== undefined) result.advisorSampleLimit = advisorSampleLimit as number
  if (advisorMinTokens !== undefined) result.advisorMinTokens = advisorMinTokens as number
  return result
}

/** Settings schema used by the user-facing profile selector. */
const contextCompressionSettingsInputSchema = z.object({
  profile: z.union([...COMPRESSION_PROFILES]).default('balanced'),
  custom: CustomCompressionPolicySchema.default(DEFAULT_CUSTOM_COMPRESSION_POLICY),
  ptcCustom: CustomCompressionPolicySchema.default(DEFAULT_PTC_COMPRESSION_POLICY),
})

/**
 * Reject a section that is PRESENT but not a usable value. Schemastery
 * `.default(...)` silently substitutes null and undefined, which would turn a
 * hand-corrupted store into the (lossy) default policy; only genuinely absent
 * keys may inherit defaults, and that distinction must be made before any
 * default can fire.
 */
function assertPresentSection(
  candidate: Record<string, unknown>,
  key: 'profile' | 'custom' | 'ptcCustom',
  valid: (value: unknown) => boolean,
): void {
  if (!Object.hasOwn(candidate, key)) return
  if (!valid(candidate[key])) {
    throw new TypeError(`Context-compression settings: "${key}" is present but invalid (${String(candidate[key])})`)
  }
}

const isSupportedProfile = (value: unknown): boolean =>
  typeof value === 'string' && (COMPRESSION_PROFILES as readonly string[]).includes(value)

const isUsableCustomDocument = (value: unknown): boolean =>
  isPlainRecord(value)

export const DEFAULT_CONTEXT_COMPRESSION_SETTINGS: ContextCompressionSettings = {
  profile: 'balanced',
  custom: structuredClone(DEFAULT_CUSTOM_COMPRESSION_POLICY),
  ptcCustom: structuredClone(DEFAULT_PTC_COMPRESSION_POLICY),
  autoCompact: { thresholdPercent: AUTO_COMPACT_THRESHOLD_LIMITS.default },
  codeSkeleton: { enabled: true }, // F4: default ON since v0.13.2
  monitorPanel: { enabled: false },
  sediment: { ...DEFAULT_SEDIMENT_SETTINGS },
}

/**
 * Parse one settings document with the persisted-section semantics: `undefined`
 * inherits the defaults (an absent section), while `null` is an explicitly
 * invalid document and must never silently become the default policy.
 */
export function parseContextCompressionSettings(value: unknown): ContextCompressionSettings {
  if (!isPlainRecord(value)) {
    throw new TypeError('Context-compression settings must be a plain object')
  }
  const keys = Object.keys(value)
  // 0.1.7+ stores this field as the raw entry-config user layer: the field
  // schema is `z.any()`, so the host does not merge defaults into a partial
  // document (a real 0.3.0-rc.4 machine carried only `{ profile: … }`). Absent
  // sections therefore inherit the shipped defaults exactly like an absent
  // schema field — `custom`/`ptcCustom` come from the input schema below and
  // the section parsers default their absent inputs. A present-but-invalid
  // section still throws: it must never silently become a (lossy) default.
  if (!keys.includes('profile')) {
    throw new TypeError('Context-compression settings document is missing its complete shape')
  }
  return ContextCompressionSettingsSchema(value as never)
}

/** Settings schema used by the user-facing profile selector. */
export const ContextCompressionSettingsSchema: z<ContextCompressionSettings> = z.transform(
  z.any().required(),
  (value: unknown): ContextCompressionSettings => {
    if (!isPlainRecord(value)) {
      throw new TypeError('Context-compression settings must be a plain object')
    }
    // Validate prototypes before cloning, then parse a detached mutable copy:
    // SettingsProvider returns frozen records, while structuredClone would
    // otherwise erase exotic prototypes before this boundary can reject them.
    assertPlainDataTree(value)
    const candidate = structuredClone(value)
    // Settings stored before the autoCompact or codeSkeleton sections existed
    // remain valid and inherit their defaults; the sections themselves stay
    // strictly shaped.
    // 'intentSummary' is TOLERATED and ignored (v0.20.0 retired the gate): a
    // document written by an older build must keep parsing, its switch is
    // migrated to sediment `llm-first` below (D4), and nothing reads the key.
    const unknown = Object.keys(candidate).find(key =>
      key !== 'profile' && key !== 'custom' && key !== 'ptcCustom' && key !== 'autoCompact' && key !== 'codeSkeleton' && key !== 'intentSummary' && key !== 'monitorPanel' && key !== 'sediment' && key !== 'presetOptions')
    if (unknown !== undefined) {
      throw new TypeError(`Context-compression settings: unknown key "${unknown}"`)
    }
    // Present-but-invalid sections must never fall through to the Schemastery
    // defaults below: `profile: null` silently becoming the lossy `balanced`
    // default is exactly the corruption the lossless-off fallback exists for.
    // Only genuinely absent sections (internal partial fallbacks) may inherit.
    assertPresentSection(candidate, 'profile', isSupportedProfile)
    assertPresentSection(candidate, 'custom', isUsableCustomDocument)
    assertPresentSection(candidate, 'ptcCustom', isUsableCustomDocument)
    const autoCompact = parseAutoCompactSettings(candidate.autoCompact)
    const codeSkeleton = parseCodeSkeletonSettings(candidate.codeSkeleton)
    const monitorPanel = parseMonitorPanelSettings(candidate.monitorPanel)
    // D4: derive sediment from the WHOLE raw document (C5) — never written back.
    const sediment = migrateLegacyIntentSummary(candidate, parseSedimentSettings(candidate.sediment))
    const presetOptions = parsePresetOptionsSettings(candidate.presetOptions)
    return {
      ...contextCompressionSettingsInputSchema(candidate),
      autoCompact,
      codeSkeleton,
      monitorPanel,
      sediment,
      ...presetOptions === undefined ? {} : { presetOptions },
    }
  },
).default(DEFAULT_CONTEXT_COMPRESSION_SETTINGS) as z<ContextCompressionSettings>

/** Low-friction defaults; token budgets live in resolved profile policy. */
export const DEFAULTS: ResolvedConfig = deepFreeze({
  profile: 'balanced',
  headChars: 4096,
  tailChars: 1024,
})

const CONFIG_KEYS: ReadonlySet<string> = new Set([
  'profile',
  'headChars',
  'tailChars',
  'nativeTriggerTokens',
  'nativeTargetTokens',
  'freshTriggerTokens',
  'freshTargetTokens',
  'aggregateTriggerTokens',
  'aggregateTargetTokens',
  'historyTriggerTokens',
  'historyKeepRecentToolCalls',
  'historyKeepRecentTokens',
  'historyMinReclaimTokens',
  'readInputCapChars',
  'autoCompactThresholdPercent',
  'presetOptions',
])

const LEGACY_GATE_REPLACEMENTS: Readonly<Record<string, string>> = Object.freeze({
  thresholdChars: 'nativeTriggerTokens',
  freshThresholdChars: 'freshTriggerTokens',
  freshTargetChars: 'freshTargetTokens',
  freshBatchTriggerChars: 'aggregateTriggerTokens',
  freshBatchTargetChars: 'aggregateTargetTokens',
  historyTriggerChars: 'historyTriggerTokens',
  historyKeepRecentChars: 'historyKeepRecentTokens',
  historyMinReclaimChars: 'historyMinReclaimTokens',
  historyKeepRecentTurns: 'historyKeepRecentToolCalls',
})

/**
 * Count Unicode code points without splitting surrogate pairs.
 * @param text - text whose code points are counted.
 * @returns the number of Unicode code points.
 */
export function codePointLength(text: string): number {
  let length = 0
  for (const _point of text) length++
  return length
}

/**
 * Conservative upper bound on characters per token. Same convention the
 * readInputCapChars invariant already uses (see resolvePolicy): English
 * code runs approximately four characters per token at the upper bound.
 */
export const CHARS_PER_TOKEN = 4.0

/** Express one token-named policy gate on the character basis. */
export function charsForTokens(tokens: number): number {
  return tokens * CHARS_PER_TOKEN
}

/** Derive the telemetry-only token figure from a character measurement. */
export function charsToTokens(chars: number): number {
  if (!Number.isFinite(chars) || chars <= 0) return 0
  return Math.max(1, Math.round(chars / CHARS_PER_TOKEN))
}

/**
 * Test whether a settings value names a supported compression profile.
 * @param value - untrusted settings value.
 * @returns whether the value is a supported compression profile.
 */
export function isCompressionProfile(value: unknown): value is CompressionProfile {
  return typeof value === 'string' && (COMPRESSION_PROFILES as readonly string[]).includes(value)
}

/**
 * Resolve and validate plugin configuration.
 * @param config - optional composition overrides.
 * @returns a detached, deeply immutable configuration snapshot.
 */
export function resolveConfig(config: ToolResultPruneConfig = {}): ResolvedConfig {
  for (const key of Object.keys(config)) {
    const replacement = LEGACY_GATE_REPLACEMENTS[key]
    if (replacement !== undefined) {
      throw new Error(
        `ToolResultPruneConfig: legacy gate "${key}" is no longer accepted; `
        + `choose "${replacement}" manually in tokens (no character conversion is applied)`,
      )
    }
    if (!CONFIG_KEYS.has(key)) {
      throw new Error(`ToolResultPruneConfig: unknown key "${key}"`)
    }
  }
  const resolved: ResolvedConfig = {
    profile: config.profile ?? DEFAULTS.profile,
    headChars: config.headChars ?? DEFAULTS.headChars,
    tailChars: config.tailChars ?? DEFAULTS.tailChars,
    ...config.nativeTriggerTokens === undefined ? {} : { nativeTriggerTokens: config.nativeTriggerTokens },
    ...config.nativeTargetTokens === undefined ? {} : { nativeTargetTokens: config.nativeTargetTokens },
    ...config.freshTriggerTokens === undefined ? {} : { freshTriggerTokens: config.freshTriggerTokens },
    ...config.freshTargetTokens === undefined ? {} : { freshTargetTokens: config.freshTargetTokens },
    ...config.aggregateTriggerTokens === undefined ? {} : { aggregateTriggerTokens: config.aggregateTriggerTokens },
    ...config.aggregateTargetTokens === undefined ? {} : { aggregateTargetTokens: config.aggregateTargetTokens },
    ...config.historyTriggerTokens === undefined ? {} : { historyTriggerTokens: config.historyTriggerTokens },
    ...config.historyKeepRecentToolCalls === undefined ? {} : { historyKeepRecentToolCalls: config.historyKeepRecentToolCalls },
    ...config.historyKeepRecentTokens === undefined ? {} : { historyKeepRecentTokens: config.historyKeepRecentTokens },
    ...config.historyMinReclaimTokens === undefined ? {} : { historyMinReclaimTokens: config.historyMinReclaimTokens },
    ...config.readInputCapChars === undefined ? {} : { readInputCapChars: config.readInputCapChars },
    ...config.autoCompactThresholdPercent === undefined ? {} : { autoCompactThresholdPercent: config.autoCompactThresholdPercent },
    ...config.presetOptions === undefined ? {} : { presetOptions: config.presetOptions },
  }
  if (!isCompressionProfile(resolved.profile)) {
    throw new Error(`ToolResultPruneConfig: unsupported profile "${String(resolved.profile)}"`)
  }
  assertNonNegativeInteger('headChars', resolved.headChars)
  assertNonNegativeInteger('tailChars', resolved.tailChars)
  for (const key of [
    'nativeTriggerTokens', 'nativeTargetTokens', 'freshTriggerTokens', 'freshTargetTokens',
    'aggregateTriggerTokens', 'aggregateTargetTokens', 'historyTriggerTokens',
    'historyMinReclaimTokens', 'readInputCapChars',
  ] as const) {
    const value = resolved[key]
    if (value !== undefined) assertPositiveInteger(key, value)
  }
  if (resolved.historyKeepRecentToolCalls !== undefined) {
    assertNonNegativeInteger('historyKeepRecentToolCalls', resolved.historyKeepRecentToolCalls)
  }
  if (resolved.historyKeepRecentTokens !== undefined) {
    assertNonNegativeInteger('historyKeepRecentTokens', resolved.historyKeepRecentTokens)
  }
  if (resolved.autoCompactThresholdPercent !== undefined
    && !isValidAutoCompactThresholdPercent(resolved.autoCompactThresholdPercent)) {
    throw new Error(`ToolResultPruneConfig: autoCompactThresholdPercent (${String(resolved.autoCompactThresholdPercent)}) must be an integer between ${String(AUTO_COMPACT_THRESHOLD_LIMITS.min)} and ${String(AUTO_COMPACT_THRESHOLD_LIMITS.max)}`)
  }
  assertTargetBelowTrigger('native', resolved.nativeTargetTokens, resolved.nativeTriggerTokens)
  assertTargetBelowTrigger('fresh', resolved.freshTargetTokens, resolved.freshTriggerTokens)
  assertTargetBelowTrigger('aggregate', resolved.aggregateTargetTokens, resolved.aggregateTriggerTokens)
  return deepFreeze(structuredClone(resolved))
}

/** Per-profile History linkage ratios applied to the Auto Compact watermark. */
const AUTO_COMPACT_HISTORY_RATIOS: Readonly<Record<string, Readonly<{
  trigger: number
  minReclaim: number
  keepRecentTokens: number
}>>> = Object.freeze({
  balanced: Object.freeze({ trigger: 0.625, minReclaim: 0.12, keepRecentTokens: 0.08 }),
  savings: Object.freeze({ trigger: 0.50, minReclaim: 0.16, keepRecentTokens: 0.08 }),
  'cache-strict': Object.freeze({ trigger: 0.75, minReclaim: 0.16, keepRecentTokens: 0.08 }),
  adaptive: Object.freeze({ trigger: 0.625, minReclaim: 0.12, keepRecentTokens: 0.08 }),
  'tokenpilot-inspired': Object.freeze({ trigger: 0.625, minReclaim: 0.12, keepRecentTokens: 0.08 }),
})

/** Micro-compact last-chance ratio: `D = floor(A × 0.875)`. */
const MICRO_DEADLINE_RATIO = 0.875

/**
 * TokenPilot-inspired sub-capability defaults. Every capability is on except
 * the estimator, which requires an explicit endpoint channel (host or direct)
 * before any consumer may leave its rule-only fallback.
 */
const PRESET_OPTION_DEFAULTS: PresetOptions = deepFreeze({
  noNetSavingsGuard: true,
  skipReductionRecovery: true,
  dedupeToolResults: true,
  summaryLocator: true,
  prefixStabilizer: true,
  readState: true,
  estimator: { mode: '' },
  // Advisory advisor ships off: statistics and suggestions only, never a gate.
  advisor: {
    mode: '',
    timeoutMs: 8_000,
    refreshTurns: 8,
    scoreThreshold: 0.35,
    sampleLimit: 16,
    minTokens: 250,
  },
})

/**
 * Merge persisted presetOptions overrides over the tokenpilot-inspired
 * defaults. Persisted booleans are three-state (undefined = inherit); the
 * estimator channel overrides the default empty mode wholesale.
 */
function mergePresetOptions(overrides: PresetOptionsSettings | undefined): PresetOptions {
  if (overrides === undefined) return PRESET_OPTION_DEFAULTS
  return deepFreeze({
    noNetSavingsGuard: true,
    skipReductionRecovery: true,
    dedupeToolResults: overrides.dedupeToolResults ?? PRESET_OPTION_DEFAULTS.dedupeToolResults,
    summaryLocator: overrides.summaryLocator ?? PRESET_OPTION_DEFAULTS.summaryLocator,
    prefixStabilizer: overrides.prefixStabilizer ?? PRESET_OPTION_DEFAULTS.prefixStabilizer,
    readState: overrides.readState ?? PRESET_OPTION_DEFAULTS.readState,
    estimator: { mode: overrides.estimatorMode ?? PRESET_OPTION_DEFAULTS.estimator.mode },
    advisor: {
      mode: overrides.advisorMode ?? PRESET_OPTION_DEFAULTS.advisor.mode,
      timeoutMs: overrides.advisorTimeoutMs ?? PRESET_OPTION_DEFAULTS.advisor.timeoutMs,
      refreshTurns: overrides.advisorRefreshTurns ?? PRESET_OPTION_DEFAULTS.advisor.refreshTurns,
      scoreThreshold: overrides.advisorScoreThreshold ?? PRESET_OPTION_DEFAULTS.advisor.scoreThreshold,
      sampleLimit: overrides.advisorSampleLimit ?? PRESET_OPTION_DEFAULTS.advisor.sampleLimit,
      minTokens: overrides.advisorMinTokens ?? PRESET_OPTION_DEFAULTS.advisor.minTokens,
    },
  })
}

/**
 * Resolve the Auto-Compact-linked History watermarks for one standard profile.
 *
 * `A = floor(C × a)` is the Auto Compact token watermark for the routed
 * context window `C` and the user threshold `a = p / 100`; the History
 * trigger, minimum reclaim, and recent-token tail scale with `A`, and the
 * micro-compact last-chance deadline is `D = floor(A × 0.875)`. At the shipped
 * defaults (`C = 1,000,000`, `p = 80`) the ratios reproduce the previous fixed
 * preset numbers exactly. Custom stays manual and Off/Native run no History,
 * so none of them link.
 */
function resolveAutoCompactLinkage(
  profile: CompressionProfile,
  options: CustomPolicyResolutionOptions,
): { autoCompactTokens: number, microDeadlineTokens: number, historyTriggerTokens: number,
  historyMinReclaimTokens: number, historyKeepRecentTokens: number } | undefined {
  const ratios = profile === 'custom' ? undefined : AUTO_COMPACT_HISTORY_RATIOS[profile]
  const contextWindow = options.contextWindowTokens
  const threshold = options.autoCompactThresholdPercent
  if (ratios === undefined) return undefined
  if (!isValidAutoCompactThresholdPercent(threshold)) return undefined
  if (!Number.isSafeInteger(contextWindow) || contextWindow === undefined || contextWindow <= 0) return undefined
  // Mirror compaction-basic's evaluation order exactly: it multiplies by the
  // generated ratio float (p / 100), and integer-first division differs by
  // one token on some window/percent pairs (200k x 57).
  const autoCompactTokens = Math.floor(contextWindow * (threshold / 100))
  if (!Number.isSafeInteger(autoCompactTokens) || autoCompactTokens <= 0) return undefined
  const linked = {
    autoCompactTokens,
    microDeadlineTokens: Math.floor(autoCompactTokens * MICRO_DEADLINE_RATIO),
    historyTriggerTokens: Math.floor(ratios.trigger * autoCompactTokens),
    historyMinReclaimTokens: Math.floor(ratios.minReclaim * autoCompactTokens),
    historyKeepRecentTokens: Math.floor(ratios.keepRecentTokens * autoCompactTokens),
  }
  for (const value of Object.values(linked)) {
    if (!Number.isSafeInteger(value) || value <= 0) return undefined
  }
  return linked
}

/**
 * Resolve one public profile into a complete mixed-strategy policy.
 * @param config - validated composition configuration.
 * @param profile - profile frozen for the target Session.
 * @param custom - versioned Custom document used only by the `custom` profile.
 * @param options - routed capacity and the frozen Auto Compact threshold used
 * to resolve context-percent Custom values and standard-profile linkage.
 * @returns the effective deterministic compression policy.
 */
export function resolvePolicy(
  config: ResolvedConfig,
  profile: CompressionProfile,
  custom: CustomCompressionPolicy = DEFAULT_CUSTOM_COMPRESSION_POLICY,
  options: CustomPolicyResolutionOptions = {},
  ptcCustom: CustomCompressionPolicy = DEFAULT_PTC_COMPRESSION_POLICY,
): CompressionPolicy {
  if (profile === 'custom') return resolveCustomPolicy(custom, options)
  if (profile === 'ptc') {
    const resolved = resolveCustomPolicy(ptcCustom, options)
    const policy: CompressionPolicy = {
      ...resolved,
      profile: 'ptc',
      freshTriggerTokens: config.freshTriggerTokens ?? resolved.freshTriggerTokens,
      freshTargetTokens: config.freshTargetTokens ?? resolved.freshTargetTokens,
      aggregateTriggerTokens: config.aggregateTriggerTokens ?? resolved.aggregateTriggerTokens,
      aggregateTargetTokens: config.aggregateTargetTokens ?? resolved.aggregateTargetTokens,
      historyTriggerTokens: config.historyTriggerTokens ?? resolved.historyTriggerTokens,
      historyKeepRecentToolCalls: config.historyKeepRecentToolCalls ?? resolved.historyKeepRecentToolCalls,
      historyKeepRecentTokens: config.historyKeepRecentTokens ?? resolved.historyKeepRecentTokens,
      historyMinReclaimTokens: config.historyMinReclaimTokens ?? resolved.historyMinReclaimTokens,
      ...config.readInputCapChars === undefined ? {} : { readInputCapChars: config.readInputCapChars },
    }
    if (policy.freshTargetTokens >= policy.freshTriggerTokens && policy.freshEnabled) {
      throw new Error('context compression policy: fresh target must be below trigger')
    }
    if (policy.aggregateTargetTokens >= policy.aggregateTriggerTokens && policy.aggregateEnabled) {
      throw new Error('context compression policy: aggregate target must be below trigger')
    }
    if (policy.readInputCapChars !== undefined && policy.readInputCapChars <= policy.freshTriggerTokens * 4.0) {
      throw new Error('context compression policy: read input cap would silence the fresh path')
    }
    return deepFreeze(policy)
  }
  if (profile === 'tokenpilot-inspired') {
    const resolved = resolveCustomPolicy(custom, options)
    const policy: CompressionPolicy = {
      ...resolved,
      profile: 'tokenpilot-inspired',
      freshTriggerTokens: config.freshTriggerTokens ?? resolved.freshTriggerTokens,
      freshTargetTokens: config.freshTargetTokens ?? resolved.freshTargetTokens,
      aggregateTriggerTokens: config.aggregateTriggerTokens ?? resolved.aggregateTriggerTokens,
      aggregateTargetTokens: config.aggregateTargetTokens ?? resolved.aggregateTargetTokens,
      historyTriggerTokens: config.historyTriggerTokens ?? resolved.historyTriggerTokens,
      historyKeepRecentToolCalls: config.historyKeepRecentToolCalls ?? resolved.historyKeepRecentToolCalls,
      historyKeepRecentTokens: config.historyKeepRecentTokens ?? resolved.historyKeepRecentTokens,
      historyMinReclaimTokens: config.historyMinReclaimTokens ?? resolved.historyMinReclaimTokens,
      ...config.readInputCapChars === undefined ? {} : { readInputCapChars: config.readInputCapChars },
      presetOptions: mergePresetOptions(config.presetOptions),
    }
    if (policy.freshTargetTokens >= policy.freshTriggerTokens && policy.freshEnabled) {
      throw new Error('context compression policy: fresh target must be below trigger')
    }
    if (policy.aggregateTargetTokens >= policy.aggregateTriggerTokens && policy.aggregateEnabled) {
      throw new Error('context compression policy: aggregate target must be below trigger')
    }
    return deepFreeze(policy)
  }
  const presets: Record<Exclude<CompressionProfile, 'custom' | 'tokenpilot-inspired' | 'ptc'>, Omit<CompressionPolicy, 'profile'>> = {
    off: {
      nativeToolResultEnabled: false, freshEnabled: false, aggregateEnabled: false, historyMode: 'disabled',
      nativeTriggerTokens: Number.MAX_SAFE_INTEGER, nativeTargetTokens: Number.MAX_SAFE_INTEGER,
      freshTriggerTokens: Number.MAX_SAFE_INTEGER, freshTargetTokens: Number.MAX_SAFE_INTEGER,
      aggregateTriggerTokens: Number.MAX_SAFE_INTEGER, aggregateTargetTokens: Number.MAX_SAFE_INTEGER,
      historyTriggerTokens: Number.MAX_SAFE_INTEGER, historyKeepRecentToolCalls: 10,
      historyKeepRecentTokens: 64_000, historyMinReclaimTokens: Number.MAX_SAFE_INTEGER,
    },
    native: {
      nativeToolResultEnabled: true, freshEnabled: false, aggregateEnabled: false, historyMode: 'disabled',
      nativeTriggerTokens: 4_096, nativeTargetTokens: 2_048,
      freshTriggerTokens: Number.MAX_SAFE_INTEGER, freshTargetTokens: Number.MAX_SAFE_INTEGER,
      aggregateTriggerTokens: Number.MAX_SAFE_INTEGER, aggregateTargetTokens: Number.MAX_SAFE_INTEGER,
      historyTriggerTokens: Number.MAX_SAFE_INTEGER, historyKeepRecentToolCalls: 10,
      historyKeepRecentTokens: 64_000, historyMinReclaimTokens: Number.MAX_SAFE_INTEGER,
    },
    balanced: {
      nativeToolResultEnabled: false, freshEnabled: true, aggregateEnabled: true, historyMode: 'routine',
      nativeTriggerTokens: Number.MAX_SAFE_INTEGER, nativeTargetTokens: Number.MAX_SAFE_INTEGER,
      freshTriggerTokens: 8_192, freshTargetTokens: 3_072,
      aggregateTriggerTokens: 32_768, aggregateTargetTokens: 12_288,
      historyTriggerTokens: 500_000, historyKeepRecentToolCalls: 10,
      historyKeepRecentTokens: 64_000, historyMinReclaimTokens: 96_000,
    },
    'cache-strict': {
      nativeToolResultEnabled: false, freshEnabled: true, aggregateEnabled: true, historyMode: 'capacity-pressure',
      nativeTriggerTokens: Number.MAX_SAFE_INTEGER, nativeTargetTokens: Number.MAX_SAFE_INTEGER,
      freshTriggerTokens: 8_192, freshTargetTokens: 3_072,
      aggregateTriggerTokens: 32_768, aggregateTargetTokens: 12_288,
      historyTriggerTokens: 600_000, historyKeepRecentToolCalls: 10,
      historyKeepRecentTokens: 64_000, historyMinReclaimTokens: 128_000,
    },
    savings: {
      nativeToolResultEnabled: false, freshEnabled: true, aggregateEnabled: true, historyMode: 'routine',
      nativeTriggerTokens: Number.MAX_SAFE_INTEGER, nativeTargetTokens: Number.MAX_SAFE_INTEGER,
      freshTriggerTokens: 4_096, freshTargetTokens: 1_536,
      aggregateTriggerTokens: 16_384, aggregateTargetTokens: 4_096,
      historyTriggerTokens: 400_000, historyKeepRecentToolCalls: 10,
      historyKeepRecentTokens: 64_000, historyMinReclaimTokens: 128_000,
    },
    adaptive: {
      nativeToolResultEnabled: false, freshEnabled: true, aggregateEnabled: true, historyMode: 'adaptive',
      nativeTriggerTokens: Number.MAX_SAFE_INTEGER, nativeTargetTokens: Number.MAX_SAFE_INTEGER,
      freshTriggerTokens: 8_192, freshTargetTokens: 3_072,
      aggregateTriggerTokens: 32_768, aggregateTargetTokens: 12_288,
      historyTriggerTokens: 500_000, historyKeepRecentToolCalls: 10,
      historyKeepRecentTokens: 64_000, historyMinReclaimTokens: 96_000,
    },
  }
  const preset = presets[profile]
  const linkage = resolveAutoCompactLinkage(profile, options)
  const policy: CompressionPolicy = {
    profile,
    ...preset,
    nativeTriggerTokens: config.nativeTriggerTokens ?? preset.nativeTriggerTokens,
    nativeTargetTokens: config.nativeTargetTokens ?? preset.nativeTargetTokens,
    freshTriggerTokens: config.freshTriggerTokens ?? preset.freshTriggerTokens,
    freshTargetTokens: config.freshTargetTokens ?? preset.freshTargetTokens,
    aggregateTriggerTokens: config.aggregateTriggerTokens ?? preset.aggregateTriggerTokens,
    aggregateTargetTokens: config.aggregateTargetTokens ?? preset.aggregateTargetTokens,
    historyTriggerTokens: config.historyTriggerTokens
      ?? linkage?.historyTriggerTokens ?? preset.historyTriggerTokens,
    historyKeepRecentToolCalls: config.historyKeepRecentToolCalls ?? preset.historyKeepRecentToolCalls,
    historyKeepRecentTokens: config.historyKeepRecentTokens
      ?? linkage?.historyKeepRecentTokens ?? preset.historyKeepRecentTokens,
    historyMinReclaimTokens: config.historyMinReclaimTokens
      ?? linkage?.historyMinReclaimTokens ?? preset.historyMinReclaimTokens,
    ...config.readInputCapChars === undefined ? {} : { readInputCapChars: config.readInputCapChars },
    ...linkage === undefined ? {} : {
      autoCompactTokens: linkage.autoCompactTokens,
      microDeadlineTokens: linkage.microDeadlineTokens,
    },
  }
  if (policy.nativeTargetTokens >= policy.nativeTriggerTokens && profile === 'native') {
    throw new Error('context compression policy: native target must be below trigger')
  }
  if (policy.freshTargetTokens >= policy.freshTriggerTokens && policy.freshEnabled) {
    throw new Error('context compression policy: fresh target must be below trigger')
  }
  if (policy.aggregateTargetTokens >= policy.aggregateTriggerTokens && policy.freshEnabled) {
    throw new Error('context compression policy: aggregate target must be below trigger')
  }
  // G2 invariant: the fresh trigger is in TOKENS while a read input cap is in
  // CHARACTERS. English code runs ≈4.0 chars/token at the conservative upper
  // bound, so a cap at or below `freshTriggerTokens × 4.0` would truncate every
  // read result below the trigger and silently silence the fresh path.
  if (policy.readInputCapChars !== undefined
    && policy.readInputCapChars <= policy.freshTriggerTokens * 4.0) {
    throw new Error('context compression policy: read input cap would silence the fresh path')
  }
  return deepFreeze(policy)
}

function assertTargetBelowTrigger(
  label: string,
  target: number | undefined,
  trigger: number | undefined,
): void {
  if ((target === undefined) !== (trigger === undefined)) {
    throw new Error(`ToolResultPruneConfig: ${label} target and trigger tokens must be provided together`)
  }
  if (target !== undefined && trigger !== undefined && target >= trigger) {
    throw new Error(`ToolResultPruneConfig: ${label} target tokens must be below trigger tokens`)
  }
}

function assertPositiveInteger(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`ToolResultPruneConfig: ${name} (${String(value)}) must be a positive safe integer`)
  }
}

function assertNonNegativeInteger(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`ToolResultPruneConfig: ${name} (${String(value)}) must be a non-negative safe integer`)
  }
}
