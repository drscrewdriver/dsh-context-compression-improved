import { ToolCallId } from "@deepseek-ai/dsh-llm";
//#region src/runtime/types.d.ts
/** User-facing mixed strategy profile. */
declare const COMPRESSION_PROFILES: readonly ["off", "native", "balanced", "cache-strict", "savings", "adaptive", "tokenpilot-inspired", "ptc", "custom"];
/** Public compression strategy selected for one Session. */
type CompressionProfile = typeof COMPRESSION_PROFILES[number];
/** When historical tool results may be aged for one Session policy. */
type HistoryMode = 'disabled' | 'routine' | 'capacity-pressure' | 'adaptive';
/** Canonical unit stored by one versioned Custom policy. */
type CustomCompressionUnit = 'tokens' | 'context-percent';
/** Whether routine History may rewrite a previously sent Harness prefix. */
type CustomPrefixPolicy = 'preserve' | 'pressure-break';
/** One independently selectable Custom Fresh or Aggregate stage. */
interface CustomCompressionBudget {
  enabled: boolean;
  trigger: number;
  target: number;
}
/** Legacy Custom History gate and turn/token working-set protection. */
interface LegacyCustomHistoryPolicy {
  enabled: boolean;
  trigger: number;
  keepRecentTurns: number;
  keepRecent: number;
  minReclaim: number;
}
/** Custom History gate and recent tool-call/token working-set protection. */
interface CustomHistoryPolicy {
  enabled: boolean;
  trigger: number;
  keepRecentToolCalls: number;
  keepRecentTokens: number;
  minReclaim: number;
}
/** Custom-only experimental TailTrim gate. */
interface CustomTailTrimPolicy {
  enabled: boolean;
  trigger: number;
}
/** TokenPilot-inspired preset sub-capability switches (only injected for `tokenpilot-inspired`). */
interface PresetOptions {
  /** Reject replacements whose text is not smaller than the original (G1). */
  readonly noNetSavingsGuard: boolean;
  /** Permanently exempt recovery content from further reduction (G2). */
  readonly skipReductionRecovery: boolean;
  /** Replace byte-identical repeated tool results with first-occurrence pointers (A1). */
  readonly dedupeToolResults: boolean;
  /** Append Exact Sources locator blocks after Auto Compact completes (A2). */
  readonly summaryLocator: boolean;
  /** Volatile-line demotion, deterministic tool ordering, and prefix fingerprint audit (S1/S2). */
  readonly prefixStabilizer: boolean;
  /** Fresh/superseded read-state classification with clustered omission markers (R2/R3). */
  readonly readState: boolean;
  /** Optional estimator channel; `''` keeps every estimator consumer on rule-only fallbacks (E1/E2). */
  readonly estimator: {
    readonly mode: '' | 'host' | 'direct';
  };
  /**
   * Advisory relevance advisor: statistics and suggestions only — every output
   * (summaries, scores, decay, recertification) is observational and must never
   * suppress, delay, or rewrite any reduction that would land. `''` (the
   * default) keeps the advisor fully off.
   */
  readonly advisor: {
    readonly mode: '' | 'host' | 'direct';
    readonly timeoutMs: number;
    readonly refreshTurns: number;
    readonly scoreThreshold: number;
    readonly sampleLimit: number;
    readonly minTokens: number;
  };
}
/** Common user-authored Custom stages shared by persisted policy versions. */
interface CustomCompressionPolicyFields<HistoryPolicy> {
  unit: CustomCompressionUnit;
  fresh: CustomCompressionBudget;
  aggregate: CustomCompressionBudget;
  history: HistoryPolicy;
  prefixPolicy: CustomPrefixPolicy;
}
/** Legacy R4 Custom policy, accepted without migration. */
interface CustomCompressionPolicyV1 extends CustomCompressionPolicyFields<LegacyCustomHistoryPolicy> {
  version: 1;
}
/** R5 Custom policy with an explicit default-off TailTrim stage. */
interface CustomCompressionPolicyV2 extends CustomCompressionPolicyFields<LegacyCustomHistoryPolicy> {
  version: 2;
  tailTrim: CustomTailTrimPolicy;
}
/** Custom policy with tool-call working-set protection. */
interface CustomCompressionPolicyV3 extends CustomCompressionPolicyFields<CustomHistoryPolicy> {
  version: 3;
  tailTrim: CustomTailTrimPolicy;
}
/** Strict persisted Custom policy union. */
type CustomCompressionPolicy = CustomCompressionPolicyV1 | CustomCompressionPolicyV2 | CustomCompressionPolicyV3;
/** User-tunable Auto Compact coordination preferences. */
interface AutoCompactSettings {
  /** Routed-context percentage that triggers model-driven Auto Compact. */
  thresholdPercent: number;
}
/**
 * Orthogonal evidence-based code-skeleton reducer gate. Independent of every
 * profile: when enabled, fresh oversized source-code results may take the
 * `hypa-code-skeleton` reducer before the head/tail fallbacks.
 */
