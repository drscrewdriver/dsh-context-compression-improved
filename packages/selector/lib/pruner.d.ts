import { S as ResolvedConfig, _ as PresetOptionsSettings, a as CompressionProfile, b as PruneStage, c as CustomCompressionPolicy, d as CustomCompressionPolicyV3, f as CustomCompressionUnit, g as HistoryMode, h as CustomTailTrimPolicy, i as CompressionPolicy, l as CustomCompressionPolicyV1, m as CustomPrefixPolicy, n as COMPRESSION_PROFILES, o as ContextCompressionSettings, p as CustomHistoryPolicy, r as CodeSkeletonSettings, s as CustomCompressionBudget, t as AutoCompactSettings, u as CustomCompressionPolicyV2, v as PruneResult, w as ToolResultPruneConfig, x as PrunedEntry, y as PruneSessionOptions } from "./types.js";
import z from "@deepseek-ai/schemastery";
import { Session, SessionEvent } from "@deepseek-ai/dsh-session";
import { Context, Service } from "@deepseek-ai/cordis";
import { ContentBlock } from "@deepseek-ai/dsh-llm";
import { TokenMeasurement } from "@deepseek-ai/dsh-token-meter";
//#region src/runtime/tokenpilot/dedup.d.ts
/** Entry stored per first-seen content hash. */
interface DedupeTableEntry {
  /** First surface seq carrying this canonical content. */
  readonly seq: number;
  /** Session source reference of the first occurrence. */
  readonly sourceRef: string;
  /** Tool name of the first occurrence. */
  readonly toolName: string;
  /** Original full-text code points of the first occurrence. */
  readonly originalChars: number;
}
/** Per-session dedup index with insertion-order eviction. */
declare class DedupeTable {
  private readonly maxEntries;
  private readonly entries;
  constructor(maxEntries?: number);
  /** Look up the first occurrence for one canonical hash, if any. */
  get(hash: string): DedupeTableEntry | undefined;
  /** Record a first occurrence; existing hashes only refresh insertion order. */
  record(hash: string, entry: DedupeTableEntry): void;
}
//#endregion
//#region src/runtime/tokenpilot/sidechannel.d.ts
/** Audit record of one side-channel call (Phase 13). All fields optional-safe. */
interface SideChannelAudit {
  readonly ok: boolean;
  readonly latencyMs: number;
  /** host|direct plus the resolved provider/model identity. */
  readonly channel?: string;
  /** L2 coverage: content shown N of node content total M. */
  readonly coverage?: {
    readonly shown: number;
    readonly total: number;
  };
  readonly reason?: string;
}
interface SideChannelRequest {
  readonly system: string;
  readonly user: string;
  readonly signal: AbortSignal;
}
/** One bound side channel. `ask` resolves `undefined` on ANY failure. */
declare class SideChannel {
  private readonly ctx;
  private readonly options;
  private readonly overrides?;
  /**
   * @param overrides - per-consumer overrides of the estimator-named options.
   * The estimator itself never passes them (byte-identical behavior); the
   * advisory advisor passes its own mode/timeout/output budget so both
   * consumers share one transport without sharing one configuration.
   */
  constructor(ctx: Context, options: PresetOptionsSettings, overrides?: {
    readonly mode?: "" | "host" | "direct";
    readonly timeoutMs?: number;
    readonly maxTokens?: number;
    /** Current session id, forwarded on host stream calls (absent = skip). */
    readonly sessionId?: string;
  } | undefined);
  private get mode();
  get enabled(): boolean;
  ask(request: SideChannelRequest): Promise<string | undefined>;
  /** Failure-open wrapper that also records one audit record per call. */
  askAudited(request: SideChannelRequest): Promise<{
    text?: string;
    audit: SideChannelAudit;
  }>;
  identity(): string | undefined;
  /** Same host-route resolution as the estimator: explicit, then host default. */
  private resolveHostRoute;
  /**
   * Best-effort current session id from the host; `undefined` (skip the
   * passthrough) on any absence. Shape published in 0.21.1 — kept verbatim so
   * 0.21.2 does not regress the attribution that release already shipped.
   */
  private resolveSessionId;
  private askHost;
  private askDirect;
}
//#endregion
//#region src/runtime/tokenpilot/estimator.d.ts
/** Per-session estimator failure bookkeeping for exponential backoff. */
interface EstimatorFailures {
  failures: number;
  cooldownUntil: number;
}
//#endregion
//#region src/pruner/state.d.ts
/** Mutable per-session state bag used inside {@link ToolResultPruner}. */
interface PrunerState {
  /** Resolved immutable deployment configuration. */
  readonly config: ResolvedConfig;
  /** Complete canonical setting document frozen when each Session first reaches this root service. */
  readonly sessionSettings: WeakMap<Session, ContextCompressionSettings>;
  /** Original result seqs whose first-exposure KEEP/REDUCE decision has committed. */
  readonly firstExposure: WeakMap<Session, Set<number>>;
  /** Result seqs permanently exempt from further reduction (recovery outputs and registered equivalents). */
  readonly recoveryExemptions: WeakMap<Session, Set<number>>;
  /** Per-session canonical-content hash index backing tokenpilot-inspired dedupe. */
  readonly dedupeTables: WeakMap<Session, DedupeTable>;
  /** Advisory estimator verdicts consumed by the read-state classification. */
  readonly estimatorVerdicts: WeakMap<Session, Map<number, boolean>>;
  /** Per-session estimator failure backoff state. */
  readonly estimatorFailures: WeakMap<Session, EstimatorFailures>;
  /** Runtime prerequisite warnings deduplicated per Session and failure key. */
  readonly warnedFailures: WeakMap<Session, Set<string>>;
  /** Last Adaptive postflight attempt emitted per Session; keeps diagnostics bounded and independent. */
  readonly postflightDiagnostics: WeakMap<Session, string>;
  /** Current pre-step chain identity, shared by this producer and downstream compaction-basic. */
  readonly activeRequestBoundaries: WeakMap<Session, object>;
  /** Boundary identity that already attempted one fully preflighted TailTrim publication. */
  readonly tailTrimBoundaryAttempts: WeakMap<Session, object>;
  /** Last effective policy audit key emitted for each Session. */
  readonly policyResolutionAudits: WeakMap<Session, string>;
  /** Last observed turn index per Session: the monotonic clock for advisory records. */
  readonly turnClocks: WeakMap<Session, number>;
  /** Estimator-reported remaining turns Ŝ per Session; advisory only. */
  readonly estimatorRemainingTurns: WeakMap<Session, number>;
  /** Per-session advisor side channel, constructed once with the advisor overrides. */
  readonly advisorChannels: WeakMap<Session, SideChannel>;
  /** Live-surface tokens when the last turn-tail card landed (growth-gate baseline, A4). */
  readonly turnTailBaselines: WeakMap<Session, number>;
  /** Sessions whose savings ledger has been seeded from the session-log projection. */
  readonly projectedSavings: WeakSet<Session>;
  /** F14 (v0.14.1): Incremental calls cache — rebuilt only when event count changes. */
  readonly callsCache: WeakMap<Session, {
    map: Map<string, {
      name: string;
      arguments: string;
    }>;
    eventCount: number;
  }>;
}
//#endregion
//#region src/runtime/token-count.d.ts
/** Token counts owned by the standalone compression runtime. */
/** Exact count of one canonical value under a pinned tokenizer artifact. */
interface ExactTokenizerTokenCount {
  readonly kind: 'exact-tokenizer';
  readonly tokens: number;
  readonly tokenizerId: string;
  readonly tokenizerRevision: string;
}
/** A value that the bundled tokenizer cannot safely count. */
interface UnavailableTokenCount {
  readonly kind: 'unavailable';
  readonly reason: string;
}
/** Best-effort estimate carrying a conservative upper value when available. */
interface TokenizerEstimateTokenCount {
  readonly kind: 'tokenizer-estimate';
  readonly tokens: number;
  readonly upperBoundTokens: number;
  readonly estimatorId: string;
  readonly estimatorRevision: string;
  readonly calibration?: Readonly<{
    readonly sampleCount: number;
    readonly conservativeMarginTokens: number;
  }>;
}
/** Exact, conservative request estimate, or an explicit refusal. */
type TokenCount = ExactTokenizerTokenCount | TokenizerEstimateTokenCount | UnavailableTokenCount;
//#endregion
//#region src/runtime/measurement.d.ts
/** Request identity retained only when every dimension is publicly known. */
interface ProviderMeasurementKey {
  readonly provider: string;
  readonly baseUrlClass: string;
  readonly apiRoute: string;
  readonly modelId: string;
  readonly requestTemplateRevision: string;
  readonly tokenizerRevision: string;
  readonly modality: string;
}
/** Rich request observation used by Adaptive when a future public API supplies it. */
interface ObservedPromptUsage {
  readonly attemptId: string;
  readonly providerRequestOrdinal: number;
  readonly startedAtMs: number;
  readonly completedAtMs: number;
  readonly measurement: TokenCount;
  readonly observedPromptTokens: number;
  readonly observedOutputTokens?: number;
  readonly responseModelId?: string;
  readonly cacheStatus?: 'complete' | 'unknown';
  readonly cacheReadTokens?: number;
  readonly cacheMissTokens?: number;
  readonly key?: ProviderMeasurementKey;
}
/**
 * Intrinsic-grid diagnostic attached to nodes whose count estimates images.
 * It reports ONLY the official block
 * arithmetic evaluated on the attachment's intrinsic dimensions at the two
 * alignment-padding extremes (compress-pad 0 and 3). It is NOT a request-token
 * bound: the adapter may still re-project the image (per-route pixel-budget
 * or image-detail overrides, byte-cap reprojection), which can move the real
 * count below the diagnostic minimum. It never participates in exact gates,
 * rewrite proofs, or any lossy decision.
 */
