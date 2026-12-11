/** Public context-compression choices shared by the Host schema and browser selector. */
export const COMPRESSION_PROFILES = [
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
] as const

/** One supported context-compression profile. */
export type CompressionProfile = typeof COMPRESSION_PROFILES[number]

/** Single canonical unit stored by a version-1 browser Custom document. */
export type CustomCompressionUnit = 'tokens' | 'context-percent'

/** Whether Custom History may routinely rewrite an already-sent prefix. */
export type CustomPrefixPolicy = 'preserve' | 'pressure-break'

/** Browser representation of one independently enabled Fresh or Aggregate budget. */
export interface CustomCompressionBudget {
  enabled: boolean
  trigger: number
  target: number
}

/** Legacy browser representation of the Custom History working set. */
export interface LegacyCustomHistoryPolicy {
  enabled: boolean
  trigger: number
  keepRecentTurns: number
  keepRecent: number
  minReclaim: number
}

/** Browser representation of Custom History tool-call and token-tail protection. */
export interface CustomHistoryPolicy {
  enabled: boolean
  trigger: number
  keepRecentToolCalls: number
  keepRecentTokens: number
  minReclaim: number
}

/** Browser representation of the Custom-only Experimental TailTrim gate. */
export interface CustomTailTrimPolicy {
  enabled: boolean
  trigger: number
}

interface CustomCompressionPolicyCommon<HistoryPolicy> {
  unit: CustomCompressionUnit
  fresh: CustomCompressionBudget
  aggregate: CustomCompressionBudget
  history: HistoryPolicy
  prefixPolicy: CustomPrefixPolicy
}

/** Legacy public Custom document; accepted and normalized before editing. */
export interface CustomCompressionPolicyV1 extends CustomCompressionPolicyCommon<LegacyCustomHistoryPolicy> {
  version: 1
}

/** Legacy Custom document with a default-disabled TailTrim stage. */
export interface CustomCompressionPolicyV2 extends CustomCompressionPolicyCommon<LegacyCustomHistoryPolicy> {
  version: 2
  tailTrim: CustomTailTrimPolicy
}

/** Public Custom document with tool-call working-set protection. */
export interface CustomCompressionPolicyV3 extends CustomCompressionPolicyCommon<CustomHistoryPolicy> {
  version: 3
  tailTrim: CustomTailTrimPolicy
}

/** Exact public Custom document accepted by the Host and browser boundary. */
export type CustomCompressionPolicy = CustomCompressionPolicyV1 | CustomCompressionPolicyV2 | CustomCompressionPolicyV3

/** Browser-safe mirror of the Host's Balanced-equivalent Custom default. */
export const DEFAULT_CUSTOM_COMPRESSION_POLICY: CustomCompressionPolicyV3 = {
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
}

/** Browser-safe mirror of the runtime PTC default policy (absolute, window-independent). */
export const DEFAULT_PTC_COMPRESSION_POLICY: CustomCompressionPolicyV3 = {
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
}

/** User-tunable Auto Compact coordination preferences. */
export interface AutoCompactSettings {
  thresholdPercent: number
}

/**
 * Orthogonal code-skeleton reducer gate, mirrored browser-safe from the
 * runtime: independent of every profile, default off.
 */
export interface CodeSkeletonSettings {
  enabled: boolean
}

/** Floating compression-monitor panel (FAB); visibility switch. */
export interface MonitorPanelSettings {
  enabled: boolean
}

/**
 * Orthogonal turn-tail sedimentation gate (plan cci-sedimentation-triage,
 * R1/R13): whole-turn atomic replacement primary, span as the oversized-turn
 * split and cache-strict fallback granularity. Default OFF; absent inherits
 * the off defaults exactly like `monitorPanel`. Session-frozen like every
 * selector setting: edits affect newly observed sessions only.
 */
/**
 * Turn-tail sediment narrative mode (R4): `mechanical` is pure mechanical
 * (zero LLM calls); `llm-first` always asks the LLM first and only falls back
 * to the mechanical tiers when the route is unconfigured, there is no residual
 * narrative, the call fails, or the per-session breaker is open.
 */
export type SedimentMode = 'mechanical' | 'llm-first'