interface CodeSkeletonSettings {
  enabled: boolean;
}
/**
 * Orthogonal turn-tail intent-summary gate. Independent of every profile:
 * when enabled, the turn-boundary growth gate may fold consumed-increment
 * tool results into an LLM-written intent block (skeleton + verbatim error
 * lines are kept; the model only ever writes the summary segment).
 */
/** Floating compression-monitor panel (FAB); visibility switch. */
interface MonitorPanelSettings {
  enabled: boolean;
}
/**
 * Turn-tail sedimentation gate (plan cci-sedimentation-triage). Whole-turn
 * atomic replacement primary, span as oversized-turn split and cache-strict
 * fallback. Default off; mirrored browser-side in profiles.ts.
 */
type SedimentMode = 'mechanical' | 'llm-first';
interface SedimentSettings {
  enabled: boolean;
  /** Narrative mode (D2 default): explicit value, else `llm-first` when a fold route is configured, else `mechanical`. */
  mode?: SedimentMode;
  granularity: 'turn' | 'span';
  minClosingTokens: number;
  rewriteGuardRatio: number;
  maxTurnSpanTokens: number;
  /** Append-only extra failure-signal patterns; never replaces the base set. */
  extraSignalPatterns?: string[];
  /**
   * Turn-card mode: how many trailing tool rounds stay verbatim on the surface.
   * 0 (the plan turntail-fix default) compresses the WHOLE turn, including the
   * last round; the only exemption is a mid-turn host-forced compaction (A1b).
   */
  tailRoundsKept?: number;
  /** Trigger floor as a fraction of the context window (default 0.8). */
  floorFraction?: number;
  /** Absolute floor cap in tokens (default 450_000 — the 1M-window figure). */
  floorCapTokens?: number;
  /**
   * Read the progress board's forward view (plan cci-forward-task-reference).
   * On by default: an absent board already yields nothing, so the switch only
   * exists to stop the read itself (and its trace row) on a host that has a
   * board but must not consult it.
   */
  forwardEnabled?: boolean;
  /** Fold historical progress-union protocol reminders as noise (default true). */
  noiseProgressNotice?: boolean;
  /** How many newest protocol reminders the noise rule keeps (default 1). */
  noiseKeepRecentNotices?: number;
  /**
   * Fold historical `runtime-context` snapshots (plan cci-breakpoint-hot-compression
   * §三, R3). Default true: the host re-lands one snapshot per turn and the
   * older copies are pure accumulated noise.
   */
  noiseRuntimeContext?: boolean;
  /** How many newest runtime-context snapshots stay verbatim (0..3, default 1). */
  noiseKeepRecentRuntimeContext?: number;
  /**
   * Fold historical progress-board injections (default false: the raw board is
   * the only carrier until the card's own board anchor lands).
   */
  noiseProgressBoard?: boolean;
  /** Fold narrative channel (Phase 4): '' keeps tier 2 inert. */
  foldMode?: '' | 'host' | 'direct';
  /** LAN fold endpoints share one OpenAI-compatible base URL (direct mode). */
  foldBaseUrl?: string;
  foldBaseUrlKey?: string;
  /** Tier-1 endpoint (≤2K input): high hot-decode throughput. */
  foldStrataProvider?: string;
  foldStrataModel?: string;
  /** Tier-2 endpoint (2~8K input): stable cold-prefill profile. */
  foldLocal35Provider?: string;
  foldLocal35Model?: string;
  /**
   * Per-turn digest master switch (plan turntail-compaction-takeover). Off by
   * default: with it off the preset rows and the compaction engine are exactly
   * the official ones.
   */
  digestEnabled?: boolean;
  /** `aux` = the fold/side-channel endpoint, `main` = the session's routed model. */
  digestProviderKind?: 'aux' | 'main';
  /** Token budget of one auxiliary call (1000..8000). */
  digestChunkMaxTokens?: number;
  /** Concurrent auxiliary calls per turn (1..4). */
  digestConcurrency?: number;
  /** Coverage below which compaction falls back to the Host summarizer (0.3..1). */
  digestCoverageMin?: number;
  /** Whole-turn digest budget in ms (2000..60000). */
  digestBudgetMs?: number;
  /**
   * Turn-tail SEMANTIC denoise master switch (plan cci-segment-denoise). Off by
   * default; also requires `foldMode` to name an endpoint, otherwise it reads
   * as off (a denoise tier with no endpoint can only pay dispatch cost).
   */
  denoiseEnabled?: boolean;
  /** Budget the tail residual segments may hold `turn/end` for (0..5000 ms). */
  denoiseTailWaitMs?: number;
  /** In-flight auxiliary calls ceiling (1..4). */
  denoiseConcurrency?: number;
  /** Segment ceiling per turn; the excess degrades to mechanical lines (1..16). */
  denoiseMaxSegmentsPerTurn?: number;
  /** `aux` = the fold endpoint (default), `main` = the session's routed model. */
  denoiseProviderKind?: 'aux' | 'main';
  /** Material budget per segment sent to the model (1000..16000). */
  denoiseChunkTokens?: number;
  /** Segment ceiling per turn after chunking (1..8). */
  denoiseMaxChunks?: number;
  /** Reasoning budget kept in the material (0..8000; 0 = drop reasoning). */
  denoiseReasoningTokens?: number;
  /**
   * Breakpoint segment cards (plan cci-breakpoint-hot-compression, Phase 2):
   * precompute a card when a breakpoint appears. Precompute NEVER appends —
   * it only renders text into the draft cache, so turning it on cannot change
   * the session. Default true.
   */
  segmentPrecompute?: boolean;
  /** Where a cached segment card lands: `turn-end` (default), `pre-step`, `off`. */
  segmentApplyAt?: 'turn-end' | 'pre-step' | 'off';
  /** Draft TTL in ms (60000..21600000, default 1800000). */
  segmentTtlMs?: number;
  /** Drafts kept per session, LRU (1..64, default 8). */
  segmentCacheMax?: number;
  /** Persist drafts to `~/.dsh/storages/dsh-context-compression/segments-<sid>.jsonl`. */
  segmentDiskCache?: boolean;
  /** Smallest compressible unit in tokens (1000..100000, default 8000). */
  segmentMinTokens?: number;
  /** Cost gate for the `pre-step` band only: `strict` (default) or `off`. */
  segmentCacheGate?: 'strict' | 'off';
  /** Segment cards allowed to land per turn (0..8, default 2). */
  segmentMaxPerTurn?: number;
  /** Anchor kinds that may segment (subset of failure/user/write/stub). */
  segmentAnchorKinds?: readonly ('failure' | 'user' | 'write' | 'stub')[];
  /**
   * Global-compaction takeover (plan cci-breakpoint-hot-compression, Phase 4).
   * OFF by default: with it off the engine delegates to the Host verbatim, so
   * rolling back is a single switch. `digestEnabled` still decides whether the
   * row is swapped for this plugin's engine at all.
   */
  compactTakeover?: boolean;
  /** Pressure band in tokens; only meaningful when the window is ≥ 400k (300000..400000). */
  compactTriggerTokens?: number;
  /** Forced band in tokens (400000..500000); above 400000 needs `compactUpgradeConfirmed`. */
  compactUrgentTokens?: number;
  /** Explicit opt-in for an urgent band above the regular 400k ceiling. */
  compactUpgradeConfirmed?: boolean;
  /** Tail tokens kept verbatim by the takeover's own cut interval (2000..200000). */
  compactRetainTokens?: number;
  /** `headroomTokens` written into the compaction row's config (0..200000). */
  compactHeadroomTokens?: number;
  /** Ratio-mode `thresholdRatio` percent; `null` follows the Host Auto Compact slider (20..90). */
  compactThresholdPercent?: number | null;
  /** How hard the retain boundary snaps to natural breakpoints. */
  compactBoundarySnap?: 'natural' | 'round' | 'off';
  /** Pressure band requires digest coverage; the forced band never does. */
  compactEarlyRequiresCoverage?: boolean;
  /** Minimum gap between forced compactions in ms (5000..120000). */
  takeoverThrottleMs?: number;
  /** Forced compactions allowed per turn (1..4). */
  takeoverMaxPerTurn?: number;
  /**
   * Lean equivalent tier (plan cci-breakpoint-hot-compression, Phase 6): the
   * lean-v3 shape — no prompt text, no forced PTC, a smaller tool surface and a
   * 0.25 ratio line. `auto` follows the `savings` profile; `on`/`off` force it.
   */
  leanSurface?: 'auto' | 'on' | 'off';
  /** Zero this plugin's two prompt sections and drop the PTC note (default true). */
  leanPromptFree?: boolean;
  /** Tool names `tools.restrict({deny})` may trim (≤16; existence-filtered). */
  leanToolDeny?: readonly string[];
  /** `thresholdRatio` written into the compaction row when lean is active (0.15..0.40). */
  leanCompactRatio?: number;
  /** `true` = runtime `compactIfNeeded` override instead of the row config. */
  leanCompactImmediate?: boolean;
  /** Never call `tools.presentAs` / never force the PTC surface. */
  leanNoPtc?: boolean;
}
/**
 * Writable subset the settings surface may patch in ONE transaction
 * (plan cci-breakpoint-hot-compression phase 4, group F). Deliberately narrow:
 * the digest master switch and the eleven takeover keys are written together,
 * so a half-configured band cannot exist, and unrelated sediment fields are
 * not reachable from this path.
 */