interface IntrinsicImageBlockDiagnostic {
  readonly paddingMinimumTokens: number;
  readonly paddingMaximumTokens: number;
}
/** One same-revision surface node with exact, estimated, or unavailable count. */
interface MeasuredTokenSurfaceNode {
  readonly seq: number;
  readonly count: TokenCount;
  /**
   * Authoritative decision metric for this node: character pressure in
   * Unicode code points (same convention as SnapshotCandidate.characterPressure).
   */
  readonly characterPressure: number;
  /** Intrinsic-grid diagnostic when usable image dimensions were available. */
  readonly intrinsicImageBlockEstimate?: IntrinsicImageBlockDiagnostic;
}
/** Compression view derived only from published Session and TokenMeter methods. */
interface CompactionTokenView extends TokenMeasurement {
  readonly providerRoute?: string;
  readonly modelId?: string;
  readonly measuredNodes: readonly MeasuredTokenSurfaceNode[];
  readonly currentSurface: TokenCount;
  /**
   * Exact character analogue of `currentSurface`: sum of per-node
   * `characterPressure` over the same nodes `currentSurface` covers.
   */
  readonly currentSurfaceChars: number;
  /** Sum of per-node intrinsic padding minima; a diagnostic, not a token bound. */
  readonly intrinsicImageBlockEstimateTokens: number;
  readonly latestEnvelopeKey?: ProviderMeasurementKey;
  readonly lastCompletedUsage?: ObservedPromptUsage;
  countCanonicalText(text: string): TokenCount;
}
/**
 * Capture one route-bound view without calling patched Harness methods.
 * Official `measure()` remains authoritative for request pressure; the bundled
 * tokenizer supplies exact canonical content counts used by safe rewrites.
 */