export interface SedimentSettings {
  enabled: boolean
  /**
   * Narrative mode (D2 default): the document value when present, otherwise
   * `llm-first` if a fold route (`foldMode`) is configured and `mechanical`
   * when it is not — upgrading never silently downgrades an existing LLM user.
   */
  mode?: SedimentMode
  /** Replacement granularity; `span` also serves as the cache-strict fallback. */
  granularity: 'turn' | 'span'
  /** Closing-summary qualification floor (tokens); below it the three-tier narrative fallback engages (R13). */
  minClosingTokens: number
  /** Rewrite guard: a cut must save at least tail-rewrite × ratio (community 1:15 evidence, findings F2). */
  rewriteGuardRatio: number
  /** Upper bound for one whole-turn replacement span before it splits (oversized turns). */
  maxTurnSpanTokens: number
  /**
   * Append-only extra failure-signal patterns (R2 extension slot). Merging
   * NEVER replaces the built-in base set; invalid regex entries reject the
   * whole section (never silently dropped).
   */
  extraSignalPatterns?: string[]
  /** Turn-card mode: trailing tool rounds kept verbatim (0 = compress the whole turn). */
  tailRoundsKept?: number
  /** Trigger floor as a fraction of the context window. */
  floorFraction?: number
  /** Absolute floor cap in tokens (450k is the 1M-window figure). */
  floorCapTokens?: number
  /** Read the progress board's forward view; on by default (plan cci-forward-task-reference). */
  forwardEnabled?: boolean
  /** Fold historical progress-union protocol reminders as noise. */
  noiseProgressNotice?: boolean
  /** How many newest protocol reminders stay verbatim. */
  noiseKeepRecentNotices?: number
  /** Fold narrative channel (Phase 4); '' keeps narrative tier 2 inert. */
  foldMode?: '' | 'host' | 'direct'
  foldBaseUrl?: string
  foldBaseUrlKey?: string
  foldStrataProvider?: string
  foldStrataModel?: string
  foldLocal35Provider?: string
  foldLocal35Model?: string
  /** Per-turn digest master switch (mirror of the runtime section). */
  digestEnabled?: boolean
  digestProviderKind?: 'aux' | 'main'
  digestChunkMaxTokens?: number
  digestConcurrency?: number
  digestCoverageMin?: number
  digestBudgetMs?: number
  /** Verbatim human text inside the assembled summary (default on). */
  digestProtectedUser?: boolean
  /** Semantic denoise mirror (plan cci-segment-denoise). */
  denoiseEnabled?: boolean
  denoiseTailWaitMs?: number
  denoiseConcurrency?: number
  denoiseMaxSegmentsPerTurn?: number
  denoiseProviderKind?: 'aux' | 'main'
  denoiseChunkTokens?: number
  denoiseMaxChunks?: number
  denoiseReasoningTokens?: number
}

/** Concrete (non-optional) digest defaults for the browser mirror. */
const DIGEST_FALLBACKS = Object.freeze({
  digestEnabled: false,
  digestProviderKind: 'aux' as const,
  digestChunkMaxTokens: 3_500,
  digestConcurrency: 2,
  digestCoverageMin: 0.6,
  digestBudgetMs: 20_000,
  digestProtectedUser: true,
})

/** Concrete (non-optional) denoise defaults for the browser mirror. */
const DENOISE_FALLBACKS = Object.freeze({
  denoiseEnabled: false,
  denoiseTailWaitMs: 2_500,
  denoiseConcurrency: 2,
  denoiseMaxSegmentsPerTurn: 12,
  denoiseProviderKind: 'aux' as const,
  denoiseChunkTokens: 8_000,
  denoiseMaxChunks: 4,
  denoiseReasoningTokens: 2_000,
})

/** Off-defaults mirrored browser-safe from the runtime sediment section. */
export const DEFAULT_SEDIMENT_SETTINGS: SedimentSettings = {
  enabled: false,
  mode: 'mechanical',
  granularity: 'turn',
  minClosingTokens: 120,
  rewriteGuardRatio: 3,
  maxTurnSpanTokens: 32_000,
  tailRoundsKept: 0,
  floorFraction: 0,
  floorCapTokens: 0,
  noiseProgressNotice: true,
  noiseKeepRecentNotices: 1,
  forwardEnabled: true,
  digestEnabled: false,
  digestProviderKind: 'aux',
  digestChunkMaxTokens: 3_500,
  digestConcurrency: 2,
  digestCoverageMin: 0.6,
  digestBudgetMs: 20_000,
  digestProtectedUser: true,
  denoiseEnabled: false,
  denoiseTailWaitMs: 2_500,
  denoiseConcurrency: 2,
  denoiseMaxSegmentsPerTurn: 12,
  denoiseProviderKind: 'aux',
  denoiseChunkTokens: 8_000,
  denoiseMaxChunks: 4,
  denoiseReasoningTokens: 2_000,
}

/**
 * Browser-safe mirror of the runtime sediment section (absent inherits the off
 * defaults). Strict like the other gates: unknown keys, wrong types, or an
 * unparseable extra pattern invalidate the whole section — never coerced.
 */