type SedimentSettingsPatch = Partial<Pick<SedimentSettings, 'digestEnabled' | 'compactTakeover' | 'compactTriggerTokens' | 'compactUrgentTokens' | 'compactUpgradeConfirmed' | 'compactRetainTokens' | 'compactHeadroomTokens' | 'compactThresholdPercent' | 'compactBoundarySnap' | 'compactEarlyRequiresCoverage' | 'takeoverThrottleMs' | 'takeoverMaxPerTurn' | 'leanSurface' | 'leanPromptFree' | 'leanToolDeny' | 'leanCompactRatio' | 'leanCompactImmediate' | 'leanNoPtc' | 'segmentPrecompute' | 'segmentApplyAt' | 'segmentTtlMs' | 'segmentCacheMax' | 'segmentDiskCache' | 'segmentMinTokens' | 'segmentCacheGate' | 'segmentMaxPerTurn'>>;
/**
 * Persisted sub-capability overrides for the `tokenpilot-inspired` preset.
 * Absent fields inherit the preset defaults; the section is only meaningful
 * while the resolved profile is `tokenpilot-inspired`.
 */
interface PresetOptionsSettings {
  readonly dedupeToolResults?: boolean;
  readonly summaryLocator?: boolean;
  readonly prefixStabilizer?: boolean;
  readonly readState?: boolean;
  readonly estimatorMode?: '' | 'host' | 'direct';
  /**
   * Estimator endpoint fields. Persisted-settings only: they never enter the
   * frozen CompressionPolicy, which is emitted verbatim by policy-resolved
   * audits, so the API key cannot leak into logs.
   */
  readonly estimatorProvider?: string;
  readonly estimatorModel?: string;
  readonly estimatorBaseUrl?: string;
  readonly estimatorApiKey?: string;
  readonly estimatorTimeoutMs?: number;
  /** Advisory advisor channel; `''` (the default) keeps the advisor off. */
  readonly advisorMode?: '' | 'host' | 'direct';
  readonly advisorTimeoutMs?: number;
  readonly advisorRefreshTurns?: number;
  readonly advisorScoreThreshold?: number;
  readonly advisorSampleLimit?: number;
  readonly advisorMinTokens?: number;
}
/** Durable global preference exposed through `ctx.settings`. */
interface ContextCompressionSettings {
  /** Default strategy snapped when a Session first reaches the pruner. */
  profile: CompressionProfile;
  /** Versioned Custom policy snapped with `profile` for a newly observed Session. */
  custom: CustomCompressionPolicy;
  /** PTC profile's own editable policy, seeded from the ptc defaults and independent of `custom`. Optional like `monitorPanel`/`presetOptions`: schema-defaulted, always present after parse. */
  ptcCustom?: CustomCompressionPolicy;
  /** Auto Compact trigger preference snapped with `profile` for a newly observed Session. */
  autoCompact: AutoCompactSettings;
  /** Code-skeleton reducer gate snapped independently of `profile`. */
  codeSkeleton: CodeSkeletonSettings;
  /** Turn-tail sedimentation gate; absent inherits the off defaults (optional section like `monitorPanel`). */
  sediment?: SedimentSettings;
  /** Floating compression-monitor panel (FAB); absent inherits hidden. */
  monitorPanel?: MonitorPanelSettings;
  /** Optional tokenpilot-inspired sub-capability overrides; absent inherits preset defaults. */
  presetOptions?: PresetOptionsSettings;
  /** F1 (v0.13.2): Minimum net-gain threshold; 0 disables. */
  minNetGain?: number;
  /** F8 (v0.15.5): Zero-copy mode — CCI never writes shadow copies. */
  zeroCopy?: boolean;
  /** F3 (v0.13.4): CardMerge settings (中刀). */
  cardMerge?: {
    enabled: boolean;
    mergeMaxCards?: number;
    mergeMinTokens?: number;
    mergeBreakEven?: number;
    mergeCooldownMs?: number;
  };
}
/** Token-gated policy with character fields limited to reducer candidate shape. */
interface ToolResultPruneConfig {
  /** Composition fallback when Host settings are unavailable. Defaults to `balanced`. */
  profile?: CompressionProfile;
  /** Native fallback leading Unicode code points. Defaults to `4096`. */
  headChars?: number;
  /** Native fallback trailing Unicode code points. Defaults to `1024`. */
  tailChars?: number;
  /** Native original-content token trigger. Profile default when omitted. */
  nativeTriggerTokens?: number;
  /** Native replacement token target. Profile default when omitted. */
  nativeTargetTokens?: number;
  /** Fresh-result exact-token trigger. Profile default when omitted. */
  freshTriggerTokens?: number;
  /** Maximum fresh-result exact-token replacement size. Profile default when omitted. */
  freshTargetTokens?: number;
  /** Combined completed-step token pressure that starts aggregate reduction. */
  aggregateTriggerTokens?: number;
  /** Aggregate token target after completed-step pressure exceeds its trigger. */
  aggregateTargetTokens?: number;
  /** Total live tool-result tokens that permit historical aging. Profile default when omitted. */
  historyTriggerTokens?: number;
  /** Recent completed agent tool calls protected from historical aging. Profile default when omitted. */
  historyKeepRecentToolCalls?: number;
  /** Recent tool-result token tail protected in addition to tool calls. Profile default when omitted. */
  historyKeepRecentTokens?: number;
  /** Minimum reclaim required before historical aging is worth a cache break. Profile default when omitted. */
  historyMinReclaimTokens?: number;
  /**
   * Read-class input cap in characters. Invariant (startup-asserted in
   * `resolvePolicy`): when set it must exceed `freshTriggerTokens × 4.0` —
   * the conservative chars/token upper bound — otherwise the cap sits below
   * the fresh trigger and silently silences the fresh path for every read
   * result. Unset profiles (host cap 50k–59.5k chars observed) stay untouched.
   */
  readInputCapChars?: number;
  /**
   * Auto Compact threshold percent frozen into this deployment by the preset
   * overlay generation (50–90 integer). When present it supersedes the live
   * Host setting so one generation never splits Auto Compact and micro
   * compact across two thresholds.
   */
  autoCompactThresholdPercent?: number;
  /** Optional tokenpilot-inspired sub-capability overrides (deploy-level). */
  presetOptions?: PresetOptionsSettings;
}
/** Resolved per-profile behavior. */
interface CompressionPolicy {
  readonly profile: CompressionProfile;
  /** Whether this Session may use the selector's native-style head/middle/tail reducer. */
  readonly nativeToolResultEnabled: boolean;
  readonly freshEnabled: boolean;
  readonly aggregateEnabled: boolean;
  readonly historyMode: HistoryMode;
  readonly nativeTriggerTokens: number;
  readonly nativeTargetTokens: number;
  readonly freshTriggerTokens: number;
  readonly freshTargetTokens: number;
  readonly aggregateTriggerTokens: number;
  readonly aggregateTargetTokens: number;
  readonly historyTriggerTokens: number;
  readonly historyKeepRecentToolCalls: number;
  readonly historyKeepRecentTokens: number;
  readonly historyMinReclaimTokens: number;
  /**
   * Read-class input cap in characters when configured; absent otherwise.
   * Startup-asserted to exceed `freshTriggerTokens × 4.0` so it can never
   * silently silence the fresh path (G2 invariant).
   */
  readonly readInputCapChars?: number;
  /**
   * Auto Compact token watermark `A = floor(C × a)` when the standard-profile
   * History linkage resolved for this Session; absent for Custom, Off, Native,
   * or unresolved routed capacity.
   */
  readonly autoCompactTokens?: number;
  /**
   * Micro-compact last-chance watermark `D = floor(A × 0.875)`. Absent when
   * {@link autoCompactTokens} is absent; capacity-pressure gates fall back to
   * the fixed 0.7 routed-context ratio in that case.
   */
  readonly microDeadlineTokens?: number;
  /** Present for Custom v3; standard profiles and legacy Custom policies carry no TailTrim policy. */
  readonly tailTrim?: {
    readonly enabled: boolean;
    readonly triggerTokens: number;
  };
  /**
   * TokenPilot-inspired sub-capability switches. Present only for the
   * `tokenpilot-inspired` preset; every other profile stays byte-identical.
   */
  readonly presetOptions?: PresetOptions;
}
/** Validated, detached, deeply immutable configuration. */
interface ResolvedConfig {
  readonly profile: CompressionProfile;
  readonly headChars: number;
  readonly tailChars: number;
  readonly nativeTriggerTokens?: number;
  readonly nativeTargetTokens?: number;
  readonly freshTriggerTokens?: number;
  readonly freshTargetTokens?: number;
  readonly aggregateTriggerTokens?: number;
  readonly aggregateTargetTokens?: number;
  readonly historyTriggerTokens?: number;
  readonly historyKeepRecentToolCalls?: number;
  readonly historyKeepRecentTokens?: number;
  readonly historyMinReclaimTokens?: number;
  /** Read-class input cap in characters when configured; absent otherwise. */
  readonly readInputCapChars?: number;
  /**
   * Auto Compact threshold percent frozen into this deployment by the preset
   * overlay generation (50-90 integer). Supersedes the live Host setting.
   */
  readonly autoCompactThresholdPercent?: number;
  /** Optional tokenpilot-inspired sub-capability overrides resolved from the deployment config. */
  readonly presetOptions?: PresetOptionsSettings;
}
/** Why a pruning pass runs. */
type PruneStage = 'fresh' | 'pressure';
/** Optional control over one pruning pass. */
interface PruneSessionOptions {
  /** `fresh` only reduces never-before-seen oversized results; `pressure` may age older results too. */
  stage?: PruneStage;
  /** Routed model context capacity used only to resolve a context-percent Custom snapshot. */
  contextWindowTokens?: number;
  /** Proposed turn at the pre-step boundary. Used with `freshStep` to freeze keep/reduce decisions. */
  freshTurn?: number;
  /** The immediately preceding completed step whose tool results have not yet entered a model request. */
  freshStep?: number;
}
/** Cited source event and size accounting for one landed surface replacement. */
interface PrunedEntry {
  /** Current surface event shadowed by this replacement. */
  readonly originalSeq: number;
  /** Root full-fidelity source event used in the recovery reference. */
  readonly sourceSeq: number;
  /** Newly appended compressed tool-result event. */
  readonly replacementSeq: number;
  /** Tool call shared by the original and replacement. */
  readonly callId: ToolCallId;
  /** Reducer or aging strategy that produced the replacement. */
  readonly reducer: string;
  /** Pass stage that landed the replacement. */
  readonly stage: PruneStage;
  /** Original deterministic pressure cost. */
  readonly charsBefore: number;
  /** Replacement deterministic pressure cost. */
  readonly charsAfter: number;
  /** Authoritative exact canonical content tokens before replacement. */
  readonly tokensBefore: number;
  /** Authoritative exact canonical content tokens after replacement. */
  readonly tokensAfter: number;
}
/** Aggregate outcome of one stable-surface pruning pass. */
interface PruneResult {
  /** Replacements in landing order. */
  readonly pruned: readonly PrunedEntry[];
  /** Total deterministic pressure cost removed across replacements. */
  readonly charsRemoved: number;
  /** Authoritative exact canonical content tokens removed. */
  readonly tokensRemoved: number;
}
//#endregion
export { SedimentSettingsPatch as C, ResolvedConfig as S, PresetOptionsSettings as _, CompressionProfile as a, PruneStage as b, CustomCompressionPolicy as c, CustomCompressionPolicyV3 as d, CustomCompressionUnit as f, HistoryMode as g, CustomTailTrimPolicy as h, CompressionPolicy as i, CustomCompressionPolicyV1 as l, CustomPrefixPolicy as m, COMPRESSION_PROFILES as n, ContextCompressionSettings as o, CustomHistoryPolicy as p, CodeSkeletonSettings as r, CustomCompressionBudget as s, AutoCompactSettings as t, CustomCompressionPolicyV2 as u, PruneResult as v, ToolResultPruneConfig as w, PrunedEntry as x, PruneSessionOptions as y };