declare function measureForCompaction(ctx: Context, session: Session): CompactionTokenView;
//#endregion
//#region src/pruner/types.d.ts
interface ToolCallInfo {
  readonly name: string;
  readonly arguments: string;
}
interface SnapshotCandidate {
  readonly seq: number;
  readonly event: SessionEvent<'tool/result'>;
  readonly call: ToolCallInfo;
  /** Authoritative same-revision exact canonical content count (telemetry only). */
  readonly count: TokenCount;
  /** Same-revision legacy heuristic price used only by bounded projections. */
  readonly shadowedHeuristicTokenCount: number;
  /**
   * Authoritative decision metric: character pressure in Unicode code points.
   * Every eligibility and acceptance gate decides on this number so the plugin
   * never depends on the routed model id owning a bundled exact tokenizer;
   * `count` is retained as diagnostic telemetry only.
   */
  readonly characterPressure: number;
}
//#endregion
//#region src/runtime/custom-policy.d.ts
/** Canonical Custom document accepted by Host settings and the runtime resolver. */
declare const CustomCompressionPolicySchema: z<CustomCompressionPolicy>;
/** Balanced-equivalent Custom policy stored as one token-canonical document. */
declare const DEFAULT_CUSTOM_COMPRESSION_POLICY: CustomCompressionPolicyV3;
/** Routed model facts needed only by context-percent Custom documents. */
interface CustomPolicyResolutionOptions {
  /** Positive resolved shared model context capacity. */
  readonly contextWindowTokens?: number;
  /**
   * Frozen Auto Compact threshold percent. Standard profiles use it to link
   * History watermarks to the Auto Compact level; Custom resolution ignores it
   * because Custom stays explicit-token manual.
   */
  readonly autoCompactThresholdPercent?: number;
}
/**
 * Resolve one validated Custom document to the same token policy used by public presets.
 * @param value - untrusted or typed Custom settings value.
 * @param options - routed model capacity for context-percent documents.
 * @returns a detached deeply immutable effective token policy.
 */
declare function resolveCustomPolicy(value: CustomCompressionPolicy, options?: CustomPolicyResolutionOptions): CompressionPolicy;
//#endregion
//#region src/runtime/config.d.ts
/** Settings namespace shared by the Host service and browser selector. */
declare const CONTEXT_COMPRESSION_SETTINGS_NAMESPACE = "context-compression";
/** Fixed native fallback marker. */
declare const PRUNE_MARKER = "\n\n[... tool result middle pruned ...]\n\n";
/**
 * The one Auto Compact threshold contract shared by the settings UI, the
 * persisted settings schema, and the runtime resolver. Every integer in the
 * range is valid and entered directly in the UI.
 */
declare const AUTO_COMPACT_THRESHOLD_LIMITS: {
  readonly min: 50;
  readonly max: 90;
  readonly step: 1;
  readonly default: 80;
};
/** Narrow one untrusted value to a valid Auto Compact threshold percent. */
declare function isValidAutoCompactThresholdPercent(value: unknown): value is number;
/**
 * Parse one settings document with the persisted-section semantics: `undefined`
 * inherits the defaults (an absent section), while `null` is an explicitly
 * invalid document and must never silently become the default policy.
 */