export function decodeSedimentSettings(value: unknown): SedimentSettings | undefined {
  if (value === undefined) return { ...DEFAULT_SEDIMENT_SETTINGS }
  if (!isPlainRecord(value)) return undefined
  const allowed = new Set(['enabled', 'granularity', 'minClosingTokens', 'rewriteGuardRatio', 'maxTurnSpanTokens', 'extraSignalPatterns', 'tailRoundsKept', 'floorFraction', 'floorCapTokens', 'noiseProgressNotice', 'noiseKeepRecentNotices', 'forwardEnabled', 'mode', 'foldMode', 'foldBaseUrl', 'foldBaseUrlKey', 'foldStrataProvider', 'foldStrataModel', 'foldLocal35Provider', 'foldLocal35Model', 'digestEnabled', 'digestProviderKind', 'digestChunkMaxTokens', 'digestConcurrency', 'digestCoverageMin', 'digestBudgetMs', 'digestProtectedUser', 'denoiseEnabled', 'denoiseTailWaitMs', 'denoiseConcurrency', 'denoiseMaxSegmentsPerTurn', 'denoiseProviderKind', 'denoiseChunkTokens', 'denoiseMaxChunks', 'denoiseReasoningTokens'])
  if (Object.keys(value).some(key => !allowed.has(key))) return undefined
  if (value.enabled !== undefined && typeof value.enabled !== 'boolean') return undefined
  if (value.granularity !== undefined && value.granularity !== 'turn' && value.granularity !== 'span') return undefined
  if (value.mode !== undefined && value.mode !== 'mechanical' && value.mode !== 'llm-first') return undefined
  if (value.foldMode !== undefined && value.foldMode !== '' && value.foldMode !== 'host' && value.foldMode !== 'direct') return undefined
  for (const key of ['foldBaseUrl', 'foldBaseUrlKey', 'foldStrataProvider', 'foldStrataModel', 'foldLocal35Provider', 'foldLocal35Model'] as const) {
    if (value[key] !== undefined && typeof value[key] !== 'string') return undefined
  }
  const bounded: Array<[unknown, number, number]> = [
    [value.minClosingTokens, 40, 2_000],
    [value.rewriteGuardRatio, 1, 10],
    [value.maxTurnSpanTokens, 4_000, 64_000],
  ]
  for (const [entry, min, max] of bounded) {
    if (entry !== undefined
      && (typeof entry !== 'number' || !Number.isSafeInteger(entry) || entry < min || entry > max)) return undefined
  }
  if (value.extraSignalPatterns !== undefined) {
    if (!Array.isArray(value.extraSignalPatterns)
      || value.extraSignalPatterns.some(entry => typeof entry !== 'string' || !isSafeSignalPattern(entry))) return undefined
  }
  for (const key of ['tailRoundsKept', 'noiseKeepRecentNotices'] as const) {
    const entry = value[key]
    if (entry !== undefined
      && (typeof entry !== 'number' || !Number.isSafeInteger(entry) || entry < 0 || entry > 3)) return undefined
  }
  if (value.floorFraction !== undefined
    && (typeof value.floorFraction !== 'number' || !Number.isFinite(value.floorFraction)
      || value.floorFraction < 0 || value.floorFraction > 1)) return undefined
  if (value.floorCapTokens !== undefined
    && (typeof value.floorCapTokens !== 'number' || !Number.isSafeInteger(value.floorCapTokens)
      || value.floorCapTokens < 0)) return undefined
  if (value.noiseProgressNotice !== undefined && typeof value.noiseProgressNotice !== 'boolean') return undefined
  if (value.forwardEnabled !== undefined && typeof value.forwardEnabled !== 'boolean') return undefined
  if (value.digestEnabled !== undefined && typeof value.digestEnabled !== 'boolean') return undefined
  if (value.digestProviderKind !== undefined
    && value.digestProviderKind !== 'aux' && value.digestProviderKind !== 'main') return undefined
  for (const [entry, min, max] of [
    [value.digestChunkMaxTokens, 1_000, 8_000],
    [value.digestConcurrency, 1, 4],
    [value.digestBudgetMs, 2_000, 60_000],
  ] as Array<[unknown, number, number]>) {
    if (entry !== undefined
      && (typeof entry !== 'number' || !Number.isSafeInteger(entry) || entry < min || entry > max)) return undefined
  }
  if (value.digestCoverageMin !== undefined
    && (typeof value.digestCoverageMin !== 'number' || !Number.isFinite(value.digestCoverageMin)
      || value.digestCoverageMin < 0.3 || value.digestCoverageMin > 1)) return undefined
  if (value.denoiseEnabled !== undefined && typeof value.denoiseEnabled !== 'boolean') return undefined
  if (value.denoiseProviderKind !== undefined
    && value.denoiseProviderKind !== 'aux' && value.denoiseProviderKind !== 'main') return undefined
  for (const [entry, min, max] of [
    [value.denoiseTailWaitMs, 0, 5_000],
    [value.denoiseConcurrency, 1, 4],
    [value.denoiseMaxSegmentsPerTurn, 1, 16],
    [value.denoiseChunkTokens, 1_000, 16_000],
    [value.denoiseMaxChunks, 1, 8],
    [value.denoiseReasoningTokens, 0, 8_000],
  ] as Array<[unknown, number, number]>) {
    if (entry !== undefined
      && (typeof entry !== 'number' || !Number.isSafeInteger(entry) || entry < min || entry > max)) return undefined
  }
  return {
    enabled: (value.enabled as boolean | undefined) ?? DEFAULT_SEDIMENT_SETTINGS.enabled,
    granularity: (value.granularity as 'turn' | 'span' | undefined) ?? DEFAULT_SEDIMENT_SETTINGS.granularity,
    minClosingTokens: (value.minClosingTokens as number | undefined) ?? DEFAULT_SEDIMENT_SETTINGS.minClosingTokens,
    rewriteGuardRatio: (value.rewriteGuardRatio as number | undefined) ?? DEFAULT_SEDIMENT_SETTINGS.rewriteGuardRatio,
    maxTurnSpanTokens: (value.maxTurnSpanTokens as number | undefined) ?? DEFAULT_SEDIMENT_SETTINGS.maxTurnSpanTokens,
    tailRoundsKept: (value.tailRoundsKept as number | undefined) ?? 0,
    floorFraction: (value.floorFraction as number | undefined) ?? 0,
    floorCapTokens: (value.floorCapTokens as number | undefined) ?? 0,
    noiseProgressNotice: (value.noiseProgressNotice as boolean | undefined) ?? true,
    noiseKeepRecentNotices: (value.noiseKeepRecentNotices as number | undefined) ?? 1,
    forwardEnabled: (value.forwardEnabled as boolean | undefined) ?? true,
    ...value.extraSignalPatterns === undefined
      ? {}
      : { extraSignalPatterns: [...value.extraSignalPatterns as string[]] },
    // D2: an explicit document value wins; otherwise a configured fold route
    // implies llm-first, so an existing LLM user never silently degrades.
    mode: (value.mode as SedimentMode | undefined)
      ?? (((value.foldMode as string | undefined) ?? '') === '' ? 'mechanical' : 'llm-first'),
    ...(value.foldMode === undefined ? {} : { foldMode: value.foldMode as '' | 'host' | 'direct' }),
    ...(value.foldBaseUrl === undefined ? {} : { foldBaseUrl: value.foldBaseUrl as string }),
    ...(value.foldBaseUrlKey === undefined ? {} : { foldBaseUrlKey: value.foldBaseUrlKey as string }),
    ...(value.foldStrataProvider === undefined ? {} : { foldStrataProvider: value.foldStrataProvider as string }),
    ...(value.foldStrataModel === undefined ? {} : { foldStrataModel: value.foldStrataModel as string }),
    ...(value.foldLocal35Provider === undefined ? {} : { foldLocal35Provider: value.foldLocal35Provider as string }),
    ...(value.foldLocal35Model === undefined ? {} : { foldLocal35Model: value.foldLocal35Model as string }),
    // Digest knobs mirror the runtime section exactly: a partial document
    // inherits the per-field default, never `undefined`.
    digestEnabled: (value.digestEnabled as boolean | undefined) ?? DIGEST_FALLBACKS.digestEnabled,
    digestProviderKind: (value.digestProviderKind as 'aux' | 'main' | undefined) ?? DIGEST_FALLBACKS.digestProviderKind,
    digestChunkMaxTokens: (value.digestChunkMaxTokens as number | undefined) ?? DIGEST_FALLBACKS.digestChunkMaxTokens,
    digestConcurrency: (value.digestConcurrency as number | undefined) ?? DIGEST_FALLBACKS.digestConcurrency,
    digestCoverageMin: (value.digestCoverageMin as number | undefined) ?? DIGEST_FALLBACKS.digestCoverageMin,
    digestBudgetMs: (value.digestBudgetMs as number | undefined) ?? DIGEST_FALLBACKS.digestBudgetMs,
    digestProtectedUser: (value.digestProtectedUser as boolean | undefined) ?? DIGEST_FALLBACKS.digestProtectedUser,
    // Denoise knobs mirror the runtime section exactly (same defaults).
    denoiseEnabled: (value.denoiseEnabled as boolean | undefined) ?? DENOISE_FALLBACKS.denoiseEnabled,
    denoiseTailWaitMs: (value.denoiseTailWaitMs as number | undefined) ?? DENOISE_FALLBACKS.denoiseTailWaitMs,
    denoiseConcurrency: (value.denoiseConcurrency as number | undefined) ?? DENOISE_FALLBACKS.denoiseConcurrency,
    denoiseMaxSegmentsPerTurn: (value.denoiseMaxSegmentsPerTurn as number | undefined)
      ?? DENOISE_FALLBACKS.denoiseMaxSegmentsPerTurn,
    denoiseProviderKind: (value.denoiseProviderKind as 'aux' | 'main' | undefined)
      ?? DENOISE_FALLBACKS.denoiseProviderKind,
    denoiseChunkTokens: (value.denoiseChunkTokens as number | undefined) ?? DENOISE_FALLBACKS.denoiseChunkTokens,
    denoiseMaxChunks: (value.denoiseMaxChunks as number | undefined) ?? DENOISE_FALLBACKS.denoiseMaxChunks,
    denoiseReasoningTokens: (value.denoiseReasoningTokens as number | undefined)
      ?? DENOISE_FALLBACKS.denoiseReasoningTokens,
  }
}

/**
 * D4 legacy migration, shared by BOTH decoders (browser `client/decode.ts` and
 * the Host `runtime/config.ts` import this one pure function so the two sides
 * cannot drift):
 *
 * a settings document that still carries `intentSummary.enabled === true` — the
 * retired turn-tail intent-summary gate — is treated as `sediment.enabled =
 * true, mode = 'llm-first'`, unless the document already states `sediment.enabled`
 * or `sediment.mode` explicitly (an explicit value always wins: once the user
 * touched sediment, migration is over).
 *
 * Derivation only: nothing here writes the settings document, and the function
 * is idempotent — decoding the same document twice yields the same result, and
 * the first sediment write the user performs materialises the migration so it
 * naturally retires.
 *
 * Known gap (announced in the UI/CHANGELOG): intent-summary ran on the
 * ESTIMATOR route (`estimatorMode`), the sediment narrative runs on the FOLD
 * route (`foldMode`); migrating the switch does not copy endpoints, so a
 * migrated `llm-first` on a machine without `foldMode` honestly runs mechanical
 * (zero cost) and the settings page points at the routing group.
 */
export function migrateLegacyIntentSummary(
  doc: Record<string, unknown>,
  sediment: SedimentSettings,
): SedimentSettings {
  const raw = doc.sediment
  const explicitEnabled = isPlainRecord(raw) && typeof raw.enabled === 'boolean'
  const explicitMode = isPlainRecord(raw) && (raw.mode === 'mechanical' || raw.mode === 'llm-first')
  const legacy = isPlainRecord(doc.intentSummary) && doc.intentSummary.enabled === true
  if (!legacy) return sediment
  return {
    ...sediment,
    enabled: explicitEnabled ? sediment.enabled : true,
    mode: explicitMode ? (sediment.mode ?? 'llm-first') : 'llm-first',
  }
}