declare function parseContextCompressionSettings(value: unknown): ContextCompressionSettings;
/** Settings schema used by the user-facing profile selector. */
declare const ContextCompressionSettingsSchema: z<ContextCompressionSettings>;
/** Low-friction defaults; token budgets live in resolved profile policy. */
declare const DEFAULTS: ResolvedConfig;
/**
 * Count Unicode code points without splitting surrogate pairs.
 * @param text - text whose code points are counted.
 * @returns the number of Unicode code points.
 */
declare function codePointLength(text: string): number;
/**
 * Test whether a settings value names a supported compression profile.
 * @param value - untrusted settings value.
 * @returns whether the value is a supported compression profile.
 */
declare function isCompressionProfile(value: unknown): value is CompressionProfile;
/**
 * Resolve and validate plugin configuration.
 * @param config - optional composition overrides.
 * @returns a detached, deeply immutable configuration snapshot.
 */
declare function resolveConfig(config?: ToolResultPruneConfig): ResolvedConfig;
/**
 * Resolve one public profile into a complete mixed-strategy policy.
 * @param config - validated composition configuration.
 * @param profile - profile frozen for the target Session.
 * @param custom - versioned Custom document used only by the `custom` profile.
 * @param options - routed capacity and the frozen Auto Compact threshold used
 * to resolve context-percent Custom values and standard-profile linkage.
 * @returns the effective deterministic compression policy.
 */
declare function resolvePolicy(config: ResolvedConfig, profile: CompressionProfile, custom?: CustomCompressionPolicy, options?: CustomPolicyResolutionOptions, ptcCustom?: CustomCompressionPolicy): CompressionPolicy;
//#endregion
//#region src/runtime/reducers.d.ts
/** Deterministic, evidence-backed reducers for fresh tool results. */
/** Input shared by every fresh-result reducer. */
interface ReducerInput {
  readonly toolName: string;
  readonly argumentsText: string;
  readonly text: string;
  readonly budgetChars: number;
  readonly sourceRef: string;
  readonly isError: boolean;
  /**
   * Orthogonal user gate for the `hypa-code-skeleton` candidate. Absent or
   * false keeps source-code content on its existing head/tail reducers.
   */
  readonly codeSkeleton?: boolean;
}
/** One verified reducer candidate. */
interface ReducerOutput {
  readonly text: string;
  readonly reducer: string;
  readonly lossy: boolean;
  /**
   * Structured telemetry (task_4c/G7): how many ORIGINAL-event lines the
   * reducer elided, when the reducer knows it. Never printed into `text` —
   * host-side logging is what turns this into the compress→retrieve M/N ratio.
   */
  readonly elidedLines?: number;
}
/**
 * Optional side-channel ranking (S1a/S1b) handed to the form-dispatched
 * reducers. Selection and order ONLY — the mechanical fold stays the sole
 * content authority, and `undefined` reproduces the mechanical output
 * byte-for-byte. The ranking itself always comes from outside the reducers:
 * the mechanical layer never calls a model.
 */
interface ReductionRanking {
  /** Search file paths, most relevant first (S1a). Unknown paths are ignored. */
  readonly files?: readonly string[];
  /** Document section heading texts, most relevant first (S1b). */
  readonly sections?: readonly string[];
}
/**
 * Select a reducer from verified tool, command, and content evidence.
 * @param input - original result text, recovery source, and output budget.
 * @returns a verified candidate, or `null` when every reducer fails open.
 */
declare function reduceFreshToolResult(input: ReducerInput, ranking?: ReductionRanking): ReducerOutput | null;
/**
 * Build a recoverable placeholder for an old tool result.
 * @param input - tool identity, source reference, size, status, and retained evidence.
 * @returns a lossy placeholder that cites the immutable source event.
 */
declare function historicalPlaceholder(input: {
  readonly toolName: string;
  readonly sourceRef: string;
  readonly charsBefore: number;
  readonly isError: boolean;
  readonly text: string;
  readonly compact?: boolean;
}): ReducerOutput;
/**
 * Validate shrinkage, budget, recovery, and error retention.
 * @param input - original reducer input and its safety requirements.
 * @param output - candidate reduced text and reducer metadata.
 * @returns whether the candidate is safe to land.
 */
declare function verifyReduction(input: ReducerInput, output: ReducerOutput): boolean;
/**
 * Strip ANSI, collapse carriage-return progress redraws, and fold exact repeats.
 * @param text - raw terminal output.
 * @returns normalized terminal text.
 */