/** Accept only parseable, length-bounded patterns; caps keep one scan linear. */
function isSafeSignalPattern(entry: string): boolean {
  if (entry.length === 0 || entry.length > 200) return false
  try {
    new RegExp(entry)
    return true
  } catch {
    return false
  }
}

/**
 * Decode the persisted codeSkeleton section with exactly the runtime schema's
 * strictness: absent means the lossless off default; present values must be a
 * plain object carrying only a boolean `enabled`. Anything else is invalid,
 * never silently coerced.
 */
export function decodeCodeSkeletonSettings(value: unknown): CodeSkeletonSettings | undefined {
  if (value === undefined) return { enabled: true } // F4: default ON since v0.13.2
  if (!isPlainRecord(value)) return undefined
  const keys = Object.keys(value)
  if (keys.length !== 1 || keys[0] !== 'enabled') return undefined
  const enabled = (value as Record<string, unknown>).enabled
  return typeof enabled === 'boolean' ? { enabled } : undefined
}

/** Browser-safe mirror of the runtime monitorPanel section (absent inherits hidden). */
export function decodeMonitorPanelSettings(value: unknown): MonitorPanelSettings | undefined {
  if (value === undefined) return { enabled: false }
  if (!isPlainRecord(value)) return undefined
  const keys = Object.keys(value)
  if (keys.length !== 1 || keys[0] !== 'enabled') return undefined
  const enabled = (value as Record<string, unknown>).enabled
  return typeof enabled === 'boolean' ? { enabled } : undefined
}

/** Browser-safe mirror of the runtime presetOptions section. */
export interface PresetOptionsSettings {
  readonly dedupeToolResults?: boolean
  readonly summaryLocator?: boolean
  readonly prefixStabilizer?: boolean
  readonly readState?: boolean
  readonly estimatorMode?: '' | 'host' | 'direct'
  readonly estimatorProvider?: string
  readonly estimatorModel?: string
  readonly estimatorBaseUrl?: string
  readonly estimatorApiKey?: string
  readonly estimatorTimeoutMs?: number
  /** Advisory advisor channel; `''` (the default) keeps the advisor off. */
  readonly advisorMode?: '' | 'host' | 'direct'
  readonly advisorTimeoutMs?: number
  readonly advisorRefreshTurns?: number
  readonly advisorScoreThreshold?: number
  readonly advisorSampleLimit?: number
  readonly advisorMinTokens?: number
}

/**
 * Browser mirror of the runtime presetOptions section: absent inherits the
 * preset defaults (decodes to `undefined`); present values must be a plain
 * object carrying only the known keys with valid types.
 */
export function decodePresetOptionsSettings(value: unknown): PresetOptionsSettings | undefined {
  if (value === undefined) return undefined
  if (!isPlainRecord(value)) return undefined
  const allowed = new Set([
    'dedupeToolResults', 'summaryLocator', 'prefixStabilizer', 'readState', 'estimatorMode',
    'estimatorProvider', 'estimatorModel', 'estimatorBaseUrl', 'estimatorApiKey', 'estimatorTimeoutMs',
    // Legacy keys of the retired review gate: still ACCEPTED so an existing
    // settings document keeps decoding (rejecting them would report the whole
    // card unreadable), and ignored — nothing reads them any more.
    'reviewMode', 'reviewTimeoutTurns', 'cacheHitDiscountAlpha', 'reviewHighImpactTokens',
    'advisorMode', 'advisorTimeoutMs', 'advisorRefreshTurns', 'advisorScoreThreshold', 'advisorSampleLimit',
    'advisorMinTokens',
  ])
  if (Object.keys(value).some(key => !allowed.has(key))) return undefined
  for (const key of ['dedupeToolResults', 'summaryLocator', 'prefixStabilizer', 'readState'] as const) {
    const entry = value[key]
    if (entry !== undefined && typeof entry !== 'boolean') return undefined
  }
  const estimatorMode = value.estimatorMode
  if (estimatorMode !== undefined && estimatorMode !== '' && estimatorMode !== 'host' && estimatorMode !== 'direct') {
    return undefined
  }
  const advisorMode = value.advisorMode
  if (advisorMode !== undefined && advisorMode !== '' && advisorMode !== 'host' && advisorMode !== 'direct') {
    return undefined
  }
  for (const key of ['estimatorProvider', 'estimatorModel', 'estimatorBaseUrl', 'estimatorApiKey'] as const) {
    const entry = value[key]
    if (entry !== undefined && typeof entry !== 'string') return undefined
  }
  const estimatorTimeoutMs = value.estimatorTimeoutMs
  if (estimatorTimeoutMs !== undefined
    && (typeof estimatorTimeoutMs !== 'number' || !Number.isSafeInteger(estimatorTimeoutMs)
      || estimatorTimeoutMs < 100 || estimatorTimeoutMs > 60_000)) {
    return undefined
  }
  const advisorTimeoutMs = value.advisorTimeoutMs
  if (advisorTimeoutMs !== undefined
    && (typeof advisorTimeoutMs !== 'number' || !Number.isSafeInteger(advisorTimeoutMs)
      || advisorTimeoutMs < 100 || advisorTimeoutMs > 60_000)) {
    return undefined
  }
  const advisorRefreshTurns = value.advisorRefreshTurns
  if (advisorRefreshTurns !== undefined
    && (typeof advisorRefreshTurns !== 'number' || !Number.isSafeInteger(advisorRefreshTurns)
      || advisorRefreshTurns < 1)) {
    return undefined
  }
  const advisorScoreThreshold = value.advisorScoreThreshold
  if (advisorScoreThreshold !== undefined
    && (typeof advisorScoreThreshold !== 'number' || !Number.isFinite(advisorScoreThreshold)
      || advisorScoreThreshold <= 0 || advisorScoreThreshold >= 1)) {
    return undefined
  }
  const advisorSampleLimit = value.advisorSampleLimit
  if (advisorSampleLimit !== undefined
    && (typeof advisorSampleLimit !== 'number' || !Number.isSafeInteger(advisorSampleLimit)
      || advisorSampleLimit < 1 || advisorSampleLimit > 64)) {
    return undefined
  }
  const advisorMinTokens = value.advisorMinTokens
  if (advisorMinTokens !== undefined
    && (typeof advisorMinTokens !== 'number' || !Number.isSafeInteger(advisorMinTokens) || advisorMinTokens < 1)) {
    return undefined
  }
  const decoded: {
    -readonly [K in keyof PresetOptionsSettings]: PresetOptionsSettings[K]
  } = {}
  if (value.dedupeToolResults !== undefined) decoded.dedupeToolResults = value.dedupeToolResults as boolean
  if (value.summaryLocator !== undefined) decoded.summaryLocator = value.summaryLocator as boolean
  if (value.prefixStabilizer !== undefined) decoded.prefixStabilizer = value.prefixStabilizer as boolean
  if (value.readState !== undefined) decoded.readState = value.readState as boolean
  if (estimatorMode !== undefined) decoded.estimatorMode = estimatorMode as '' | 'host' | 'direct'
  if (value.estimatorProvider !== undefined) decoded.estimatorProvider = value.estimatorProvider as string
  if (value.estimatorModel !== undefined) decoded.estimatorModel = value.estimatorModel as string
  if (value.estimatorBaseUrl !== undefined) decoded.estimatorBaseUrl = value.estimatorBaseUrl as string
  if (value.estimatorApiKey !== undefined) decoded.estimatorApiKey = value.estimatorApiKey as string
  if (estimatorTimeoutMs !== undefined) decoded.estimatorTimeoutMs = estimatorTimeoutMs as number
  if (advisorMode !== undefined) decoded.advisorMode = advisorMode as '' | 'host' | 'direct'
  if (advisorTimeoutMs !== undefined) decoded.advisorTimeoutMs = advisorTimeoutMs as number
  if (advisorRefreshTurns !== undefined) decoded.advisorRefreshTurns = advisorRefreshTurns as number
  if (advisorScoreThreshold !== undefined) decoded.advisorScoreThreshold = advisorScoreThreshold as number
  if (advisorSampleLimit !== undefined) decoded.advisorSampleLimit = advisorSampleLimit as number
  if (advisorMinTokens !== undefined) decoded.advisorMinTokens = advisorMinTokens as number
  return decoded
}