declare function normalizeTerminalText(text: string): string;
//#endregion
//#region src/pruner.d.ts
declare module '@deepseek-ai/dsh-llm/types' {
  interface MessageSourceMap {
    'dsh-context-compression': {
      readonly kind: 'dsh-context-compression';
    };
  }
}
type LooseEvent = Readonly<Record<string, unknown>>;
/**
 * The ONE natural ending (plan cci-sediment-natural-turn-gate): only a
 * `turn/end` whose `reason.kind === 'completed'` may sediment.
 *
 * Fail-closed by design: a missing reason, an unreadable reason or any unknown
 * kind is NOT natural, because wrongly sedimenting an unfinished turn can fold
 * away context the next step still needs, while skipping a natural one only
 * loses one compression opportunity.
 * @param event - the closing `turn/end` event (raw, unprojected).
 * @returns true only for `reason.kind === 'completed'`.
 */
declare function isNaturallyEndedTurnEnd(event: LooseEvent | undefined): boolean;
/**
 * Observable label for one turn-end reason (decision-index `turnEndReason`).
 *
 * `aborted` carries a nested cause (`user` / `disposed` / …); the flat kind
 * alone would hide exactly the distinction the user asked to see, so aborted
 * renders as `aborted(user)`. Everything else is the bare kind.
 * @param event - the closing `turn/end` event (raw, unprojected).
 * @returns the kind, `aborted(<cause>)`, or `missing` when unreadable.
 */
declare function turnEndReasonLabel(event: LooseEvent | undefined): string;
declare module '@deepseek-ai/cordis' {
  interface Context {
    toolResultPruner: ToolResultPruner;
  }
}
/**
 * Cross-generation adaptation (0.2.0): the host `settings` service hands back
 * the WHOLE entry config `{ settings: <subtree> }` instead of the settings
 * subtree directly (older lines surfaced the subtree at the top level). The
 * parser requires `profile`+`custom` at the root, so the wrapped shape threw
 * "missing its complete shape" → the session failed open to `profile:'off'`,
 * silently disabling fresh/aggregate on the desktop. Descend exactly one
 * `{settings:<obj>}` wrapper ONLY when the root has no `profile`; every other
 * shape is passed through untouched so the "exotic Host value must fail open
 * to off" safety contract still holds.
 */
declare function unwrapSettingsEntry(value: unknown): unknown;
/**
 * Whether a fresh candidate is BELOW the fresh trigger. Uses the real token
 * count when an exact tokenizer is available (DeepSeek routes), and otherwise
 * falls back to the 4.0 chars/token estimate — byte-for-byte the pre-existing
 * behavior on routes without a bundled tokenizer (e.g. local Qwen).
 */