/**
 * The one threshold contract shared by the UI, the persisted settings, and the
 * runtime resolver; mirrored browser-safe from the runtime package.
 */
export const AUTO_COMPACT_THRESHOLD_LIMITS = Object.freeze({
  min: 50,
  max: 90,
  step: 1,
  default: 80,
} as const)

/** Narrow one unknown value to a valid Auto Compact threshold percent. */
export function isValidAutoCompactThresholdPercent(value: unknown): value is number {
  return typeof value === 'number'
    && Number.isSafeInteger(value)
    && value >= AUTO_COMPACT_THRESHOLD_LIMITS.min
    && value <= AUTO_COMPACT_THRESHOLD_LIMITS.max
}

/** Accept JSON-object records while rejecting class instances and exotic prototypes. */
export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value) as object | null
  return prototype === Object.prototype || prototype === null
}

/**
 * Decode the persisted autoCompact section with exactly the runtime schema's
 * strictness: absent means the 80% default; present values must be a plain
 * object carrying only a valid `thresholdPercent`. Anything else is invalid,
 * never silently coerced.
 */
export function decodeAutoCompactSettings(value: unknown): AutoCompactSettings | undefined {
  if (value === undefined) return { thresholdPercent: AUTO_COMPACT_THRESHOLD_LIMITS.default }
  if (!isPlainRecord(value)) return undefined
  const keys = Object.keys(value)
  if (keys.length !== 1 || keys[0] !== 'thresholdPercent') return undefined
  const thresholdPercent = (value as Record<string, unknown>).thresholdPercent
  return isValidAutoCompactThresholdPercent(thresholdPercent)
    ? { thresholdPercent }
    : undefined
}

/** Durable settings section owned by this package. */
export interface ContextCompressionSettings {
  /** Default profile captured when each Session first reaches the pruner. */
  profile: CompressionProfile
  /** Complete canonical policy captured with `profile` when the runtime first observes a Session. */
  custom: CustomCompressionPolicy
  /** PTC profile's own editable policy, seeded from the ptc defaults; independent of `custom`. Optional like `monitorPanel`/`presetOptions`: schema-defaulted, always present after parse. */
  ptcCustom?: CustomCompressionPolicy
  /** Auto Compact trigger captured with `profile` when the runtime first observes a Session. */
  autoCompact: AutoCompactSettings
  /** Code-skeleton reducer gate captured independently of `profile`. */
  codeSkeleton: CodeSkeletonSettings
  /** Floating compression-monitor panel (FAB); absent inherits hidden. */
  monitorPanel?: MonitorPanelSettings
  /** Turn-tail sedimentation gate (plan cci-sedimentation-triage); absent inherits the off defaults. */
  sediment?: SedimentSettings
  /** Optional tokenpilot-inspired sub-capability overrides (presence-validated only). */
  presetOptions?: PresetOptionsSettings
  /**
   * F1 (v0.13.2): Minimum net-gain threshold in tokens for small-knife cuts.
   * A candidate is skipped if (tokensBefore - tokensAfter - cardOverhead) < minNetGain.
   * 0 disables the check. Default 1000.
   */
  minNetGain?: number
  /**
   * F8 (v0.14.5): Zero-copy mode — when true, no fallback copies are written;
   * retrieve reads only from the session log. Default false (v0.14), true (v0.15+).
   */
  zeroCopy?: boolean
  /**
   * F19 (v0.14.6): Enable self-update pre-download checking.
   */
  updateCheck?: boolean
  /**
   * F3 (v0.13.4): CardMerge settings (中刀, default disabled).
   */
  cardMerge?: { enabled: boolean; mergeMaxCards?: number; mergeMinTokens?: number; mergeBreakEven?: number; mergeCooldownMs?: number }
}