declare function freshBelowTrigger(candidate: SnapshotCandidate, policy: CompressionPolicy): boolean;
/** Mixed deterministic selector behind the existing `ctx.toolResultPruner` seam. */
declare class ToolResultPruner extends Service {
  static inject: string[];
  static Config: z<ToolResultPruneConfig>;
  /** Consolidated per-session mutable state. */
  readonly state: PrunerState;
  /** 0.1.5-specific: per-session sets of already-audited native summary seqs. */
  private readonly auditedNativeSummaries;
  constructor(ctx: Context, config?: ToolResultPruneConfig);
  /**
   * Measure text content in Unicode code points; non-text blocks cost zero.
   * @param blocks - tool-result content to measure.
   * @returns total Unicode code points across text blocks.
   */
  /**
   * Apply the configured native head/middle/tail transform.
   * @param blocks - original tool-result content.
   * @returns reduced content, or `null` when no reduction is required.
   */
  pruneContent(blocks: readonly ContentBlock[]): ContentBlock[] | null;
  /**
   * Run one stable-surface pass. `fresh` is invoked before every request and
   * only reduces original oversized results. `pressure` is called by
   * compaction-basic and may additionally age old results at one high-water.
   * @param session - session whose current tool-result surface may be rewritten.
   * @param options - pass stage and optional completed-step coordinates.
   * @returns landed replacements and aggregate Unicode-code-point savings.
   */
  pruneSession(session: Session, options?: PruneSessionOptions): PruneResult;
  private activeSettings;
  /**
   * Apply the lean tier's tool masking to one session's agent scope (plan F4).
   *
   * Idempotent by construction (`installLeanSurface` keys on session + list), so
   * calling it every step costs one settings read and no Host work. Failures are
   * audited, never thrown: a tool-mask failure must not stop a step.
   * @param session - the session whose agent is running.
   * @param agentCtx - the agent's scoped context (`agent.ctx`).
   */
  private applyLeanSurface;
  private readonly denoisers;
  private readonly denoiseSegments;
  /** Single-slot memo for the forward prompt block, keyed `sessionId:turn`. */
  private forwardMemo;
  /** Resolved denoise knobs for a session (cheap; off is the default). */
  private denoiseConfig;
  /** The (lazily created) denoiser of one session; undefined when off. */
  private denoiserFor;
  /**
   * The forward board text for one segment prompt.
   *
   * Reads the anchor synchronously and memoises by `sessionId:turn`, so a turn
   * that splits into six segments costs one board walk and one identical block —
   * the segments of a turn must not disagree inside a prefix-cached prompt. Empty
   * string means "inject nothing", which is what every pre-0.21 prompt looked
   * like and what `buildDenoisePrompt` already handles.
   * @param session - the owning session.
   * @param turn - the segment's turn number (the cache key).
   * @returns the single-line expectation block, or ''.
   */
  private forwardPrompt;
  /**
   * Dispatch this turn's segments for one durable tool/result.
   *
   * The turn is read from the event's own `data.turn`; a segment already
   * offered in this turn is not re-offered (the denoiser dedupes by key, and
   * the per-turn list keeps `awaitTurn` able to name what is still missing).
   */
  private offerDenoiseSegments;
  /** One-line landing log for both the mechanical and the deferred path. */
  private reportTurnTailLanded;
  /** Release a session's denoise state (dispose: no dangling promises). */
  private releaseDenoise;
  private readonly sedimentOrchestrators;
  private readonly sedimentWatchers;
  private readonly sedimentCuts;
  /**
   * Breakpoint segment cards (plan cci-breakpoint-hot-compression, Phase 2).
   * Three per-session facts, all memory-only:
   *  - `segmentRegistry`: seqs a landed segment card already shadows (task_9);
   *  - `segmentCaches`: rendered-but-unapplied drafts, TTL + LRU (task_13);
   *  - `segmentPrecomputeAt`: last precompute clock, the 200ms throttle (B1).
   */
  private readonly segmentRegistry;
  private readonly segmentCaches;
  /** Knob signature each cache was built with (a settings change rebuilds it). */
  private readonly segmentCacheKeys;
  /** Sessions whose opt-in disk mirror was already merged into the cache. */
  private readonly segmentDiskHydrated;
  private readonly segmentPrecomputeAt;
  private readonly ptcAgingMemo;
  /**
   * Whether a turn-tail executor is actually running for this session.
   *
   * Plan cci-segment-denoise task_P1: the PTC exclusion gate used to be keyed
   * on `sediment.enabled` alone, but `sedimentTurnEnd` no longer first-returns
   * on that switch — mode selection moved into `resolveTurnTailMode`, so
   * `sediment.enabled=false` + `tailTrim.enabled=true` still runs an executor.
   * The gate must therefore be the SAME expression the executor seam uses,
   * never a second, divergent condition.
   */
  private turnTailExecutorActive;
  /**
   * PTC aging short-circuit (T3.10): when an omnibus runner is registered and
   * no direct write-family tool call is observed in the session, the regex
   * superseded predicate is blind (writes fold into run_code bodies) — the
   * rule-based aging branch is disabled for that session. Active only while a
   * turn-tail executor runs: with no executor the existing readState behavior
   * is byte-identical.
   *
   * task_P2: the memo key carries the resolved mode and the readState switch as
   * well as the event count, so flipping a switch or swapping the profile
   * inside a live session invalidates the cached verdict immediately.
   */
  private ptcAgingBlocked;
  /**
   * Sedimentation entry (plan cci-sedimentation-triage T3.6): whole-turn
   * replacement decided at `turn/end`, inside the quiet seam before the next
   * request derives. Disabled sessions exit at the settings gate with zero
   * downstream work; committed cards flush like any other surface write.
   */
  /**
   * Panel cut counter, seeded from disk on first read.
   *
   * The disk index (`cuts-<sid>.jsonl`) is the source of truth: an in-process
   * Map alone resets to zero on every host restart, which is exactly the
   * "panel says 1, disk says 2" drift. Seed once, then keep incrementing in
   * memory for the rest of the process.
   */
  private sedimentCutsFor;
  /**
   * Decision-index record for a turn the natural-turn gate skipped.
   *
   * Observation only: this is the ONE write a skipped turn may cause, and it
   * goes to the JSONL decision index (never to the session surface). `mode` is
   * resolved from the settings document the seam already read — the seam exits
   * before `activePolicy`, so this label is best-effort (the tail-trim policy
   * switch is not consulted); the skip reason is what matters for diagnosis.
   */
  private recordNonCompletedTurnSkip;
  /** Throttle for the precompute half: at most one pass per session per tick. */
  private static readonly SEGMENT_PRECOMPUTE_THROTTLE_MS;
  /**
   * Precompute segment-card drafts for the open turn (plan
   * cci-breakpoint-hot-compression, task_14).
   *
   * Writes NOTHING to the session: the only side effect is the draft cache, and
   * an expired / lost draft costs a recompute. Configuration is read first, so
   * `segmentPrecompute=false` costs one settings read per event and nothing
   * else — that is the zero-drift switch asserted by task_10.
   */
  private precomputeSegmentDraftsFor;
  /**
   * Apply cached segment drafts at a seam (plan cci-breakpoint-hot-compression,
   * task_16 `turn-end` / task_18 publication / task_19 accounting).
   *
   * Precompute rendered the text; THIS is the only place a segment card is
   * allowed to append. Every failure is fail-open: a refused draft is dropped
   * (or kept until its TTL) and the seam continues, because the whole-turn card
   * and the session log are unaffected by a missing segment card.
   *
   * @param session - the owning session (the only append door).
   * @param settings - resolved settings; `segmentApplyAt` decides the band.
   * @param events - whole session log (tail cost + original text).
   * @param seam - which band is calling; a mismatched band does nothing.
   * @returns seqs of the segment cards that landed (their shadowed seqs).
   */
  private applySegmentDrafts;
  /** The session's draft cache, rebuilt when the TTL / LRU knobs change. */
  private segmentCacheFor;
  private sedimentTurnEnd;
  /**
   * `pre-step` band of the segment cards (plan cci-breakpoint-hot-compression,
   * task_17): land cached drafts inside the exposure window so the current
   * turn's peak drops, behind the adaptive cost gate.
   *
   * The gate needs the last completed request's cache split; when that is not
   * derivable the answer is "no" — this band is an optimisation, and a wrong
   * guess is paid per request (spec B4).
   */
  private foldBreakpointSegments;
  /**
   * b (spec §B2, D1=b): fold superseded reads at the NEXT turn's open
   * pre-step with a `land()`-shaped `tool/result` content replacement.
   *
   * No stash is kept: every pass re-scans the log and the live surface through
   * the shared `superseded-read` noise rule, and folded stubs are excluded by
   * their prefix — a second pre-step or a restart appends nothing.
   */
  private foldSupersededReads;
  /**
   * Queue this turn for background digesting.
   *
   * The settings are noted even when the feature is off (the engine and the
   * commands read the same registry), then the turn is handed to the depth-1
   * scheduler. Every failure mode degrades to "no digest", which simply makes
   * the next compaction fall back to the Host summarizer.
   */
  private scheduleTurnDigest;
  /** Best-effort routed provider/model for `digestProviderKind: 'main'`. */
  private digestRoute;
  /** call-id → tool name/args map for turn-tail projections. */
  private turnTailCallInfo;
  /** Project this turn's surface events for the delta extractor (rich blocks flagged). */
  private projectTurnTailEvents;
  /** Whole-session projection + live surface for cross-turn noise selection. */
  private turnTailNoiseScan;
  /** Compaction probes for the A1b evasion check (open compaction / checkpoint cover). */
  private turnTailCompactionProbes;
  private sedimentOrchestratorFor;
  /**
   * T4.8 pairing footer: when a read-class result supersedes a live shallow
   * map of the same file, the reduced text carries the data-shaped reminder
   * (sibling ref + discard hint). Non-read calls, unparseable arguments, and
   * sessions without a live map all return undefined — zero side effects.
   */
  private shallowPairFooter;
  /**
   * TokenPilot-inspired A2: replace the compaction summary checkpoint node
   * with the same summary plus an Exact Sources locator block. Fails open:
   * any unresolved shape (no trace, no checkpoint node, already annotated)
   * leaves the summary untouched.
   */
  private attachSummaryLocator;
  /**
   * TokenPilot-inspired E1: sample oversized historical reads and ask the
   * auxiliary estimator whether their file state is still likely to be
   * referenced. Fire-and-forget: never awaited on the pruning chain, failures
   * back off exponentially per Session, verdicts only extend the rule-only
   * superseded classification.
   */
  private postflightEstimatorPass;
  /**
   * Advisory advisor pass at the turn boundary, strictly fire-and-forget.
   * Produces todolist-bound tail-task summaries, incremental relevance
   * scores, and a prefix-decay figure — all observational. Every short
   * circuit below (mode off, re-entry, cooldown, no task semantics, no
   * direct endpoint) returns without touching any state the pruning chain
   * reads, so the default configuration adds exactly zero behavior.
   */
  private postflightAdvisorPass;
  /**
   * 重进/重启会话的懒重建:首次观测某会话时,若账本尚无该会话条目,则按会话
   * 日志投影播种(当前生效毛节省 + 每次重读惩罚 + 原文配对键)。只做一次,
   * fail-open;同一进程内的实时增量随后在同一条目集合上继续。
   */
  private ensureSavingsProjection;
  /**
   * Monotonic per-session turn clock for advisory records. Bumped by the agent
   * loop payloads (`pre-step`); passes without a turn coordinate reuse the last
   * observed value.
   */
  private turnClock;
  /**
   * Advisory benefit-model hook — what the retired human-gated review pipeline
   * left behind. It is the IDENTITY on the landing path: every plan it is given
   * comes back unchanged, because a reduction must never block automatic
   * processing. The model's band is published as a `reduction-advice` audit and
   * snapshotted onto the advisor state for the read-only report route, so the
   * cache-accounting insight survives without a gate.
   */
  private adviseReplacements;
  private activePolicy;
  /**
   * Resolve the routed context window for this request (R1).
   *
   * Three layers, first hit wins: the host's durable `request/context` fold
   * (`routed`), a process-local last-known cache keyed by provider/model
   * (`last-known`), and a reverse scan of this session's own events
   * (`session-log`). `none` keeps the historical behaviour (fall back to the
   * preset) and is recorded in the audit so "history did not move" is
   * answerable. Synchronous by construction; DRSC is never consulted.
   */
  private contextWindowForRequest;
  private runRequestBoundary;
  /** Resolve historical-aging authority without accepting caller-supplied elevation. */
  private historyAllowed;
  /**
   * Match the compaction-basic pressure gate using public durable data. The
   * frozen Auto Compact deadline `D = floor(A x 0.875)` replaces the legacy
   * fixed 0.7 ratio once the standard-profile linkage resolved; without
   * linkage the 0.7 ratio is the documented fallback and reproduces the
   * previous behavior.
   */
  private capacityPressureActive;
  /** Emit one bounded, independently correlatable postflight cost diagnostic per completed attempt. */
  private logAdaptivePostflight;
  /** Decide one already-planned History batch from adjacent request-level facts only. */
  private adaptiveHistoryAllowed;
  /**
   * The adjacent-request facts behind one planned cut's cost interval, shared
   * by the Adaptive History band and the `pre-step` segment band (plan
   * cci-breakpoint-hot-compression, task_17). Both ask the same question — "is
   * this removal clearly worth the cache-miss re-prefill" — so the arithmetic
   * must not exist twice; each caller then applies its own band's decision.
   *
   * `unavailable` means the conservative bound cannot be derived from the last
   * completed request; every caller treats that as a refusal, never an
   * optimistic allowance.
   */
  private adaptiveCostInputs;
  private decisions;
  /**
   * TokenPilot-style skipReduction: recovery tool output is permanently exempt
   * from every reduction pass so retrieved content can never enter a
   * compress-restore-oscillation loop. A call-name match covers the built-in
   * recovery tool; the per-session set admits future recovery paths.
   */
  private isRecoveryExempt;
  /** Register a result seq as permanently exempt from further reduction. */
  private grantRecoveryExemption;
  private decideFreshStep;
  private snapshot;
  private planNative;
  /**
   * TokenPilot-inspired A1: replace a byte-identical repeat of an earlier
   * oversized tool result with a pointer to its first occurrence. The first
   * occurrence's hash is always recorded so later repeats can point at the
   * append-only original event even after the surface copy is reduced.
   */
  private planDedupe;
  private planFresh;
  private planAggregate;
  /** Preserve bounded diagnostic evidence whenever an all-text error is reduced. */
  private planErrorEvidence;
  private planHistoricalAging;
  private protectedHistoryResultSeqs;
  /** Select the newest completed tool calls and token tail for History-derived stages. */
  private protectedHistoryCandidateSeqs;
  /** Atomically replace at most one oldest safe completed tool-call group. */
  private landOldestTailTrimGroup;
  private reserveTailTrimBoundaryAttempt;
  private uniqueAppendRoot;
  private plan;
  private land;
  private landAll;
  private hasRecoveryTool;
  private auditHistoryEvaluation;
  private auditComponent;
  /** Emit the native-auto-compact audit for one summary manifest, once. */
  private emitNativeSummaryAudit;
  /**
   * 0.1.5 commits Native auto-compact by reopening the Session with a seed
   * log; seed events never reach the `session/event` firehose, so scan the
   * snapshot for summary manifests the live listener could not observe.
   */
  private scanForSeededNativeSummary;
  private auditFailure;
  private auditPublicationFailure;
  private warnExactUnavailable;
  private warnOnce;
}
//#endregion
export { AUTO_COMPACT_THRESHOLD_LIMITS, type AutoCompactSettings, COMPRESSION_PROFILES, CONTEXT_COMPRESSION_SETTINGS_NAMESPACE, type CodeSkeletonSettings, type CompactionTokenView, type CompressionPolicy, type CompressionProfile, type ContextCompressionSettings, ContextCompressionSettingsSchema, type CustomCompressionBudget, type CustomCompressionPolicy, CustomCompressionPolicySchema, type CustomCompressionPolicyV1, type CustomCompressionPolicyV2, type CustomCompressionPolicyV3, type CustomCompressionUnit, type CustomHistoryPolicy, type CustomPolicyResolutionOptions, type CustomPrefixPolicy, type CustomTailTrimPolicy, DEFAULTS, DEFAULT_CUSTOM_COMPRESSION_POLICY, type HistoryMode, type MeasuredTokenSurfaceNode, PRUNE_MARKER, type PruneResult, type PruneSessionOptions, type PruneStage, type PrunedEntry, type ToolResultPruneConfig, ToolResultPruner, ToolResultPruner as default, codePointLength, freshBelowTrigger, historicalPlaceholder, isCompressionProfile, isNaturallyEndedTurnEnd, isValidAutoCompactThresholdPercent, measureForCompaction, normalizeTerminalText, parseContextCompressionSettings, reduceFreshToolResult, resolveConfig, resolveCustomPolicy, resolvePolicy, turnEndReasonLabel, unwrapSettingsEntry, verifyReduction };