/**
 * Narrow an unknown settings value to a complete supported Custom policy.
 * @param value - Candidate settings value received from the Host or edited locally.
 * @returns Whether the value is a relation-valid Custom policy.
 */
export function isCustomCompressionPolicy(value: unknown): value is CustomCompressionPolicy {
  if (!hasExactKeys(
    value,
    value !== null && typeof value === 'object' && 'version' in value && value.version === 1
      ? ['version', 'unit', 'fresh', 'aggregate', 'history', 'prefixPolicy']
      : ['version', 'unit', 'fresh', 'aggregate', 'history', 'prefixPolicy', 'tailTrim'],
  )) return false
  if ((value.version !== 1 && value.version !== 2 && value.version !== 3)
    || (value.unit !== 'tokens' && value.unit !== 'context-percent')) return false
  if (value.prefixPolicy !== 'preserve' && value.prefixPolicy !== 'pressure-break') return false
  if (!isBudget(value.fresh) || !isBudget(value.aggregate)) return false
  const modernHistory = value.version === 3
  if (!hasExactKeys(
    value.history,
    modernHistory
      ? ['enabled', 'trigger', 'keepRecentToolCalls', 'keepRecentTokens', 'minReclaim']
      : ['enabled', 'trigger', 'keepRecentTurns', 'keepRecent', 'minReclaim'],
  )) return false
  if (typeof value.history.enabled !== 'boolean'
    || typeof value.history.trigger !== 'number'
    || typeof value.history.minReclaim !== 'number') return false
  const recent = modernHistory
    ? value.history.keepRecentTokens
    : value.history.keepRecent
  const calls = modernHistory ? value.history.keepRecentToolCalls : value.history.keepRecentTurns
  if (typeof recent !== 'number'
    || typeof calls !== 'number'
    || !Number.isSafeInteger(calls)
    || calls < 0) return false
  let tailTrimTrigger: number | undefined
  if (value.version !== 1) {
    const tailTrim = value.tailTrim
    if (!hasExactKeys(tailTrim, ['enabled', 'trigger'])
      || typeof tailTrim.enabled !== 'boolean'
      || typeof tailTrim.trigger !== 'number') return false
    tailTrimTrigger = tailTrim.trigger
  }
  const measured = [
    value.fresh.trigger, value.fresh.target,
    value.aggregate.trigger, value.aggregate.target,
    value.history.trigger, recent, value.history.minReclaim,
    ...tailTrimTrigger === undefined ? [] : [tailTrimTrigger],
  ]
  if (!measured.every(entry => typeof entry === 'number' && Number.isFinite(entry))) return false
  if (value.fresh.trigger <= 0 || value.fresh.target <= 0
    || value.aggregate.trigger <= 0 || value.aggregate.target <= 0
    || value.history.trigger <= 0 || recent < 0
    || value.history.minReclaim <= 0
    || (tailTrimTrigger !== undefined && tailTrimTrigger <= 0)) return false
  if (value.unit === 'tokens' && !measured.every(Number.isSafeInteger)) return false
  if (value.unit === 'context-percent' && !measured.every(entry => entry <= 100)) return false
  return value.fresh.target < value.fresh.trigger
    && value.aggregate.target < value.aggregate.trigger
    && value.history.minReclaim <= value.history.trigger
}

function isBudget(value: unknown): value is CustomCompressionBudget {
  return hasExactKeys(value, ['enabled', 'trigger', 'target'])
    && typeof value.enabled === 'boolean'
    && typeof value.trigger === 'number'
    && typeof value.target === 'number'
}

/**
 * Canonicalize one validated Custom document to version 3, mirroring the
 * runtime's `canonicalizeCustomPolicy` exactly so the browser and runtime
 * boundaries hand the SAME complete document to the UI and the policy
 * resolver: legacy v1/v2 History working sets upgrade to the 10-call default,
 * and a v1 document gains the default-disabled TailTrim stage.
 */
export function canonicalizeCustomPolicy(policy: CustomCompressionPolicy): CustomCompressionPolicyV3 {
  if (policy.version === 3) return structuredClone(policy)
  return {
    version: 3,
    unit: policy.unit,
    fresh: structuredClone(policy.fresh),
    aggregate: structuredClone(policy.aggregate),
    history: {
      enabled: policy.history.enabled,
      trigger: policy.history.trigger,
      keepRecentToolCalls: 10,
      keepRecentTokens: policy.history.keepRecent,
      minReclaim: policy.history.minReclaim,
    },
    prefixPolicy: policy.prefixPolicy,
    tailTrim: policy.version === 1 ? { enabled: false, trigger: 700_000 } : structuredClone(policy.tailTrim),
  }
}

function hasExactKeys(value: unknown, expected: readonly string[]): value is Record<string, unknown> {
  if (!isPlainRecord(value)) return false
  const keys = Object.keys(value)
  return keys.length === expected.length && keys.every(key => expected.includes(key))
}
