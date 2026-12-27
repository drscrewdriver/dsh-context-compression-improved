/**
 * Replay-safe, model-free context-compression selector for tool results.
 *
 * Standard profiles never rewrite ordinary Assistant prose. The only durable
 * replacements emitted here are content-only `tool/result` rewrites whose
 * full source remains in the append-only Session log.
 *
 * @module dsh-context-compression-improved-runtime
 */

import { Service } from '@deepseek-ai/cordis'
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
// dsh-llm 是 optional peer：official-clone profile 的模块图解析不到它，静态
// value import 在 ESM 链接期直接 ERR_MODULE_NOT_FOUND 拖死整个插件挂载（
// packed-install e2e seedSettings 实证，2026-10-16）。工厂语义极小且稳定
// （clone → brand id → deepFreeze），携带本地副本，与 0.9.3 SessionSeq 软取同族。
import { createUserMessage, freezeMessage } from './compat/llm-messages.ts'
import type { ContentBlock, ToolCallId, UserMessage } from '@deepseek-ai/dsh-llm'
// ≤0.1.1 宿主 loader 模块表的 dsh-session 没有 SessionSeq 运行时导出——静态
// named import 在 ESM 链接期即炸，loader entry（tool-result-pruner）mount 失败
// 连累整个 standard 预设（会话 resume 全挂，2026-10-08 五格 0.1.0/0.1.1 实证）。
// namespace 软取（链接零失败）+ 恒等回退：老线 session 事件 seq 本就是裸 number，
// 身份封印仅是新线防呆。CJS interop 形态（named 挂 default 下）一并兼容。
import * as dshSessionNamespace from '@deepseek-ai/dsh-session'
import type { SessionSeq as SessionSeqBrand } from '@deepseek-ai/dsh-session'
const dshSessionSoft = dshSessionNamespace as unknown as {
  SessionSeq?: (value: number) => SessionSeqBrand
  default?: { SessionSeq?: (value: number) => SessionSeqBrand }
}
const SessionSeqImpl =
  dshSessionSoft.SessionSeq ??
  dshSessionSoft.default?.SessionSeq ??
  ((value: number) => value as SessionSeqBrand)
const SessionSeq = SessionSeqImpl as (value: number) => SessionSeqBrand

// 0.1.7-rc.2 removed the shared 'plugin' source kind — each producer declares
// its own kind in its own module (official pattern: compaction's
// 'compact-checkpoint' in compaction/src/index.ts).
import type {} from '@deepseek-ai/dsh-llm/types'
declare module '@deepseek-ai/dsh-llm/types' {
  interface MessageSourceMap {
    'dsh-context-compression': { readonly kind: 'dsh-context-compression' }
  }
}
import type { Session, SessionEvent, ToolResultMessage } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-compaction'
import type {} from '@deepseek-ai/dsh-settings'
import type {
  CompactionTokenView,
  ObservedPromptUsage,
} from './runtime/measurement.ts'
import { measureForCompaction, officialRequestUsage } from './runtime/measurement.ts'
import { eventBySeq, sessionEvents } from './runtime/session-events.ts'
import { countExactCanonicalTextFields } from './runtime/token-count.ts'
import type {} from '@deepseek-ai/dsh-tools'
import {
  tailTrimMessage,
  tailTrimRef,
  tailTrimStub,
} from './runtime/tail-trim.ts'
import { installContextCompressionRetrieve } from './runtime/retrieve.ts'
import { installShallowTools, liveShallowFor } from './runtime/shallow-tools.ts'
import { buildShallowFooter } from './runtime/triage/shallow.ts'
import { SedimentOrchestrator } from './runtime/sediment.ts'
import {
  landTurnTail,
  planAndPublishTurnTail,
  planTurnTail,
  type TurnTailDeps,
  type TurnTailOutcome,
} from './runtime/turn-tail/index.ts'
import { denoiseConfigFromSettings, type DenoiseConfig } from './runtime/denoise/config.ts'
import { SegmentDenoiser } from './runtime/denoise/incremental.ts'
import { buildSegments, type TurnSegment } from './runtime/denoise/segment.ts'
import { appendSegmentTrace } from './runtime/denoise/segment-trace.ts'
import {
  createForwardPromptMemo,
  forwardSkipRecord,
  readForwardPlan,
  type ForwardPlan,
  type ForwardPromptMemo,
  type ForwardProvenance,
} from './runtime/forward/forward-plan.ts'
import { resolveTurnTailMode, turnTailExecutorActive } from './runtime/turn-tail/decide.ts'
import { projectNoiseEvents, type NoiseProjectionEvent, type NoiseScan } from './runtime/turn-tail/noise.ts'
import type { CompactionProbeEvent } from './runtime/turn-tail/decide.ts'
import { hasRichContentBlocks, richBlockFactsOf, visibleTextOf, type TurnDeltaEvent } from './runtime/turn-tail/delta.ts'
import { latestContextWindow, lastKnownWindow, rememberWindow, type ContextWindowSource, type ResolvedContextWindow } from './runtime/window-source.ts'
import type { SurfaceEvent } from './runtime/sediment-span.ts'
import { projectSurfaceEvent, publishTextOverSpan, resolveTrueSpan } from './runtime/sediment-publish.ts'
import { appendTurnTailDecision, type TurnTailDecision } from './runtime/turntail-index.ts'
import { FoldRouter, foldTier } from './runtime/fold-router.ts'
import { resolveFoldChannel } from './runtime/fold-route.ts'
import { SedimentFeedbackWatcher } from './runtime/sediment-guard.ts'
import { detectPtcMode, readStateBlind } from './runtime/sediment-guard.ts'
import { isWriteToolName } from './runtime/triage/masks.ts'
import { estimateTokens } from './runtime/sediment-card.ts'
import { RUNTIME_TOOL_NAMES } from './runtime/tool-names.ts'
import type { PrunerState } from './pruner/state.ts'
import { countOmittedLines, CAPACITY_PRESSURE_RATIO } from './pruner/tuning.ts'
import type { ToolCallInfo, SnapshotCandidate, PlannedReplacement, HistoryPlanOutcome } from './pruner/types.ts'
import {
  onlyTextBlock,
  onlyTextBlocks,
  countToolContent,
  sameProviderMeasurementKey,
  unavailableCount,
  recoveryMarker,
  summarize,
  emptyResult,
  pressureCost,
  nativePruneContent,
} from './pruner/content.ts'
import {
  hasOpenTurn,
  rootToolResultSeq,
  sourceRef as sourceRefFn,
  latestCompletedToolStep,
  routeAuditFact,
  tokenizerAuditFact,
  isError,
  historyOutcome,
} from './pruner/session.ts'
import { buildLocatorBlock, findCompactionTrace } from './runtime/tokenpilot/locator.ts'
import { clusterOmittedLines, isSupersededRead, toolCallPath } from './runtime/tokenpilot/read-state.ts'
import {
  Estimator,
  backoffCooldownMs,
  buildEstimatorSystemPrompt,
  buildEstimatorUserPrompt,
  isCoolingDown,
  parseEstimatorAnswerDetailed,
  type EstimatorFailures,
  type EstimatorSample,
} from './runtime/tokenpilot/estimator.ts'
import {
  adviseCandidates,
  DEFAULT_ADVICE_ALPHA,
  DEFAULT_ADVICE_HIGH_IMPACT_TOKENS,
} from './runtime/tokenpilot/benefit.ts'
import { SideChannel } from './runtime/tokenpilot/sidechannel.ts'
import {
  advisorCandidatePreview,
  collectTailText,
  collectTaskSemantics,
  runSessionAdvisorPass,
} from './runtime/tokenpilot/advisor.ts'
import { getAdvisorState } from './runtime/tokenpilot/advisor-state.ts'
import { observeContextUsage, setSedimentObservation } from './runtime/monitor.ts'
import { compressionMessageSource, viewToolResult } from './compat/tool-result.ts'

import {
  DedupeTable,
  dedupeHash,
  dedupePlaceholder,
  flattenPlainText,
} from './runtime/tokenpilot/dedup.ts'
import { getSavingsLedger } from './runtime/savings.ts'
import { checkNetGain } from './runtime/netgain.ts'
import { appendCut, countSedimentCuts } from './runtime/cut-index.ts'
import { recordSedimentSaving } from './runtime/sediment-ledger.ts'
import { claimFromLand, flushUsageOnDispose, reclaimFromTailTrim, scheduleUsageFlush, setStatsLivePathBusy } from './runtime/stats-sync.ts'
import { kickStatsBackfillOnDispose } from './runtime/stats-backfill.ts'
import { collectTurnMessages, type DigestEvent } from './runtime/digest/ingest.ts'
import {
  digestConfigFromSettings,
  isDigestPaused,
  noteSessionDigestConfig,
  noteSessionSediment,
  noteSessionTakeoverConfig,
  releaseSessionDigestConfig,
  releaseSessionTakeoverConfig,
  takeoverConfigFromSettings,
} from './runtime/digest/runtime.ts'
import { buildDigestAsk, releaseSessionDigests, scheduleTurnDigest } from './runtime/digest/scheduler.ts'
import { sampleIntegralBoundary } from './runtime/savings-integral.ts'
import { projectSessionSavings } from './runtime/savings-projection.ts'
import { deferOutsideAppend } from './runtime/append-defer.ts'
import { publishSupersededReadStub, selectSupersededReads } from './runtime/turn-tail/superseded-read-fold.ts'
import { createSegmentRegistry } from './runtime/breakpoint/registry.ts'
import { createDraftCache, type DraftCache } from './runtime/breakpoint/draft-cache.ts'
import { precomputeSegmentDrafts as runSegmentPrecompute } from './runtime/breakpoint/precompute.ts'
import type { SegmentCandidateOptions } from './runtime/breakpoint/candidates.ts'
import { segmentPreStepAllowed } from './runtime/breakpoint/cost-gate.ts'
import type { SegmentCardDraft } from './runtime/breakpoint/draft-cache.ts'
import { bumpSegmentCounter, clearSegmentCounters } from './runtime/breakpoint/stats.ts'
import { installLeanSurface, releaseLeanSurface, type LeanToolFace } from './runtime/lean/surface.ts'
import { noteSessionLeanView, releaseSessionLeanView, resolveLeanView } from './runtime/lean/active.ts'
import { appendDraftToDisk, readDraftsFromDisk } from './runtime/breakpoint/disk-cache.ts'

/** Loose read-only event face for sediment accounting (sessionEvents is opaque across generations). */
type LooseRecord = Record<string, unknown>
type LooseEvent = Readonly<Record<string, unknown>>

function looseEvents(session: Session): readonly LooseEvent[] {
  return sessionEvents(session) as unknown as readonly LooseEvent[]
}

function looseData(event: LooseEvent | undefined): LooseRecord | undefined {
  return event?.data as LooseRecord | undefined
}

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
export function isNaturallyEndedTurnEnd(event: LooseEvent | undefined): boolean {
  const reason = looseData(event)?.reason as LooseRecord | undefined
  return reason?.kind === 'completed'
}

/**
 * Observable label for one turn-end reason (decision-index `turnEndReason`).
 *
 * `aborted` carries a nested cause (`user` / `disposed` / …); the flat kind
 * alone would hide exactly the distinction the user asked to see, so aborted
 * renders as `aborted(user)`. Everything else is the bare kind.
 * @param event - the closing `turn/end` event (raw, unprojected).
 * @returns the kind, `aborted(<cause>)`, or `missing` when unreadable.
 */
export function turnEndReasonLabel(event: LooseEvent | undefined): string {
  const reason = looseData(event)?.reason as LooseRecord | undefined
  const kind = reason?.kind
  if (typeof kind !== 'string' || kind === '') return 'missing'
  if (kind !== 'aborted') return kind
  const cause = reason?.reason
  const detail = typeof cause === 'string'
    ? cause
    : (cause as LooseRecord | undefined)?.kind
  return typeof detail === 'string' && detail !== '' ? `aborted(${detail})` : 'aborted'
}

function looseContent(event: LooseEvent | undefined): readonly unknown[] {
  const data = looseData(event)
  const message = (data?.message ?? data) as LooseRecord | undefined
  const content = message?.content
  return Array.isArray(content) ? content : []
}

/** Flatten the visible text of any surface event for sediment accounting. */
function sedimentEventText(event: LooseEvent | undefined): string {
  return looseContent(event)
    .filter(block => {
      const record = block as LooseRecord | null
      return record !== null && record.type === 'text' && typeof record.text === 'string'
    })
    .map(block => (block as { text: string }).text)
    .join('\n')
}

/** Content array of a projected event (message.content, or content itself). */
function surfaceContent(data: LooseRecord | undefined): unknown {
  const message = (data?.message ?? data) as LooseRecord | undefined
  return message?.content
}

/** 节省统计配对键用原文(纯文本块才可配对;富内容返回 undefined)。 */
function originalTextForSavings(candidate: SnapshotCandidate): string | undefined {
  return flattenPlainText(viewToolResult(candidate.event.data.message).blocks as ContentBlock[])
}
import {
  charsForTokens,
  charsToTokens,
  codePointLength,
  CONTEXT_COMPRESSION_SETTINGS_NAMESPACE,
  ContextCompressionSettingsSchema,
  parseContextCompressionSettings,
  DEFAULTS,
  PRUNE_MARKER,
  resolveConfig,
  resolvePolicy,
} from './runtime/config.ts'
import {
  historicalPlaceholder,
  reduceFreshToolResult,
  verifyReduction,
} from './runtime/reducers.ts'
import type {
  CompressionPolicy,
  ContextCompressionSettings,
  HistoryMode,
  PrunedEntry,
  PruneResult,
  PruneSessionOptions,
  PruneStage,
  ToolResultPruneConfig,
} from './runtime/types.ts'
import { COMPRESSION_PROFILES } from './runtime/types.ts'
import {
  decideConservativeAdaptive,
  deriveAdaptiveTokenBounds,
} from './runtime/adaptive-cost.ts'
import {
  DEEPSEEK_OFFICIAL_PRICE_CATALOG_VERSION,
  priceOfficialDeepSeekUsage,
  resolveOfficialDeepSeekPrice,
} from './runtime/deepseek-official-pricing.ts'
import { emitCompressionAudit, sanitizeAuditMessage } from './runtime/audit.ts'
import { assertNever, deepFreeze } from './runtime/value.ts'
import type {
  CompressionAuditComponent,
  CompressionAuditEvaluationStatus,
} from './runtime/audit.ts'

export {
  codePointLength,
  CONTEXT_COMPRESSION_SETTINGS_NAMESPACE,
  ContextCompressionSettingsSchema,
  parseContextCompressionSettings,
  AUTO_COMPACT_THRESHOLD_LIMITS,
  DEFAULTS,
  isCompressionProfile,
  isValidAutoCompactThresholdPercent,
  PRUNE_MARKER,
  resolveConfig,
  resolvePolicy,
} from './runtime/config.ts'
export {
  CustomCompressionPolicySchema,
  DEFAULT_CUSTOM_COMPRESSION_POLICY,
  resolveCustomPolicy,
} from './runtime/custom-policy.ts'
export type { CustomPolicyResolutionOptions } from './runtime/custom-policy.ts'
export { historicalPlaceholder, normalizeTerminalText, reduceFreshToolResult, verifyReduction } from './runtime/reducers.ts'
export { measureForCompaction } from './runtime/measurement.ts'
export type {
  CompactionTokenView,
  MeasuredTokenSurfaceNode,
} from './runtime/measurement.ts'
export type {
  AutoCompactSettings,
  CodeSkeletonSettings,
  CompressionPolicy,
  CompressionProfile,
  CustomCompressionBudget,
  CustomCompressionPolicy,
  CustomCompressionUnit,
  CustomHistoryPolicy,
  CustomPrefixPolicy,
  CustomTailTrimPolicy,
  CustomCompressionPolicyV1,
  CustomCompressionPolicyV2,
  CustomCompressionPolicyV3,
  ContextCompressionSettings,
  HistoryMode,
  PrunedEntry,
  PruneResult,
  PruneSessionOptions,
  PruneStage,
  ToolResultPruneConfig,
} from './runtime/types.ts'

// Re-export the canonical profile list from the type module as a runtime value.
export { COMPRESSION_PROFILES } from './runtime/types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    toolResultPruner: ToolResultPruner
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
export function unwrapSettingsEntry(value: unknown): unknown {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return value
  const record = value as Record<string, unknown>
  if ('profile' in record) return value
  const inner = record.settings
  if (inner !== null && typeof inner === 'object' && !Array.isArray(inner)) return inner
  return value
}

/**
 * Resolve the lean tier's install-time prompt switches (plan F3/F5).
 *
 * Read once, exactly like {@link readSettingsDocument}: an unreadable or
 * malformed document falls back to today's behaviour (both sections registered,
 * PTC note present), because a composition-time read must never remove guidance
 * on a guess.
 * @param ctx - the context that owns the recovery tools.
 * @returns `promptFree` / `ptcNote` for both prompt registrations.
 */
function resolveLeanInstallOptions(ctx: Context): { readonly promptFree: boolean, readonly ptcNote: boolean } {
  try {
    const settingsHost = ctx.get('settings') as {
      describe?: () => Array<{ ns: unknown, value?: unknown }>
      get?: (ns: never) => unknown
    } | undefined
    const raw = (settingsHost?.describe?.().find(
      (entry) => String(entry.ns) === 'context-compression-improved-bundle',
    )?.value ?? settingsHost?.get?.(CONTEXT_COMPRESSION_SETTINGS_NAMESPACE as never)) as ContextCompressionSettings | undefined
    const document = unwrapSettingsEntry(raw) as ContextCompressionSettings | undefined
    const view = resolveLeanView(document?.sediment, document?.profile)
    return { promptFree: view.promptFree, ptcNote: !view.promptFree }
  } catch {
    return { promptFree: false, ptcNote: true }
  }
}

/**
 * Whether a fresh candidate is BELOW the fresh trigger. Uses the real token
 * count when an exact tokenizer is available (DeepSeek routes), and otherwise
 * falls back to the 4.0 chars/token estimate — byte-for-byte the pre-existing
 * behavior on routes without a bundled tokenizer (e.g. local Qwen).
 */
export function freshBelowTrigger(candidate: SnapshotCandidate, policy: CompressionPolicy): boolean {
  if (candidate.count.kind === 'exact-tokenizer') {
    return candidate.count.tokens <= policy.freshTriggerTokens
  }
  return candidate.characterPressure <= charsForTokens(policy.freshTriggerTokens)
}

/** Mixed deterministic selector behind the existing `ctx.toolResultPruner` seam. */
export class ToolResultPruner extends Service {
  static inject = ['tokenMeter']

  static Config: z<ToolResultPruneConfig> = z.object({
    profile: z.union([...COMPRESSION_PROFILES]).default(DEFAULTS.profile),
    headChars: z.number().step(1).min(0).default(DEFAULTS.headChars),
    tailChars: z.number().step(1).min(0).default(DEFAULTS.tailChars),
    nativeTriggerTokens: z.number().step(1).min(1).required(false),
    nativeTargetTokens: z.number().step(1).min(1).required(false),
    freshTriggerTokens: z.number().step(1).min(1).required(false),
    freshTargetTokens: z.number().step(1).min(1).required(false),
    aggregateTriggerTokens: z.number().step(1).min(1).required(false),
    aggregateTargetTokens: z.number().step(1).min(1).required(false),
    historyTriggerTokens: z.number().step(1).min(1).required(false),
    historyKeepRecentToolCalls: z.number().step(1).min(0).required(false),
    historyKeepRecentTokens: z.number().step(1).min(0).required(false),
    historyMinReclaimTokens: z.number().step(1).min(1).required(false),
    autoCompactThresholdPercent: z.number().step(1).min(50).max(90).required(false),
  })

  /** Consolidated per-session mutable state. */
  readonly state: PrunerState

  /** 0.1.5-specific: per-session sets of already-audited native summary seqs. */
  private readonly auditedNativeSummaries = new WeakMap<Session, Set<number>>()

  constructor(ctx: Context, config: ToolResultPruneConfig = {}) {
    super(ctx, 'toolResultPruner')
    ctx.inject(['tools', 'systemPrompt'], recoveryCtx => {
      // Lean tier (plan cci-breakpoint-hot-compression F3/F5): when the savings
      // tier is on, this plugin's two standing prompt sections and the 262-char
      // PTC note are fixed cost it exists to remove. Resolved once at install:
      // sections are static registrations, so a profile switch needs a reload.
      const lean = resolveLeanInstallOptions(recoveryCtx)
      installContextCompressionRetrieve(recoveryCtx, {}, lean)
      // Upgrade-discard pair primitives (plan cci-sedimentation-triage Phase 4.5).
      installShallowTools(recoveryCtx, lean)
    })
    this.state = {
      config: resolveConfig(config),
      sessionSettings: new WeakMap(),
      firstExposure: new WeakMap(),
      recoveryExemptions: new WeakMap(),
      dedupeTables: new WeakMap(),
      estimatorVerdicts: new WeakMap(),
      estimatorFailures: new WeakMap(),
      warnedFailures: new WeakMap(),
      postflightDiagnostics: new WeakMap(),
      activeRequestBoundaries: new WeakMap(),
      tailTrimBoundaryAttempts: new WeakMap(),
      policyResolutionAudits: new WeakMap(),
      turnClocks: new WeakMap(),
      estimatorRemainingTurns: new WeakMap(),
      advisorChannels: new WeakMap(),
      turnTailBaselines: new WeakMap(),
      projectedSavings: new WeakSet(),
      callsCache: new WeakMap(),
    }

    // 会话结束汇总(dsh-token-optimizer monitor 模式的同款体验):输出该会话的
    // 净节省/缓存命中率一行账。事件名探测式注册——老代际不发 session/disposed
    // 时监听器静默闲置,不构成任何行为差异。
    try {
      ;(ctx as unknown as { on: (name: string, handler: (session: Session) => void) => unknown }).on(
        'session/disposed',
        (session) => {
          try {
            // T9:dispose 是 usage 残量出口——取消在途 debounce、立即 flush 并
            // 标 source=live;老代际不发该事件时随写随刷路径不受影响。
            flushUsageOnDispose(session)
            // Per-turn digest: abort in-flight auxiliary work and forget the
            // session's queue/config; a disposed session must leave no dangling
            // promise behind (checklist: leak check).
            try {
              releaseSessionDigests(String(session.id))
              releaseSessionDigestConfig(String(session.id))
              releaseSessionTakeoverConfig(String(session.id))
              // Semantic denoise tier: abort in-flight calls, no dangling queue.
              this.releaseDenoise(session)
              // Breakpoint segment state is per-session memory: a disposed
              // session must leave no cache, registry entry or counter behind.
              this.segmentCaches.delete(String(session.id))
              this.segmentCacheKeys.delete(String(session.id))
              this.segmentPrecomputeAt.delete(String(session.id))
              this.segmentDiskHydrated.delete(String(session.id))
              this.segmentRegistry.clear(String(session.id))
              clearSegmentCounters(String(session.id))
              // Lean masking is scope-bound: a disposed session leaves none.
              releaseLeanSurface(session)
              releaseSessionLeanView(String(session.id))
            } catch {
              /* release is best-effort and never affects dispose */
            }
            // T21:dispose 后低频回填 kick(调度器内部节流,最多 10 分钟一次)。
            kickStatsBackfillOnDispose()
            const line = getSavingsLedger().sessionSummaryLine(String(session.id))
            if (line.includes('requests=0') === false || line.includes('net=0(exact)/0(est)') === false) {
              ctx.logger.info('context-compression session savings (%s): %s', String(session.id), line)
            }
          } catch {
            /* 汇总失败不影响 dispose */
          }
        },
      )
    } catch {
      /* 宿主不支持该事件名:静默 */
    }

    ctx.on('session/event', (session, event) => {
      this.scanForSeededNativeSummary(session)
      // Breakpoint segment cards, PRECOMPUTE half (plan
      // cci-breakpoint-hot-compression B1): a breakpoint appeared, so render
      // the card now and park the TEXT in the cache. Zero append by
      // construction — `runSegmentPrecompute` has no session handle, and the
      // apply half is a separate seam. Cost is one projection + pure card
      // assembly, throttled per session; failures are audited, never thrown.
      try {
        this.precomputeSegmentDraftsFor(session)
      } catch (error: unknown) {
        this.auditFailure(session, 'pressure', 'sediment', error)
      }
      // Semantic denoise tier (plan cci-segment-denoise Phase 4): a durable
      // tool/result means the atomic unit that produced it is complete, so the
      // segment can be denoised while the turn is still running. Zero-cost when
      // the switch is off (one frozen-settings read, no projection).
      if (event.type === 'tool/result') {
        try {
          this.offerDenoiseSegments(session, event)
        } catch (error: unknown) {
          this.auditFailure(session, 'pressure', 'sediment', error)
        }
      }
      if (event.type === 'compaction/summary') {
        this.emitNativeSummaryAudit(session, event.seq, event.data)
        return
      }
      if (event.type === 'compaction/end') {
        // TokenPilot-inspired A2: annotate the landed summary checkpoint with
        // an Exact Sources locator block. Strictly after compaction/end so no
        // open-compaction invariant ever observes the rewrite — and deferred
        // out of the append boundary: the rewrite is itself a surface write,
        // and 0.2.x rejects a re-entrant append from an observer.
        const compactionId = event.data.compactionId
        deferOutsideAppend(session, () => {
          try {
            this.attachSummaryLocator(session, compactionId)
          } catch (error: unknown) {
            this.auditFailure(session, 'pressure', 'summary-locator', error)
            ctx.logger.warn('context-compression summary locator failed open: %o', error)
          }
        }, (error: unknown) => {
          this.auditFailure(session, 'pressure', 'summary-locator', error)
          ctx.logger.warn('context-compression summary locator failed open: %o', error)
        })
      }
      if (event.type === 'turn/end') {
        // Sedimentation (plan cci-sedimentation-triage) + turn-tail. Both WRITE
        // the surface (noise stubs, the turn card) and both run from this
        // observer, i.e. INSIDE the `turn/end` publication boundary — where
        // 0.2.x rejects a re-entrant append. Run the pass on the next microtask
        // so the plan stays synchronous and the publish happens after the flag
        // clears (measured regression: 57k→3.2k card dropped with
        // `manifest-failed: session append cannot reenter…`).
        deferOutsideAppend(session, () => {
          try {
            this.sedimentTurnEnd(session)
          } catch (error: unknown) {
            this.auditFailure(session, 'pressure', 'sediment', error)
            ctx.logger.warn('context-compression sediment pass failed open: %o', error)
          }
        }, (error: unknown) => {
          this.auditFailure(session, 'pressure', 'sediment', error)
          ctx.logger.warn('context-compression sediment pass failed open: %o', error)
        })
      }
    })

    // This is the true first-exposure boundary available in the Harness:
    // the preceding step's results are already durable, the new step is open,
    // and the next model request has not yet derived its history.
    ctx.on('agent/pre-step', async ({ agent, signal, turn, step }, next) => {
      const boundary = {}
      this.state.activeRequestBoundaries.set(agent.session, boundary)
      try {
        if (!signal.aborted) {
          try {
            // Only the immediately preceding step can contain results that have
            // not yet been exposed. This freezes both REDUCE and KEEP decisions:
            // older original events are never reconsidered after a profile change.
            this.turnClock(agent.session, turn)
            this.runRequestBoundary(agent.session, turn, step - 1, signal)
            // b (spec §B2, D1=b): superseded-read folding moved out of the
            // closed turn/end seam into this open pre-step — the only seam
            // where a replacement tool/result is legal under v4 (#16) and keeps
            // the toolCallId pairing DeepSeek requires (#17).
            try {
              this.foldSupersededReads(agent.session)
            } catch (error: unknown) {
              this.auditFailure(agent.session, 'pressure', 'sediment', error)
              ctx.logger.warn('context-compression superseded-read fold failed open: %o', error)
            }
            // Breakpoint segment cards, `pre-step` band (plan
            // cci-breakpoint-hot-compression, task_17). AFTER the superseded-read
            // fold so both cuts see the same surface, and behind the adaptive
            // cost gate: this is the one band that can invalidate the provider's
            // prefix cache inside an open turn.
            try {
              this.foldBreakpointSegments(agent.session)
            } catch (error: unknown) {
              this.auditFailure(agent.session, 'pressure', 'sediment', error)
              ctx.logger.warn('context-compression segment pre-step failed open: %o', error)
            }
            // Lean tier: mask the configured low-frequency tools before the step
            // assembles the wire schemas (plan F4). Idempotent per session.
            this.applyLeanSurface(agent.session, agent.ctx)
          } catch (error: unknown) {
            this.auditFailure(agent.session, 'fresh', 'request-boundary', error)
            ctx.logger.warn('context-compression fresh pass failed open: %o', error)
          }
        }
        const outcome = await next()
        // BasicCompactionEngine's own pre-step may have just landed a Native
        // auto-compact summary (possibly through a seed-reopen that never
        // reaches the event firehose): scan once more after the step opens.
        this.scanForSeededNativeSummary(agent.session)
        return outcome
      } finally {
        if (this.state.activeRequestBoundaries.get(agent.session) === boundary) {
          this.state.activeRequestBoundaries.delete(agent.session)
        }
      }
    }, { prepend: true })

    ctx.on('agent/turn-stopping', ({ agent, turn, signal }) => {
      if (signal.aborted) return
      try {
        const step = latestCompletedToolStep(agent.session, turn)
        if (step !== undefined) this.runRequestBoundary(agent.session, turn, step, signal)
      } catch (error: unknown) {
        this.auditFailure(agent.session, 'fresh', 'terminal-pass', error)
        ctx.logger.warn('context-compression terminal pass failed open: %o', error)
      }
      // 压缩监控观测:每回合无条件记录上下文占用——面板占用条与
      // 灾难性遗忘区建议的数据源,与沉降门控解耦(门关也可观测)。
      try {
        observeContextUsage(
          String(agent.session.id),
          measureForCompaction(this.ctx, agent.session).totalTokens,
          this.contextWindowForRequest(agent.session).tokens,
        )
      } catch { /* 观测失败静默:面板显示陈旧/空态 */ }
      // 仪表口径:把当前 surface 存活 seq 交给账本,离开 surface 的压缩替换
      // 即从“当前生效毛节省”中回落(数字随压缩内容进出而涨落)。
      this.ensureSavingsProjection(agent.session)
      try {
        getSavingsLedger().observeActive(
          String(agent.session.id),
          new Set([...agent.session.surface.nodes].map(Number)),
        )
      } catch { /* 观测失败静默：维持上次口径 */ }
      // T3.11/T5.1：负反馈消费点——把账本增量交给会话级 watcher，
      // conservative 状态与沉降刀数写进监控观测位（面板 sediment 块）。
      try {
        const feedbackSessionId = String(agent.session.id)
        let watcher = this.sedimentWatchers.get(agent.session)
        if (watcher === undefined) {
          watcher = new SedimentFeedbackWatcher()
          this.sedimentWatchers.set(agent.session, watcher)
        }
        const mode = watcher.observe(getSavingsLedger().snapshot(feedbackSessionId))
        setSedimentObservation(feedbackSessionId, {
          conservative: mode.conservative,
          reason: mode.reason,
          cuts: this.sedimentCutsFor(feedbackSessionId),
        })
        if (mode.conservative) {
          this.warnOnce(agent.session, 'sediment:conservative', 'context-compression sediment feedback armed conservative mode: %s', mode.reason)
        }
      } catch { /* 观测失败静默：反馈环维持上次状态 */ }
      // TokenPilot-inspired E1: advisory estimator pass, strictly off the
      // synchronous chain. Verdicts only feed the next pressure pass.
      void this.postflightEstimatorPass(agent.session, signal).catch(() => undefined)
      // Advisory relevance advisor: statistics and suggestions only — its
      // summaries, scores, and decay figure never touch any decision path.
      // Strictly fire-and-forget, with its own backoff state.
      void this.postflightAdvisorPass(agent.session, turn, signal).catch(() => undefined)
    })
  }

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
  pruneContent(blocks: readonly ContentBlock[]): ContentBlock[] | null {
    return nativePruneContent(
      blocks,
      this.state.config.headChars + codePointLength(PRUNE_MARKER) + this.state.config.tailChars,
      this.state.config.headChars,
      this.state.config.tailChars,
    )
  }

  /**
   * Run one stable-surface pass. `fresh` is invoked before every request and
   * only reduces original oversized results. `pressure` is called by
   * compaction-basic and may additionally age old results at one high-water.
   * @param session - session whose current tool-result surface may be rewritten.
   * @param options - pass stage and optional completed-step coordinates.
   * @returns landed replacements and aggregate Unicode-code-point savings.
   */
  pruneSession(session: Session, options: PruneSessionOptions = {}): PruneResult {
    this.scanForSeededNativeSummary(session)
    const stage = options.stage ?? 'pressure'
    // External callers (compaction-basic) do not carry routed capacity; the
    // runtime resolves it itself so the frozen Auto Compact linkage and the
    // Custom percentage policy see one consistent context window.
    const resolvedWindow = this.contextWindowForRequest(session)
    const contextWindowTokens = options.contextWindowTokens ?? resolvedWindow.tokens
    const policy = this.activePolicy(session, contextWindowTokens, stage, resolvedWindow.source)
    if (policy === undefined) return emptyResult()
    const profile = policy.profile
    const view = measureForCompaction(this.ctx, session)
    if (stage === 'fresh') {
      // 前台优先:整个 fresh 压缩窗口置 busy,回填调度器在 chunk 间让路
      setStatsLivePathBusy(true)
      try {
        // 真实 usage 聚合(monitor 口径):官方 TokenMeter 的上一已完成请求,
        // 每 fresh 边界入账一次;pressure pass 读到同一 baseline,不重复计。
        const usage = officialRequestUsage(view)
        if (usage !== undefined) {
          getSavingsLedger().recordUsage(String(session.id), usage)
        }
        // T8:持久 usage 走事件日志 data.usage 按科目入账,一秒 debounce 合并扫描。
        scheduleUsageFlush(session)
        // T15:按 call 积分采样(fresh 边界 = recordUsage 同点)——存量净快照 +
        // 该次 usage 拆分,累计"按 N 次 call"的真节省;前向口径,失败静默不碰请求。
        try {
          const integralSessionId = String(session.id)
          sampleIntegralBoundary({
            sessionId: integralSessionId,
            session,
            net: getSavingsLedger().snapshot(integralSessionId).net,
            usage,
          })
        } catch { /* 采样失败静默:积分口径停更,不阻塞请求 */ }
        return this.decideFreshStep(session, options, policy, view)
      } finally {
        setStatsLivePathBusy(false)
      }
    }
    if (profile === 'off') return emptyResult()

    const landed: PrunedEntry[] = []
    if (policy.nativeToolResultEnabled) {
      const candidates = this.snapshot(session, view)
      const eligible = candidates.filter(candidate => !this.isRecoveryExempt(session, candidate))
      const exactUnavailable = eligible.some(candidate => candidate.count.kind !== 'exact-tokenizer')
      if (exactUnavailable) {
        this.warnExactUnavailable(session, view, 'native')
      }
      const planned = eligible
        .map(candidate => this.planNative(candidate, session, stage, policy, view))
        .filter((entry): entry is PlannedReplacement => entry !== null)
      landed.push(...this.landAll(session, this.adviseReplacements(session, policy, planned, 'history')))
      if (landed.length === 0) {
        const chars = eligible.map(candidate => candidate.characterPressure)
        this.auditComponent(session, policy, 'native-tool-result', 'pressure', 'skipped',
          chars.length === 0 ? 'no-tool-result-candidates'
            : Math.max(...chars) <= charsForTokens(policy.nativeTriggerTokens) ? 'at-or-below-trigger'
              : planned.length === 0 ? 'no-valid-reduction'
                : 'recovery-tool-unavailable', {
            measurementKind: 'characters',
            ...(chars.length === 0 ? {} : { currentTokens: charsToTokens(Math.max(...chars)) }),
            triggerTokens: policy.nativeTriggerTokens,
            targetTokens: policy.nativeTargetTokens,
          })
      }
      return summarize(landed)
    }

    let historyOutcome: HistoryPlanOutcome = { kind: 'planned', plans: [] }
    let historyAllowed = false
    if (policy.historyMode === 'adaptive') {
      historyOutcome = this.planHistoricalAging(session, policy, view)
      // Adaptive cost authority is meaningful only after the structural
      // planner has formed a real batch. A planning skip keeps its own reason
      // (for example exact-tokenizer-unavailable) and never becomes a false
      // adaptive-cost-rejected decision merely because it has zero plans.
      if (historyOutcome.kind === 'planned') {
        const capacityPressure = this.capacityPressureActive(session, view, policy)
        historyAllowed = this.adaptiveHistoryAllowed(
          session,
          view,
          historyOutcome.plans,
          capacityPressure,
        )
        if (historyAllowed) {
          landed.push(...this.landAll(session, this.adviseReplacements(session, policy, historyOutcome.plans, 'history')))
        }
      }
    } else {
      historyAllowed = this.historyAllowed(session, policy, view)
      if (historyAllowed) {
        historyOutcome = this.planHistoricalAging(session, policy, view)
        if (historyOutcome.kind === 'planned') {
          landed.push(...this.landAll(session, this.adviseReplacements(session, policy, historyOutcome.plans, 'history')))
        }
      }
    }
    if (!landed.some(entry => entry.stage === 'pressure')) {
      this.auditHistoryEvaluation(session, policy, view, historyAllowed, historyOutcome)
    }
    // Plan turntail-fix (task_3.6): the single-round fallback is the tail-trim
    // executor only when it is the SELECTED mode — an enabled tailTrim next to
    // an enabled sediment would otherwise land two knives on one seam.
    if (this.turnTailExecutorActive(session)
      && resolveTurnTailMode({
        ...this.activeSettings(session),
        tailTrim: { enabled: policy.tailTrim?.enabled === true },
      }).mode === 'tail-trim') {
      const tailView = measureForCompaction(this.ctx, session)
      this.landOldestTailTrimGroup(session, policy, tailView)
    } else {
      this.auditComponent(session, policy, 'tail-trim', 'pressure', 'disabled', 'profile-policy')
    }
    return summarize(landed)
  }

  private activeSettings(session: Session): ContextCompressionSettings {
    const frozen = this.state.sessionSettings.get(session)
    if (frozen !== undefined) return frozen
    // 0.1.7: the compression document rides the selector row's entry config as a
    // `.volatile()` field — read it through the settings service's describe()
    // mirror (keyed by the profile entry id). The legacy per-namespace get stays
    // as a fallback; both are undefined-safe and the caller handles absence.
    const settingsHost = this.ctx.get('settings') as {
      describe?: () => Array<{ ns: unknown; value?: unknown }>
      get?: (ns: never) => unknown
    } | undefined
    const settings = (settingsHost?.describe?.().find(
      (d) => String(d.ns) === 'context-compression-improved-bundle',
    )?.value
      ?? settingsHost?.get?.(CONTEXT_COMPRESSION_SETTINGS_NAMESPACE as never)) as ContextCompressionSettings | undefined
    const unwrapped = unwrapSettingsEntry(settings)
    let resolved: ContextCompressionSettings
    let settingsSource: 'host-settings' | 'plugin-config-fallback' = settings === undefined
      ? 'plugin-config-fallback'
      : 'host-settings'
    let autoCompactThresholdSource: 'generation-config' | 'host-settings' | 'schema-default'
      = settings === undefined ? 'schema-default' : 'host-settings'
    let settingsInvalidFallback: 'lossless-off' | undefined
    try {
      resolved = settings === undefined
        ? ContextCompressionSettingsSchema({ profile: this.state.config.profile } as never)
        // Validate the Host value BEFORE cloning: structuredClone normalizes
        // class/exotic prototypes to Object.prototype and would otherwise
        // erase the very boundary the parser is responsible for enforcing.
        : parseContextCompressionSettings(unwrapped as ContextCompressionSettings)
    } catch (error: unknown) {
      // A malformed persisted document must fail open LOSSLESSLY: freezing the
      // deployment default could silently re-enable lossy compression the
      // user never chose (for example a stored `off` plus an unknown key), so
      // the session freezes effectively off and keeps every original result.
      const reason = error instanceof Error ? error.message : String(error)
      this.auditFailure(session, 'pressure', 'policy-resolution', error)
      this.warnOnce(
        session,
        `settings-invalid:${reason}`,
        'context-compression froze this session effectively off because the stored settings document is invalid: %s',
        reason,
      )
      resolved = ContextCompressionSettingsSchema({ profile: 'off' } as never)
      settingsSource = 'plugin-config-fallback'
      autoCompactThresholdSource = 'schema-default'
      settingsInvalidFallback = 'lossless-off'
    }
    if (this.state.config.autoCompactThresholdPercent !== undefined) {
      // The preset overlay froze this generation's threshold into the
      // deployment config; it supersedes the live Host setting so Auto
      // Compact and micro compact can never split across two thresholds.
      resolved = {
        ...resolved,
        autoCompact: { thresholdPercent: this.state.config.autoCompactThresholdPercent },
      }
      autoCompactThresholdSource = 'generation-config'
    }
    // Freeze the lean view with the settings it came from (plan F2): the engine
    // resolves the runtime ratio band per session, never from a stale global.
    noteSessionLeanView(String(session.id), resolveLeanView(resolved.sediment, resolved.profile))
    const snapshot = deepFreeze(structuredClone(resolved))
    this.state.sessionSettings.set(session, snapshot)
    emitCompressionAudit(this.ctx.logger, {
      schemaVersion: 1,
      kind: 'policy-frozen',
      sessionId: String(session.id),
      settingsSource,
      autoCompactThresholdSource,
      ...settingsInvalidFallback === undefined ? {} : { settingsInvalidFallback },
      settings: snapshot,
      deploymentConfig: this.state.config,
    })
    return snapshot
  }

  /**
   * Apply the lean tier's tool masking to one session's agent scope (plan F4).
   *
   * Idempotent by construction (`installLeanSurface` keys on session + list), so
   * calling it every step costs one settings read and no Host work. Failures are
   * audited, never thrown: a tool-mask failure must not stop a step.
   * @param session - the session whose agent is running.
   * @param agentCtx - the agent's scoped context (`agent.ctx`).
   */
  private applyLeanSurface(session: Session, agentCtx: unknown): void {
    try {
      const settings = this.activeSettings(session)
      const view = resolveLeanView(settings.sediment, settings.profile)
      if (!view.active || view.deny.length === 0) return
      const tools = (agentCtx as { tools?: LeanToolFace } | undefined)?.tools
      if (tools === undefined) return
      installLeanSurface({
        session,
        tools,
        deny: view.deny,
        warn: (message: string): void => { this.ctx.logger.warn('%s', message) },
      })
    } catch (error: unknown) {
      this.auditFailure(session, 'pressure', 'sediment', error)
    }
  }

  // ── Semantic denoise tier (plan cci-segment-denoise) ──────────────────────
  private readonly denoisers = new Map<string, SegmentDenoiser>()
  private readonly denoiseSegments = new Map<string, TurnSegment[]>()
  /** Single-slot memo for the forward prompt block, keyed `sessionId:turn`. */
  private forwardMemo: ForwardPromptMemo | undefined

  /** Resolved denoise knobs for a session (cheap; off is the default). */
  private denoiseConfig(session: Session): DenoiseConfig {
    const doc = this.activeSettings(session)
    return denoiseConfigFromSettings(resolveFoldChannel(doc.sediment, doc.presetOptions))
  }

  /** The (lazily created) denoiser of one session; undefined when off. */
  private denoiserFor(session: Session, config: DenoiseConfig): SegmentDenoiser | undefined {
    if (!config.enabled) return undefined
    const id = String(session.id)
    const existing = this.denoisers.get(id)
    if (existing !== undefined) return existing
    const doc = this.activeSettings(session)
    // One LLM route: `llm-first` without a hand-written fold endpoint narrates
    // through the estimator channel (see runtime/fold-route.ts).
    const settings = resolveFoldChannel(doc.sediment, doc.presetOptions)
    const digestConfig = { ...digestConfigFromSettings(settings), providerKind: config.providerKind }
    const { ask, model } = buildDigestAsk(this.ctx, settings, digestConfig, this.digestRoute(session))
    const denoiser = new SegmentDenoiser({
      ...(ask === undefined ? {} : { ask }),
      model,
      concurrency: config.concurrency,
      timeoutMs: 12_000,
      // Plan cci-forward-task-reference task_3.1/5.5: the dead `upcoming` slot is
      // finally supplied, and every segment terminal state is traced to segments-<sid>.jsonl.
      upcoming: turn => this.forwardPrompt(session, turn),
      trace: entry => appendSegmentTrace({ ...entry, sessionId: id, ts: new Date().toISOString() }),
    })
    this.denoisers.set(id, denoiser)
    return denoiser
  }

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
  private forwardPrompt(session: Session, turn: number): string {
    // Same switch as the card path: `forwardEnabled: false` means no read, and
    // the memo is never created (a later turn that flips the switch back on
    // builds it then — the memo has no staleness contract of its own).
    if (this.activeSettings(session).sediment?.forwardEnabled === false) return ''
    this.forwardMemo ??= createForwardPromptMemo(sid => readForwardPlan(
      this.ctx as unknown as { get: (key: string) => unknown },
      sid,
    ))
    return this.forwardMemo.prompt(String(session.id), turn)
  }

  /**
   * Dispatch this turn's segments for one durable tool/result.
   *
   * The turn is read from the event's own `data.turn`; a segment already
   * offered in this turn is not re-offered (the denoiser dedupes by key, and
   * the per-turn list keeps `awaitTurn` able to name what is still missing).
   */
  private offerDenoiseSegments(session: Session, event: LooseEvent): void {
    const config = this.denoiseConfig(session)
    if (!config.enabled) return
    const turn = looseData(event)?.turn
    if (typeof turn !== 'number') return
    const denoiser = this.denoiserFor(session, config)
    if (denoiser === undefined) return
    const messages = collectTurnMessages(looseEvents(session) as unknown as readonly DigestEvent[], turn)
    if (messages.length === 0) return
    const segments = buildSegments(messages, turn, {
      maxTokens: config.chunkTokens,
      maxSegments: config.maxSegmentsPerTurn,
      reasoningTokens: config.reasoningTokens,
    })
    const id = String(session.id)
    const known = this.denoiseSegments.get(id) ?? []
    const knownKeys = new Set(known.map(segment => segment.key))
    const added = segments.filter(segment => !knownKeys.has(segment.key))
    if (added.length === 0) return
    this.denoiseSegments.set(id, [...known, ...added])
    for (const segment of added) denoiser.offer(segment)
  }

  /** One-line landing log for both the mechanical and the deferred path. */
  private reportTurnTailLanded(session: Session, turn: number, outcome: TurnTailOutcome): void {
    if (outcome.decision !== 'landed') return
    this.ctx.logger.info(
      'context-compression turn-tail landed (%s): turn %d mode=%s saved=%d tok noise=%d',
      String(session.id), turn, outcome.mode,
      (outcome.card?.sourceTokens ?? 0) - (outcome.card?.retainedTokens ?? 0),
      outcome.noise.tokens,
    )
  }

  /** Release a session's denoise state (dispose: no dangling promises). */
  private releaseDenoise(session: Session): void {
    const id = String(session.id)
    this.denoisers.get(id)?.release()
    this.denoisers.delete(id)
    this.denoiseSegments.delete(id)
  }

  private readonly sedimentOrchestrators = new WeakMap<Session, SedimentOrchestrator>()
  private readonly sedimentWatchers = new WeakMap<Session, SedimentFeedbackWatcher>()
  private readonly sedimentCuts = new Map<string, number>()
  /**
   * Breakpoint segment cards (plan cci-breakpoint-hot-compression, Phase 2).
   * Three per-session facts, all memory-only:
   *  - `segmentRegistry`: seqs a landed segment card already shadows (task_9);
   *  - `segmentCaches`: rendered-but-unapplied drafts, TTL + LRU (task_13);
   *  - `segmentPrecomputeAt`: last precompute clock, the 200ms throttle (B1).
   */
  private readonly segmentRegistry = createSegmentRegistry()
  private readonly segmentCaches = new Map<string, DraftCache>()
  /** Knob signature each cache was built with (a settings change rebuilds it). */
  private readonly segmentCacheKeys = new Map<string, string>()
  /** Sessions whose opt-in disk mirror was already merged into the cache. */
  private readonly segmentDiskHydrated = new Set<string>()
  private readonly segmentPrecomputeAt = new Map<string, number>()

  private readonly ptcAgingMemo = new WeakMap<
    Session,
    { events: number, mode: string, readState: boolean, blocked: boolean }
  >()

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
  private turnTailExecutorActive(session: Session): boolean {
    const policy = this.activePolicy(session)
    return turnTailExecutorActive({
      ...this.activeSettings(session),
      tailTrim: { enabled: policy?.tailTrim?.enabled === true },
    })
  }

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
  private ptcAgingBlocked(session: Session): boolean {
    if (!this.turnTailExecutorActive(session)) return false
    const policy = this.activePolicy(session)
    const readState = policy?.presetOptions?.readState === true
    const mode = resolveTurnTailMode({
      ...this.activeSettings(session),
      tailTrim: { enabled: policy?.tailTrim?.enabled === true },
    }).mode
    const events = looseEvents(session)
    const memo = this.ptcAgingMemo.get(session)
    if (memo !== undefined && memo.events === events.length && memo.mode === mode && memo.readState === readState) {
      return memo.blocked
    }
    let blocked = false
    const hasTool = (name: string): boolean => {
      try {
        return (this.ctx.get('tools') as { get?: (n: string) => unknown } | undefined)?.get?.(name) !== undefined
      } catch {
        return false
      }
    }
    if (detectPtcMode(hasTool)) {
      let observedCalls = 0
      let writeHits = 0
      for (const event of events) {
        if (event.type !== 'assistant/message') continue
        for (const raw of looseContent(event)) {
          const block = raw as LooseRecord | null
          if (block !== null && block.type === 'tool-call') {
            observedCalls += 1
            if (isWriteToolName(String(block.name ?? ''))) writeHits += 1
          }
        }
      }
      blocked = readStateBlind(true, writeHits, observedCalls)
    }
    this.ptcAgingMemo.set(session, { events: events.length, mode, readState, blocked })
    return blocked
  }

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
  private sedimentCutsFor(sessionId: string): number {
    const cached = this.sedimentCuts.get(sessionId)
    if (cached !== undefined) return cached
    const seeded = countSedimentCuts(sessionId)
    this.sedimentCuts.set(sessionId, seeded)
    return seeded
  }

  /**
   * Decision-index record for a turn the natural-turn gate skipped.
   *
   * Observation only: this is the ONE write a skipped turn may cause, and it
   * goes to the JSONL decision index (never to the session surface). `mode` is
   * resolved from the settings document the seam already read — the seam exits
   * before `activePolicy`, so this label is best-effort (the tail-trim policy
   * switch is not consulted); the skip reason is what matters for diagnosis.
   */
  private recordNonCompletedTurnSkip(
    session: Session,
    turn: number,
    settings: ContextCompressionSettings,
    turnEnd: LooseEvent | undefined,
  ): void {
    let mode: TurnTailDecision['mode']
    try {
      mode = resolveTurnTailMode(settings).mode
    } catch {
      // Observation must never fail the seam: an unreadable mode is just `off`.
      mode = 'off'
    }
    try {
      appendTurnTailDecision({
        ts: new Date().toISOString(),
        sessionId: String(session.id),
        turn,
        mode,
        decision: 'skipped',
        reason: 'non-completed-turn',
        tokensBefore: 0,
        tokensAfter: 0,
        errorLinesCount: 0,
        redundantCount: 0,
        noise: { hits: 0, tokens: 0, rules: [] },
        turnEndReason: turnEndReasonLabel(turnEnd),
      })
    } catch {
      // Index write failures are non-fatal by contract (see appendTurnTailDecision).
    }
  }

  /** Throttle for the precompute half: at most one pass per session per tick. */
  private static readonly SEGMENT_PRECOMPUTE_THROTTLE_MS = 200

  /**
   * Precompute segment-card drafts for the open turn (plan
   * cci-breakpoint-hot-compression, task_14).
   *
   * Writes NOTHING to the session: the only side effect is the draft cache, and
   * an expired / lost draft costs a recompute. Configuration is read first, so
   * `segmentPrecompute=false` costs one settings read per event and nothing
   * else — that is the zero-drift switch asserted by task_10.
   */
  private precomputeSegmentDraftsFor(session: Session): void {
    const settings = this.activeSettings(session)
    const sediment = settings.sediment
    if (sediment?.segmentPrecompute === false) return
    const now = Date.now()
    const sessionId = String(session.id)
    const last = this.segmentPrecomputeAt.get(sessionId)
    if (last !== undefined && now - last < ToolResultPruner.SEGMENT_PRECOMPUTE_THROTTLE_MS) return
    const events = looseEvents(session)
    let turn: number | undefined
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const candidate = events[index]
      if (candidate?.type !== 'turn/start') continue
      const value = looseData(candidate)?.turn
      if (typeof value === 'number') { turn = value; break }
    }
    const cache = this.segmentCacheFor(session, sediment?.segmentTtlMs, sediment?.segmentCacheMax)
    // Opt-in disk mirror (task_22): merge surviving drafts ONCE per session
    // before computing, so a restart-resumed long turn keeps what it rendered.
    if (sediment?.segmentDiskCache === true && !this.segmentDiskHydrated.has(sessionId)) {
      this.segmentDiskHydrated.add(sessionId)
      for (const draft of readDraftsFromDisk(sessionId, now, sediment?.segmentTtlMs ?? 1_800_000)) {
        cache.store(draft)
      }
    }
    if (turn === undefined) return
    this.segmentPrecomputeAt.set(sessionId, now)
    const callInfo = this.turnTailCallInfo(events)
    const options: SegmentCandidateOptions = {
      minTokens: sediment?.segmentMinTokens ?? 8_000,
      maxPerTurn: sediment?.segmentMaxPerTurn ?? 2,
      appliedSeqs: this.segmentRegistry.read(sessionId),
    }
    const result = runSegmentPrecompute({
      sessionId,
      turn,
      events: this.projectTurnTailEvents(events, turn, callInfo),
      seqs: [...session.surface.nodes].map(Number),
      snapshot: sessionEvents(session) as readonly unknown[],
      anchorKinds: sediment?.segmentAnchorKinds ?? ['failure', 'user', 'write', 'stub'],
      cache,
      now,
      options,
    })
    bumpSegmentCounter(sessionId, 'precomputed', result.drafts.length)
    if (sediment?.segmentDiskCache === true) {
      for (const draft of result.drafts) appendDraftToDisk(draft)
    }
  }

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
  private applySegmentDrafts(
    session: Session,
    settings: ContextCompressionSettings,
    events: readonly LooseEvent[],
    seam: 'turn-end' | 'pre-step',
    gate?: (draft: SegmentCardDraft) => { readonly allowed: boolean, readonly reason: string },
  ): readonly number[] {
    const sediment = settings.sediment
    const band = sediment?.segmentApplyAt ?? 'turn-end'
    if (band !== seam) return []
    const sessionId = String(session.id)
    const cache = this.segmentCaches.get(sessionId)
    if (cache === undefined) return []
    const live = cache.list(sessionId, Date.now())
    bumpSegmentCounter(sessionId, 'hit', live.length)
    if (live.length === 0) return []
    const surface = new Set([...session.surface.nodes].map(Number))
    const maxPerTurn = Math.max(0, sediment?.segmentMaxPerTurn ?? 2)
    const ratio = sediment?.rewriteGuardRatio ?? 3
    const landed: number[] = []
    for (const draft of live) {
      if (landed.length >= maxPerTurn * 2) break
      if (!draft.shadowedSeqs.every(seq => surface.has(seq))) {
        cache.remove(sessionId, draft.startSeq, draft.endSeq)
        bumpSegmentCounter(sessionId, 'expired')
        continue
      }
      const saving = draft.sourceTokens - draft.retainedTokens
      if (!(saving > 0)) {
        cache.remove(sessionId, draft.startSeq, draft.endSeq)
        continue
      }
      // Re-prefill cost: everything still on the surface AFTER the unit has to
      // be sent again at full price once the prefix changes (spec B4). The
      // rewrite guard compares the saving against that tail.
      let tailTokens = 0
      for (const event of events) {
        const seq = event.seq
        if (typeof seq !== 'number' || seq <= draft.endSeq || !surface.has(seq)) continue
        tailTokens += estimateTokens(sedimentEventText(event))
      }
      if (saving < tailTokens * ratio) continue
      // Band-specific cost gate (the `pre-step` band pays a cache-miss prefill;
      // the `turn-end` band has no gate because the prefix changes anyway).
      if (gate !== undefined) {
        const verdict = gate(draft)
        if (!verdict.allowed) {
          this.ctx.logger.debug?.('context-compression segment gate %s (%s)', verdict.reason, sessionId)
          continue
        }
      }
      const published = publishTextOverSpan(session as never, draft.text, draft.sourceTokens, {
        startSeq: draft.startSeq,
        endSeq: draft.endSeq,
        shadowedSeqs: [...draft.shadowedSeqs],
      })
      if (!published.ok || published.replacementSeq === undefined) {
        this.ctx.logger.debug?.('context-compression segment apply %s (%s)', published.reason, sessionId)
        continue
      }
      cache.remove(sessionId, draft.startSeq, draft.endSeq)
      this.segmentRegistry.register(sessionId, draft.shadowedSeqs)
      this.segmentRegistry.register(sessionId, [published.replacementSeq])
      bumpSegmentCounter(sessionId, 'applied')
      landed.push(draft.startSeq, draft.endSeq)
      const originalText = draft.shadowedSeqs
        .map(seq => sedimentEventText(eventBySeq(events, seq)))
        .filter(text => text !== '')
        .join('\n')
      getSavingsLedger().recordSaving({
        sessionId,
        component: 'sediment',
        tokensBefore: draft.sourceTokens,
        tokensAfter: draft.retainedTokens,
        basis: 'characters',
        sourceSeq: draft.startSeq,
        replacementSeq: published.replacementSeq,
        originalText,
      })
      claimFromLand({
        sessionId,
        component: 'sediment',
        tokensBefore: draft.sourceTokens,
        tokensAfter: draft.retainedTokens,
        basis: 'characters',
        replacementSeq: published.replacementSeq,
      })
      appendCut({
        ts: new Date().toISOString(),
        sessionId,
        strategy: 'segment-early',
        component: 'sediment',
        eventSeqs: [...draft.shadowedSeqs],
        tokensBefore: draft.sourceTokens,
        tokensAfter: draft.retainedTokens,
        netGain: saving,
        cacheRecomputeEst: tailTokens,
        cardRef: `session://${sessionId}/event/${published.replacementSeq}`,
        profile: settings.profile,
      })
      emitCompressionAudit(this.ctx.logger, {
        schemaVersion: 1,
        kind: 'rewrite',
        sessionId,
        profile: settings.profile,
        component: 'segment-card',
        stage: 'pressure',
        reducer: 'mechanical-segment-card',
        manifestEventType: 'compaction/prune',
        manifestSeq: published.manifestSeq ?? draft.startSeq,
        replacementSeq: published.replacementSeq,
        sourceSeqs: [...draft.shadowedSeqs],
        tokensBefore: draft.sourceTokens,
        tokensAfter: draft.retainedTokens,
        tokensRemoved: saving,
        measurementBasis: 'characters',
        tokenizerId: 'characters',
        tokenizerRevision: 'chars-per-token-4.0',
      })
    }
    return landed
  }

  /** The session's draft cache, rebuilt when the TTL / LRU knobs change. */
  private segmentCacheFor(
    session: Session,
    ttlMs: number | undefined,
    max: number | undefined,
  ): DraftCache {
    const sessionId = String(session.id)
    const key = `${String(ttlMs ?? '')}/${String(max ?? '')}`
    const cached = this.segmentCaches.get(sessionId)
    // A settings change mid-turn must not keep serving drafts rendered under
    // the old TTL / bound: the signature mismatch rebuilds (and drops) them.
    if (cached !== undefined && this.segmentCacheKeys.get(sessionId) === key) return cached
    const cache = createDraftCache({
      ...(ttlMs === undefined ? {} : { ttlMs }),
      ...(max === undefined ? {} : { max }),
    })
    this.segmentCaches.set(sessionId, cache)
    this.segmentCacheKeys.set(sessionId, key)
    return cache
  }

  private sedimentTurnEnd(session: Session): void {
    // Plan turntail-fix: ONE seam, two independent executors.
    //   B 噪声折叠——每次 turn/end 都跑,与三个开关和 450k 门无关(spec B6);
    //   A turn 尾卡——由 resolveTurnTailMode + 窗口门统一判定(spec A3/A4)。
    // The old `sediment.enabled` first-return is gone: mode selection now lives
    // in the executor, and a disabled card must still fold accumulated noise.
    const settings = this.activeSettings(session)
    const events = looseEvents(session)
    let turn: number | undefined
    let lastTurnEnd: LooseEvent | undefined
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const candidate = events[index]
      if (candidate?.type === 'turn/end') {
        const value = looseData(candidate)?.turn
        if (typeof value === 'number') { turn = value; lastTurnEnd = candidate; break }
      }
    }
    if (turn === undefined) return
    // Natural-turn gate (plan cci-sediment-natural-turn-gate): ONLY a completed
    // turn may sediment. Manual stops and dsh-input-traffic forced stops both
    // arrive as `aborted(user)`, and errors / interruptions / max-tokens are
    // unfinished work too; folding their tail would discard context the next
    // step still needs. Gate at the ENTRY so both executors (A card + B noise)
    // skip together, before any measurement, projection or append. The skip is
    // recorded in the decision index so "why did nothing happen" stays
    // answerable; no surface event is written and the tail keeps its text.
    if (!isNaturallyEndedTurnEnd(lastTurnEnd)) {
      this.recordNonCompletedTurnSkip(session, turn, settings, lastTurnEnd)
      return
    }
    const policy = this.activePolicy(session)
    const thresholdPercent = settings.autoCompact.thresholdPercent
    const contextWindow = policy?.autoCompactTokens !== undefined && thresholdPercent > 0
      ? Math.round(policy.autoCompactTokens / (thresholdPercent / 100))
      : this.contextWindowForRequest(session).tokens
    const view = measureForCompaction(this.ctx, session)
    const callInfo = this.turnTailCallInfo(events)
    const sediment = settings.sediment
    // Forward view of the progress board (plan cci-forward-task-reference
    // task_2.3): a synchronous read of an OPTIONAL plugin, so it must never
    // throw and must not change the card when it yields nothing. The skip reason
    // travels with it so the index can answer "why no 后续任务 段".
    // `sediment.forwardEnabled` (default true) is the cci-side switch: off means
    // the read never happens, and the index records `disabled` instead of a
    // reason that would misattribute the absence to the provider.
    let forward: ForwardPlan | null
    let forwardSkipped: ForwardProvenance | undefined
    if (sediment?.forwardEnabled === false) {
      forward = null
      forwardSkipped = forwardSkipRecord('disabled')
    } else {
      try {
        forward = readForwardPlan(
          this.ctx as unknown as { get: (key: string) => unknown },
          String(session.id),
          (reason) => { forwardSkipped = forwardSkipRecord(reason) },
        )
      } catch {
        forward = null
      }
    }
    // Segment cards first (plan cci-breakpoint-hot-compression, task_16): the
    // drafts were rendered while the turn was open, so landing them here is
    // pure assembly. They MUST land before the whole-turn card is planned, or
    // that card would canonize a span the segment cards then overwrite.
    let segmentSeqs: readonly number[] = []
    try {
      this.applySegmentDrafts(session, settings, events, 'turn-end')
      segmentSeqs = [...this.segmentRegistry.read(String(session.id))]
    } catch (error: unknown) {
      this.auditFailure(session, 'pressure', 'sediment', error)
    }
    // The deps object is built ONCE and shared by the synchronous plan/land and
    // by the deferred semantic landing, so a card can never be published from a
    // different projection than the one it was planned from.
    const deps: TurnTailDeps = {
      // tailTrim rides the resolved POLICY (per-profile), not the settings
      // document: mirror it into the settings view so mode selection sees it.
      settings: { ...settings, tailTrim: { enabled: policy?.tailTrim?.enabled === true } },
      ...segmentSeqs.length === 0 ? {} : { segmentSeqs },
      projectedEvents: this.projectTurnTailEvents(events, turn, callInfo),
      scan: this.turnTailNoiseScan(session, events, callInfo),
      compactionProbes: this.turnTailCompactionProbes(events),
      liveTokens: view.totalTokens,
      baselineTokens: this.state.turnTailBaselines.get(session) ?? 0,
      contextWindow,
      noise: {
        progressNotice: sediment?.noiseProgressNotice !== false,
        // turn/end seam has no open turn: folding a tool/result here is unsafe
        // in both shapes (#16 tool/result outside an open turn, #17 text card
        // breaking pairing). The fold now runs at the next open pre-step
        // (spec §B2, foldSupersededReads).
        supersededRead: hasOpenTurn(session),
        keepRecent: sediment?.noiseKeepRecentNotices ?? 1,
        // History-injection cleanup (plan cci-breakpoint-hot-compression §三):
        // the runtime snapshot is folded by default (older copies only), the
        // board injection stays raw until the board anchor ships.
        runtimeContext: sediment?.noiseRuntimeContext !== false,
        keepRecentRuntimeContext: sediment?.noiseKeepRecentRuntimeContext ?? 1,
        progressBoard: sediment?.noiseProgressBoard === true,
        keepRecentProgressBoard: 1,
      },
      rewriteGuardRatio: sediment?.rewriteGuardRatio ?? 3,
      ...(forward === null ? (forwardSkipped === undefined ? {} : { forwardSkipped }) : { forward }),
      record: entry => appendTurnTailDecision(entry),
      onLanded: (savedTokens, card, replacementSeq) => {
        this.sedimentCuts.set(String(session.id), this.sedimentCutsFor(String(session.id)) + 1)
        this.state.turnTailBaselines.set(session, view.totalTokens)
        const shadowed = [...new Set([card.startSeq, card.endSeq])].filter(seq => seq > 0)
        const originalText = shadowed
          .map(seq => sedimentEventText(eventBySeq(events, seq)))
          .filter(text => text !== '')
          .join('\n')
        // Always book the saving: `originalText` is an optional recall-pairing
        // key, not a precondition (85 landings were silently dropped by the old
        // `if (originalText !== '')` gate).
        recordSedimentSaving({
          sessionId: String(session.id),
          tokensBefore: card.sourceTokens,
          tokensAfter: card.retainedTokens,
          sourceSeq: card.startSeq,
          ...(replacementSeq === undefined ? {} : { replacementSeq }),
          originalText,
        })
        // stats.sqlite live claim: the ledger is in-memory only, so the durable
        // statistics row must be claimed at the same landing point (fail-open
        // inside stats-sync: a missing store or a write error never blocks).
        if (replacementSeq !== undefined) {
          claimFromLand({
            sessionId: String(session.id),
            component: 'sediment',
            tokensBefore: card.sourceTokens,
            tokensAfter: card.retainedTokens,
            basis: 'characters',
            replacementSeq,
          })
        }
        appendCut({
          ts: new Date().toISOString(),
          sessionId: String(session.id),
          strategy: 'big-knife',
          component: 'sediment',
          eventSeqs: shadowed,
          tokensBefore: card.sourceTokens,
          tokensAfter: card.retainedTokens,
          netGain: savedTokens,
          cacheRecomputeEst: 0,
          cardRef: `session://${String(session.id)}/event/${card.startSeq}`,
          profile: settings.profile,
        })
        try {
          void (this.ctx as { sessions?: { flush?: (s: Session) => unknown } }).sessions?.flush?.(session)
        } catch {
          /* flush failure leaves the card durable in the event log; next flush picks it up */
        }
      },
      warn: (reason: string, error: unknown) => {
        this.ctx.logger.debug?.('context-compression turn-tail %s (%s)', reason, String(session.id))
        if (error !== undefined) this.auditFailure(session, 'pressure', 'sediment', error)
      },
    }
    const denoiseConfig = this.denoiseConfig(session)
    const denoiser = denoiseConfig.enabled ? this.denoiserFor(session, denoiseConfig) : undefined
    const expected = denoiseConfig.enabled ? (this.denoiseSegments.get(String(session.id)) ?? []) : []
    let outcome: TurnTailOutcome
    if (denoiser === undefined || expected.length === 0) {
      // Mechanical path (and the switch-off path): synchronous, byte-identical.
      outcome = planAndPublishTurnTail(session as never, turn, deps as never)
    } else {
      // Semantic path: plan synchronously (bounded, no model wait), then land
      // the SAME plan from the deferred task once the residual segments
      // resolved or the tail budget expired (spec §需求 2). `turn/end` itself
      // never waits on a model.
      const plan = planTurnTail(session as never, turn, deps as never)
      outcome = { decision: 'skipped', reason: 'deferred-denoise', mode: plan.outcome.mode, noise: plan.outcome.noise }
      deferOutsideAppend(session, () => {
        void (async () => {
          try {
            const awaited = await denoiser.awaitTurn(turn, denoiseConfig.tailWaitMs, expected)
            const semantics = awaited.lines.join('\n')
            const semanticDeps = {
              ...deps,
              ...(semantics.trim() === '' ? {} : { semantics }),
              denoiseStats: {
                semanticMs: awaited.semanticMs,
                waitedMs: awaited.waitedMs,
                failedSegments: awaited.failed,
              },
            }
            const semanticPlan = semantics.trim() === ''
              ? plan
              : planTurnTail(session as never, turn, semanticDeps as never)
            const landed = landTurnTail(session as never, semanticPlan, semanticDeps as never)
            this.reportTurnTailLanded(session, turn, landed)
          } catch (error: unknown) {
            this.auditFailure(session, 'pressure', 'sediment', error)
          } finally {
            this.denoiseSegments.delete(String(session.id))
          }
        })()
      }, (error: unknown) => {
        this.auditFailure(session, 'pressure', 'sediment', error)
      })
    }
    this.reportTurnTailLanded(session, turn, outcome)
    // Per-turn digest (plan turntail-compaction-takeover Phase 5): queued AFTER
    // the synchronous turn-tail work, fire-and-forget, so `turn/end` never waits
    // on an auxiliary model. With the master switch off this is two memory reads.
    this.scheduleTurnDigest(session, turn, settings, events)
  }

  /**
   * `pre-step` band of the segment cards (plan cci-breakpoint-hot-compression,
   * task_17): land cached drafts inside the exposure window so the current
   * turn's peak drops, behind the adaptive cost gate.
   *
   * The gate needs the last completed request's cache split; when that is not
   * derivable the answer is "no" — this band is an optimisation, and a wrong
   * guess is paid per request (spec B4).
   */
  private foldBreakpointSegments(session: Session): void {
    if (!hasOpenTurn(session)) return
    const settings = this.activeSettings(session)
    if ((settings.sediment?.segmentApplyAt ?? 'turn-end') !== 'pre-step') return
    const cache = this.segmentCaches.get(String(session.id))
    if (cache === undefined || cache.size(String(session.id)) === 0) return
    const events = looseEvents(session)
    const view = measureForCompaction(this.ctx, session)
    const policy = this.activePolicy(session)
    const capacityPressure = policy === undefined
      ? false
      : this.capacityPressureActive(session, view, policy)
    const gate = (draft: SegmentCardDraft): { readonly allowed: boolean, readonly reason: string } => {
      const saving = draft.sourceTokens - draft.retainedTokens
      const inputs = this.adaptiveCostInputs(session, view, saving, draft.startSeq)
      if (inputs.kind === 'unavailable') return { allowed: false, reason: inputs.reason }
      return segmentPreStepAllowed({
        saving,
        bounds: inputs.bounds,
        capacityPressure,
        inputCacheHitRate: inputs.hit,
        inputCacheMissRate: inputs.miss,
        observedCacheReadTokens: inputs.observedCacheReadTokens,
      })
    }
    this.applySegmentDrafts(session, settings, events, 'pre-step', gate)
  }

  /**
   * b (spec §B2, D1=b): fold superseded reads at the NEXT turn's open
   * pre-step with a `land()`-shaped `tool/result` content replacement.
   *
   * No stash is kept: every pass re-scans the log and the live surface through
   * the shared `superseded-read` noise rule, and folded stubs are excluded by
   * their prefix — a second pre-step or a restart appends nothing.
   */
  private foldSupersededReads(session: Session): void {
    if (!hasOpenTurn(session)) return
    const events = looseEvents(session)
    if (events.length === 0) return
    const callInfo = this.turnTailCallInfo(events)
    const scan = this.turnTailNoiseScan(session, events, callInfo)
    const selection = selectSupersededReads(scan)
    if (selection.seqs.length === 0) return
    const bySeq = new Map<number, LooseEvent>()
    for (const event of events) {
      if (typeof event.seq === 'number') bySeq.set(event.seq, event)
    }
    const sessionId = String(session.id)
    const profile = this.activeSettings(session).profile
    let folded = 0
    for (const seq of selection.seqs) {
      const event = bySeq.get(seq)
      const data = looseData(event)
      if (event === undefined || data === undefined || typeof data.message !== 'object' || data.message === null) continue
      const originalText = sedimentEventText(event)
      const tokensBefore = estimateTokens(originalText)
      const published = publishSupersededReadStub(session as never, { seq, data } as never, tokensBefore)
      if (!published.ok || published.replacementSeq === undefined) {
        this.ctx.logger.debug?.('context-compression superseded-read fold %s (%s)', published.reason, sessionId)
        continue
      }
      folded += 1
      getSavingsLedger().recordSaving({
        sessionId,
        component: 'sediment',
        tokensBefore: published.tokensBefore,
        tokensAfter: published.tokensAfter,
        basis: 'characters',
        sourceSeq: seq,
        replacementSeq: published.replacementSeq,
        originalText,
      })
      claimFromLand({
        sessionId,
        component: 'sediment',
        tokensBefore: published.tokensBefore,
        tokensAfter: published.tokensAfter,
        basis: 'characters',
        replacementSeq: published.replacementSeq,
      })
      appendCut({
        ts: new Date().toISOString(),
        sessionId,
        strategy: 'small-knife',
        component: 'sediment',
        eventSeqs: [seq],
        tokensBefore: published.tokensBefore,
        tokensAfter: published.tokensAfter,
        netGain: published.tokensBefore - published.tokensAfter,
        cacheRecomputeEst: 0,
        cardRef: `session://${sessionId}/event/${seq}`,
        profile,
      })
    }
    if (folded > 0) {
      try {
        void (this.ctx as { sessions?: { flush?: (s: Session) => unknown } }).sessions?.flush?.(session)
      } catch { /* durable in the event log; next flush picks it up */ }
    }
  }

  /**
   * Queue this turn for background digesting.
   *
   * The settings are noted even when the feature is off (the engine and the
   * commands read the same registry), then the turn is handed to the depth-1
   * scheduler. Every failure mode degrades to "no digest", which simply makes
   * the next compaction fall back to the Host summarizer.
   */
  private scheduleTurnDigest(
    session: Session,
    turn: number,
    settings: ContextCompressionSettings,
    events: readonly LooseEvent[],
  ): void {
    const sessionId = String(session.id)
    // The commands read the digest route out of this registry, so the resolved
    // fold view is what gets noted — otherwise the `digest` command would keep
    // reporting `rule-only` for a session whose narrative runs on the estimator.
    const foldView = resolveFoldChannel(settings.sediment, settings.presetOptions)
    const config = digestConfigFromSettings(foldView)
    noteSessionDigestConfig(sessionId, config)
    // The takeover policy is frozen at the same instant as the digest knobs:
    // a `turn/end` that changes `compactTakeover` must not half-apply, and the
    // engine (which runs outside this instance) reads it from the registry.
    noteSessionTakeoverConfig(sessionId, takeoverConfigFromSettings(foldView))
    noteSessionSediment(sessionId, foldView)
    if (!config.enabled || isDigestPaused(sessionId)) return
    let messages: ReturnType<typeof collectTurnMessages>
    try {
      messages = collectTurnMessages(events as unknown as readonly DigestEvent[], turn)
    } catch {
      return
    }
    if (messages.length === 0) return
    const { ask, model } = buildDigestAsk(this.ctx, foldView, config, this.digestRoute(session))
    scheduleTurnDigest({
      sessionId,
      turn,
      messages,
      config,
      ...(ask === undefined ? {} : { ask }),
      model,
    })
  }

  /** Best-effort routed provider/model for `digestProviderKind: 'main'`. */
  private digestRoute(session: Session): { readonly provider?: string, readonly model?: string } | undefined {
    try {
      const header = (session as unknown as { requestHeader?: () => unknown }).requestHeader?.()
      if (typeof header !== 'object' || header === null) return undefined
      const record = header as Record<string, unknown>
      const provider = typeof record.provider === 'string' ? record.provider : undefined
      const model = typeof record.model === 'string' ? record.model : undefined
      if (provider === undefined && model === undefined) return undefined
      return { ...(provider === undefined ? {} : { provider }), ...(model === undefined ? {} : { model }) }
    } catch {
      return undefined
    }
  }

  /** call-id → tool name/args map for turn-tail projections. */
  private turnTailCallInfo(
    events: readonly LooseEvent[],
  ): (callId: string | undefined) => { name: string; argsJson: string } | undefined {
    const map = new Map<string, { name: string; argsJson: string }>()
    for (const event of events) {
      if (event.type !== 'assistant/message') continue
      for (const raw of looseContent(event)) {
        const block = raw as LooseRecord | null
        if (block === null || block.type !== 'tool-call' || typeof block.id !== 'string') continue
        map.set(block.id, {
          name: String(block.name ?? 'tool'),
          argsJson: typeof block.arguments === 'string' ? block.arguments : JSON.stringify(block.arguments ?? {}),
        })
      }
    }
    return (callId: string | undefined) => (callId === undefined ? undefined : map.get(callId))
  }

  /** Project this turn's surface events for the delta extractor (rich blocks flagged). */
  private projectTurnTailEvents(
    events: readonly LooseEvent[],
    turn: number,
    callInfo: (callId: string | undefined) => { name: string; argsJson: string } | undefined,
  ): TurnDeltaEvent[] {
    const out: TurnDeltaEvent[] = []
    for (const event of events) {
      const type = event.type as string
      const seq = event.seq
      if (typeof seq !== 'number') continue
      const data = looseData(event)
      if (type !== 'turn/end' && data?.turn !== turn) continue
      const callId = (data?.message as LooseRecord | undefined)?.toolCallId
      const projected: SurfaceEvent | null = projectSurfaceEvent(
        seq,
        { type, ...(data === undefined ? {} : { data: data as never }) },
        callInfo(typeof callId === 'string' ? callId : undefined),
      )
      if (projected === null) continue
      const content = surfaceContent(data)
      const source = data?.source as { readonly kind?: unknown, readonly rpcId?: unknown } | undefined
      out.push({
        ...projected,
        // The card's "assistant said" line must quote the ANSWER, not the
        // reasoning scratchpad: reasoning blocks are neutral (not rich) but
        // never part of the visible message text.
        ...(type === 'assistant/message' ? { text: visibleTextOf(content) } : {}),
        ...(hasRichContentBlocks(content) ? { hasRichBlocks: true } : {}),
        // R6: the facts behind the placeholder line (type/count/locality).
        ...(hasRichContentBlocks(content) ? { richBlocks: richBlockFactsOf(content) } : {}),
        // R2: provenance for the human-user discriminator.
        ...(source === undefined ? {} : { source }),
      })
    }
    return out
  }

  /** Whole-session projection + live surface for cross-turn noise selection. */
  private turnTailNoiseScan(
    session: Session,
    events: readonly LooseEvent[],
    callInfo: (callId: string | undefined) => { name: string; argsJson: string } | undefined,
  ): NoiseScan {
    // Projection lives in the noise module so the `source` triple it must
    // carry is assertable without mounting the pruner (spec §三.5).
    const scanEvents = projectNoiseEvents(events as readonly NoiseProjectionEvent[], {
      textOf: event => sedimentEventText(event as LooseEvent),
      callInfo,
    })
    return { events: scanEvents, surfaceSeqs: [...session.surface.nodes].map(Number) }
  }

  /** Compaction probes for the A1b evasion check (open compaction / checkpoint cover). */
  private turnTailCompactionProbes(events: readonly LooseEvent[]): CompactionProbeEvent[] {
    const probes: CompactionProbeEvent[] = []
    for (const event of events) {
      const seq = event.seq
      if (typeof seq !== 'number') continue
      const data = looseData(event)
      const sourceEventSeqs = (event as { sourceEventSeqs?: unknown }).sourceEventSeqs
      const shadowed = Array.isArray(sourceEventSeqs)
        ? sourceEventSeqs.filter((entry): entry is number => typeof entry === 'number')
        : Array.isArray(data?.shadowedSeqs)
          ? (data.shadowedSeqs as unknown[]).filter((entry): entry is number => typeof entry === 'number')
          : undefined
      probes.push({
        seq,
        type: event.type as string,
        ...(data === undefined
          ? {}
          : {
              data: {
                ...(typeof data.turn === 'number' ? { turn: data.turn } : {}),
                ...(shadowed === undefined ? {} : { shadowedSeqs: shadowed }),
              },
            }),
      })
    }
    return probes
  }

  private sedimentOrchestratorFor(session: Session, settings: NonNullable<ContextCompressionSettings['sediment']>): SedimentOrchestrator {
    let orchestrator = this.sedimentOrchestrators.get(session)
    if (orchestrator !== undefined) return orchestrator
    // The LLM channels read the resolved view, so an inherited estimator route
    // reaches the orchestrator's own `foldMode` gate the same way it reaches the
    // FoldRouter below (runtime/fold-route.ts).
    const foldSettings: NonNullable<ContextCompressionSettings['sediment']> =
      resolveFoldChannel(settings, this.activeSettings(session).presetOptions) ?? settings
    orchestrator = new SedimentOrchestrator({
      settingsFor: () => {
        const doc = this.activeSettings(session)
        return resolveFoldChannel(doc.sediment, doc.presetOptions) ?? foldSettings
      },
      eventsFor: (_s, turn) => looseEvents(session)
        .filter(event => looseData(event)?.turn === turn)
        .map(event => {
          const data = looseData(event)
          return {
            seq: event.seq as number,
            type: event.type as string,
            ...(data === undefined ? {} : { data }),
          }
        }),
      callInfoFor: () => {
        const map = new Map<string, { name: string; argsJson: string }>()
        for (const event of looseEvents(session)) {
          if (event.type !== 'assistant/message') continue
          for (const raw of looseContent(event)) {
            const block = raw as LooseRecord | null
            if (block !== null && block.type === 'tool-call' && typeof block.id === 'string') {
              map.set(block.id, {
                name: String(block.name ?? 'tool'),
                argsJson: typeof block.arguments === 'string' ? block.arguments : JSON.stringify(block.arguments ?? {}),
              })
            }
          }
        }
        return (callId: string | undefined) => (callId === undefined ? undefined : map.get(callId))
      },
      tailTokensFor: (_s, endSeq) => {
        let tail = 0
        for (const event of looseEvents(session)) {
          if (typeof event.seq !== 'number' || event.seq <= endSeq) continue
          tail += estimateTokens(sedimentEventText(event))
        }
        return tail
      },
      // Narrative tier 2 (T4.5): the handler is always mounted. The orchestrator
      // is cached per session, so freezing the route here would pin whatever the
      // estimator said on the first turn — `runtime/fold-route.ts` is therefore
      // re-resolved on every call. `sediment.ts` only reaches this when the live
      // view carries a route, and `FoldRouter` still refuses an empty one, so a
      // profile that never opted into `llm-first` cannot spend anything.
      fold: {
        run: async (sessionId, prompt, signal) => {
          // T5.3 observability: fold P99 sampling rides this one log line;
          // the latency budget measured here is the LAN call itself.
          const started = Date.now()
          const doc = this.activeSettings(session)
          const live = resolveFoldChannel(doc.sediment, doc.presetOptions) ?? foldSettings
          const outcome = await new FoldRouter(this.ctx, live).fold(sessionId, prompt, signal)
          this.ctx.logger.info(
            'context-compression sediment fold (%s): tier=%s ok=%s latencyMs=%d%s',
            sessionId, foldTier(prompt.inputTokens), outcome.text !== undefined,
            Date.now() - started,
            outcome.audit.ok ? '' : ` reason=${outcome.audit.reason ?? 'unknown'}`,
          )
          return outcome.text
        },
      },
      // T3.11 consumption: conservative state tightens the rewrite guard.
      feedback: () => {
        const watcher = this.sedimentWatchers.get(session)
        return watcher === undefined
          ? { conservative: false, reason: 'ok' }
          : { conservative: watcher.conservative, reason: watcher.conservative ? 'net-negative-streak' : 'ok' }
      },
      onLanded: (sessionId, savedTokens, tier, result) => {
        this.sedimentCuts.set(sessionId, this.sedimentCutsFor(sessionId) + 1)
        this.ctx.logger.info(
          'context-compression sediment landed (%s): turn saved %d tok via %s narrative',
          sessionId, savedTokens, tier,
        )
        // 节省统计与 tail-trim 同口径：从 manifest 事件回取 shadowed 原文配对键。
        const allEvents = looseEvents(session)
        const manifestEvent = allEvents.find(event => event.seq === result.manifestSeq)
        const shadowedSeqs: number[] = (looseData(manifestEvent)?.shadowedSeqs as number[] | undefined) ?? []
        const originalText = shadowedSeqs
          .map(seq => sedimentEventText(eventBySeq(allEvents, seq)))
          .join('\n')
        const tokensBefore = (looseData(manifestEvent)?.shadowedTokenCount as number | undefined) ?? savedTokens
        // Same contract as the turn-tail landing: book unconditionally.
        recordSedimentSaving({
          sessionId,
          tokensBefore,
          tokensAfter: Math.max(0, tokensBefore - savedTokens),
          sourceSeq: result.manifestSeq ?? 0,
          ...(result.replacementSeq === undefined ? {} : { replacementSeq: result.replacementSeq }),
          originalText,
        })
        if (result.replacementSeq !== undefined) {
          claimFromLand({
            sessionId,
            component: 'sediment',
            tokensBefore,
            tokensAfter: Math.max(0, tokensBefore - savedTokens),
            basis: 'characters',
            replacementSeq: result.replacementSeq,
          })
        }
      },
      onSkip: (sessionId, reason) => {
        this.ctx.logger.debug?.(
          'context-compression sediment skipped (%s): %s', sessionId, reason,
        )
      },
    })
    this.sedimentOrchestrators.set(session, orchestrator)
    return orchestrator
  }

  /**
   * T4.8 pairing footer: when a read-class result supersedes a live shallow
   * map of the same file, the reduced text carries the data-shaped reminder
   * (sibling ref + discard hint). Non-read calls, unparseable arguments, and
   * sessions without a live map all return undefined — zero side effects.
   */
  private shallowPairFooter(
    session: Session,
    candidate: { call: { name: string; arguments: string } },
  ): string | undefined {
    if (/^(read|read_file|view)$/i.test(candidate.call.name) === false) return undefined
    let filePath: string
    try {
      const parsed = JSON.parse(candidate.call.arguments) as Record<string, unknown>
      filePath = typeof parsed.file_path === 'string' ? parsed.file_path
        : typeof parsed.path === 'string' ? parsed.path : ''
    } catch {
      return undefined
    }
    if (filePath === '') return undefined
    const entry = liveShallowFor(session, filePath)
    return entry === undefined ? undefined : buildShallowFooter(entry.checkpoint, entry.bodyTokens)
  }

  /**
   * TokenPilot-inspired A2: replace the compaction summary checkpoint node
   * with the same summary plus an Exact Sources locator block. Fails open:
   * any unresolved shape (no trace, no checkpoint node, already annotated)
   * leaves the summary untouched.
   */
  private attachSummaryLocator(session: Session, compactionId: string): void {
    const policy = this.activePolicy(session)
    if (policy?.presetOptions?.summaryLocator !== true) return
    const events = sessionEvents(session)
    const trace = findCompactionTrace(events, compactionId)
    if (trace === undefined) return
    const located = buildLocatorBlock(events, trace.summaryShadowedRange)
    if (located === null) return
    const block = located.text
    // Locate the summary checkpoint surface node: the user/message replacement
    // carrying this compaction's checkpoint provenance. Newest match wins.
    let checkpointSeq: number | undefined
    for (const seq of [...session.surface.nodes].reverse()) {
      const event = eventBySeq(events, seq)
      if (event === undefined || event.type !== 'user/message') continue
      const source = (event.data as { source?: { compactionId?: unknown } }).source
      if (source === undefined || source === null) continue
      if (source.compactionId !== compactionId) continue
      checkpointSeq = seq
      break
    }
    if (checkpointSeq === undefined) return
    const original = eventBySeq(events, checkpointSeq)
    if (original?.type !== 'user/message') return
    const data = original.data as UserMessage & { source?: unknown }
    const content = data.content.map(block => ({ ...block })) as typeof data.content
    const textBlocks = content.filter((block): block is Extract<(typeof content)[number], { type: 'text' }> => block.type === 'text')
    const lastText = textBlocks.at(-1)
    const marker = '## Exact Sources (locators)'
    if (lastText === undefined) return
    if (lastText.text.includes(marker)) return
    lastText.text = `${lastText.text}\n\n${block}`
    // Drop the checkpoint provenance: this replacement is a plain plugin-source
    // user/message surface rewrite, not a new compaction checkpoint, and
    // carrying the marker would fail the host's closed-transaction validation.
    const replacement = createUserMessage({
      content,
      // Generation-gated: 0.1.x hosts only accept the shared plugin kind.
      source: compressionMessageSource() as { kind: 'dsh-context-compression' },
    })
    session.append('user/message', replacement, {
      surfaceOp: { op: 'replace', startSeq: SessionSeq(checkpointSeq), endSeq: SessionSeq(checkpointSeq) },
      sourceEventSeqs: [SessionSeq(checkpointSeq)],
    })
    emitCompressionAudit(this.ctx.logger, {
      schemaVersion: 1,
      kind: 'summary-locator',
      sessionId: String(session.id),
      profile: policy.profile,
      checkpointSeq,
      summarySeq: trace.summarySeq,
      locatorChars: codePointLength(located.text),
      spillFiles: located.spillFiles,
      touchedFiles: located.touchedFiles,
    })
  }

  /**
   * TokenPilot-inspired E1: sample oversized historical reads and ask the
   * auxiliary estimator whether their file state is still likely to be
   * referenced. Fire-and-forget: never awaited on the pruning chain, failures
   * back off exponentially per Session, verdicts only extend the rule-only
   * superseded classification.
   */
  private async postflightEstimatorPass(session: Session, signal: AbortSignal): Promise<void> {
    const policy = this.activePolicy(session)
    const presetOptions = policy?.presetOptions
    if (policy === undefined || presetOptions?.readState !== true) return
    // T3.10: PTC-blind sessions must not feed the estimator either — its
    // verdicts unlock the same aging branch the short-circuit just closed.
    if (this.ptcAgingBlocked(session)) return
    const estimatorMode = presetOptions.estimator?.mode ?? ''
    if (estimatorMode === '') return
    const failures = this.state.estimatorFailures.get(session)
    if (isCoolingDown(failures, Date.now())) return

    const events = sessionEvents(session)
    const samples: EstimatorSample[] = []
    const now = Date.now()
    for (const candidate of this.snapshot(session, measureForCompaction(this.ctx, session))) {
      if (samples.length >= 3) break
      if (candidate.event.data.turn === undefined) continue
      if (freshBelowTrigger(candidate, policy)) continue
      const path = toolCallPath(candidate.call.arguments)
      if (path === undefined) continue
      if (isSupersededRead(events, candidate.seq, path)) continue
      if (this.state.estimatorVerdicts.get(session)?.has(candidate.seq) === true) continue
      samples.push({ seq: candidate.seq, path, turn: candidate.event.data.turn })
    }
    if (samples.length === 0) return

    const estimator = new Estimator(this.ctx, this.activeSettings(session).presetOptions ?? {})
    const answer = await estimator.ask(buildEstimatorSystemPrompt(), buildEstimatorUserPrompt(samples), signal)
    const latencyMs = Date.now() - now
    const ok = answer !== undefined && signal.aborted === false
    let expired = 0
    if (ok && answer !== undefined) {
      let verdicts = this.state.estimatorVerdicts.get(session)
      if (verdicts === undefined) {
        verdicts = new Map()
        this.state.estimatorVerdicts.set(session, verdicts)
      }
      const detailed = parseEstimatorAnswerDetailed(answer)
      // TokenPilot-inspired R4: the optional session-level Ŝ rides on the same
      // answer; it only sharpens the benefit model and is never required.
      if (detailed.expectedRemainingTurns !== undefined) {
        this.state.estimatorRemainingTurns.set(session, detailed.expectedRemainingTurns)
      }
      for (const verdict of detailed.verdicts) {
        if (verdicts.has(verdict.seq)) continue
        verdicts.set(verdict.seq, verdict.expired)
        if (verdict.expired) expired += 1
      }
    } else {
      const next: EstimatorFailures = {
        failures: (failures?.failures ?? 0) + 1,
        cooldownUntil: Date.now() + backoffCooldownMs((failures?.failures ?? 0) + 1),
      }
      this.state.estimatorFailures.set(session, next)
    }
    emitCompressionAudit(this.ctx.logger, {
      schemaVersion: 1,
      kind: 'estimator-outcome',
      sessionId: String(session.id),
      profile: policy.profile,
      channel: estimatorMode === 'host' ? 'host' : 'direct',
      sampled: samples.length,
      expired,
      latencyMs,
      ok,
    })
  }

  // ─────────── Advisory relevance advisor (statistics & suggestions only) ───────────

  /**
   * Advisory advisor pass at the turn boundary, strictly fire-and-forget.
   * Produces todolist-bound tail-task summaries, incremental relevance
   * scores, and a prefix-decay figure — all observational. Every short
   * circuit below (mode off, re-entry, cooldown, no task semantics, no
   * direct endpoint) returns without touching any state the pruning chain
   * reads, so the default configuration adds exactly zero behavior.
   */
  private async postflightAdvisorPass(session: Session, turn: number, signal: AbortSignal): Promise<void> {
    const policy = this.activePolicy(session)
    const presetOptions = policy?.presetOptions
    const advisor = presetOptions?.advisor
    if (policy === undefined || presetOptions === undefined || advisor === undefined || advisor.mode === '') return
    const advisorState = getAdvisorState(session)
    if (advisorState.inFlight) return
    if (isCoolingDown(advisorState.failures, Date.now())) return

    const events = sessionEvents(session)
    const task = collectTaskSemantics(events)
    if (task === undefined) return

    const settings = this.activeSettings(session).presetOptions ?? {}
    if (advisor.mode === 'direct'
      && (settings.estimatorBaseUrl === undefined || settings.estimatorBaseUrl.length === 0
        || settings.estimatorModel === undefined || settings.estimatorModel.length === 0)) {
      // The advisor reuses the estimator's direct endpoint; when it is not
      // configured there is nothing to ask, so record the aligned reason and
      // back off instead of re-emitting the audit at every turn.
      emitCompressionAudit(this.ctx.logger, {
        schemaVersion: 1,
        kind: 'advisor-outcome',
        sessionId: String(session.id),
        phase: 'summary',
        channel: 'direct',
        ok: false,
        turnIndex: turn,
        reason: 'no-direct-endpoint',
        latencyMs: 0,
      })
      advisorState.failures = {
        failures: (advisorState.failures?.failures ?? 0) + 1,
        cooldownUntil: Date.now() + backoffCooldownMs((advisorState.failures?.failures ?? 0) + 1),
      }
      return
    }

    let channel = this.state.advisorChannels.get(session)
    if (channel === undefined) {
      channel = new SideChannel(this.ctx, settings, {
        mode: advisor.mode,
        timeoutMs: advisor.timeoutMs,
        maxTokens: 512,
      })
      this.state.advisorChannels.set(session, channel)
    }

    const view = measureForCompaction(this.ctx, session)
    const candidates = this.snapshot(session, view)
      .filter(candidate => !this.isRecoveryExempt(session, candidate))
      .map(candidate => ({
        seq: candidate.seq,
        characterPressure: candidate.characterPressure,
        preview: advisorCandidatePreview(candidate.call.name, viewToolResult(candidate.event.data.message).blocks),
      }))

    let sawFailure = false
    const outcome = await runSessionAdvisorPass(session, channel, record => {
      if (record.ok === false) sawFailure = true
      emitCompressionAudit(this.ctx.logger, record)
    }, {
      profile: policy.profile,
      sessionId: String(session.id),
      turn,
      candidates,
      task: {
        source: task.source,
        todoVersion: task.todoVersion,
        taskText: task.taskText,
      },
      advisor: {
        refreshTurns: advisor.refreshTurns,
        scoreThreshold: advisor.scoreThreshold,
        sampleLimit: advisor.sampleLimit,
        minTokens: advisor.minTokens,
      },
      tailText: collectTailText(events),
      signal,
    })
    if (outcome === undefined && sawFailure && signal.aborted === false) {
      advisorState.failures = {
        failures: (advisorState.failures?.failures ?? 0) + 1,
        cooldownUntil: Date.now() + backoffCooldownMs((advisorState.failures?.failures ?? 0) + 1),
      }
    } else if (outcome !== undefined) {
      advisorState.failures = undefined
    }
  }

  /**
   * 重进/重启会话的懒重建:首次观测某会话时,若账本尚无该会话条目,则按会话
   * 日志投影播种(当前生效毛节省 + 每次重读惩罚 + 原文配对键)。只做一次,
   * fail-open;同一进程内的实时增量随后在同一条目集合上继续。
   */
  private ensureSavingsProjection(session: Session): void {
    if (this.state.projectedSavings.has(session)) return
    this.state.projectedSavings.add(session)
    const ledger = getSavingsLedger()
    if (ledger.hasSession(String(session.id))) return
    try {
      ledger.seedProjected(String(session.id), projectSessionSavings(this.ctx, session))
    } catch { /* 投影失败静默:面板显示空态,不影响主流程 */ }
  }



  // ─────────── Advisory benefit model (statistics & suggestions only) ───────────

  /**
   * Monotonic per-session turn clock for advisory records. Bumped by the agent
   * loop payloads (`pre-step`); passes without a turn coordinate reuse the last
   * observed value.
   */
  private turnClock(session: Session, turn?: number): number {
    const previous = this.state.turnClocks.get(session) ?? 0
    const next = typeof turn === 'number' && Number.isSafeInteger(turn) && turn > previous ? turn : previous
    this.state.turnClocks.set(session, next)
    return next
  }

  /**
   * Advisory benefit-model hook — what the retired human-gated review pipeline
   * left behind. It is the IDENTITY on the landing path: every plan it is given
   * comes back unchanged, because a reduction must never block automatic
   * processing. The model's band is published as a `reduction-advice` audit and
   * snapshotted onto the advisor state for the read-only report route, so the
   * cache-accounting insight survives without a gate.
   */
  private adviseReplacements(
    session: Session,
    policy: CompressionPolicy,
    plans: readonly PlannedReplacement[],
    stage: 'fresh' | 'history' = 'history',
  ): readonly PlannedReplacement[] {
    if (plans.length === 0) return plans
    const remainingTurns = this.state.estimatorRemainingTurns.get(session)
    const advice = adviseCandidates(plans.map(plan => ({
      sourceSeq: plan.sourceSeq,
      tokensBefore: plan.tokensBefore,
      tokensAfter: plan.tokensAfter,
    })), {
      alpha: DEFAULT_ADVICE_ALPHA,
      // One-phase approximation of the tail that a mutation must refill: the
      // frozen protected recent-token tail (findings.md, 约束与依赖).
      tailTokens: Math.max(1, policy.historyKeepRecentTokens),
      highImpactTokens: DEFAULT_ADVICE_HIGH_IMPACT_TOKENS,
      ...remainingTurns === undefined ? {} : { remainingTurns },
      // Fresh plans shape content before its first request — it is not in the
      // KV cache yet, so no cache break occurs and the refill penalty would be
      // a phantom cost pricing every realistic fresh batch into the
      // not-worth-it band.
      stage,
    })
    if (advice === undefined) return plans
    const turn = this.turnClock(session)
    const itemSeqs = plans.map(plan => plan.sourceSeq)
    // Observational snapshot only: the advisory-only invariant (K13) holds
    // because no decision path reads this field.
    getAdvisorState(session).lastAdvice = {
      band: advice.band,
      turn,
      itemSeqs,
      recoveredTokens: advice.benefit.recoveredTokens,
      penaltyTokens: advice.benefit.penaltyTokens,
      ...advice.benefit.paybackTurns === undefined ? {} : { paybackTurns: advice.benefit.paybackTurns },
    }
    emitCompressionAudit(this.ctx.logger, {
      schemaVersion: 1,
      kind: 'reduction-advice',
      sessionId: String(session.id),
      profile: policy.profile,
      band: advice.band,
      stage,
      itemSeqs,
      pricedCandidates: advice.priced,
      maxTokensBefore: advice.maxTokensBefore,
      tokensBefore: plans.reduce((sum, plan) => sum + plan.tokensBefore, 0),
      tokensAfter: plans.reduce((sum, plan) => sum + plan.tokensAfter, 0),
      recoveredTokens: advice.benefit.recoveredTokens,
      penaltyTokens: advice.benefit.penaltyTokens,
      ...advice.benefit.paybackTurns === undefined ? {} : { paybackTurns: advice.benefit.paybackTurns },
      ...advice.benefit.expectedSaving === undefined ? {} : { expectedSaving: advice.benefit.expectedSaving },
      turnIndex: turn,
    })
    return plans
  }

  private activePolicy(
    session: Session,
    contextWindowTokens?: number,
    stage: PruneStage = 'pressure',
    contextWindowSource?: ContextWindowSource,
  ): CompressionPolicy | undefined {
    const settings = this.activeSettings(session)
    try {
      // R4 bridge: the persisted settings document's presetOptions (the
      // settings-card writes, including the advisor keys) must reach the
      // policy — before this bridge only the estimator endpoint read them
      // directly and every policy consumer saw the deployment defaults. User
      // settings win over deployment config; absent fields inherit via
      // mergePresetOptions.
      const policy = resolvePolicy(
        settings.presetOptions === undefined
          ? this.state.config
          : { ...this.state.config, presetOptions: settings.presetOptions },
        settings.profile,
        settings.custom,
        {
          ...contextWindowTokens === undefined ? {} : { contextWindowTokens },
          autoCompactThresholdPercent: settings.autoCompact.thresholdPercent,
        },
        settings.ptcCustom,
      )
      // Route changes must produce a fresh audit record even when the policy
      // object is unchanged, or the dedupe would hide a mid-session reroute.
      const route = routeAuditFact(session)
      const auditKey = JSON.stringify({
        policy,
        contextWindowTokens: contextWindowTokens ?? null,
        contextWindowSource: contextWindowSource ?? null,
        route: route ?? null,
      })
      // Deduplicate only CONSECUTIVE identical resolutions: a permanent set
      // would hide an A -> B -> A reroute's third record.
      if (this.state.policyResolutionAudits.get(session) !== auditKey) {
        this.state.policyResolutionAudits.set(session, auditKey)
        // Deployment config overrides win over the Auto Compact linkage, so a
        // standard profile whose History watermarks were replaced must not
        // audit itself as purely linkage-derived.
        const overriddenLinkedFields = ([
          'historyTriggerTokens',
          'historyKeepRecentTokens',
          'historyMinReclaimTokens',
        ] as const).filter(key => this.state.config[key] !== undefined).length
        emitCompressionAudit(this.ctx.logger, {
          schemaVersion: 1,
          kind: 'policy-resolved',
          sessionId: String(session.id),
          policy,
          ...contextWindowTokens === undefined ? {} : { contextWindowTokens },
          ...contextWindowSource === undefined ? {} : { contextWindowSource },
          coordination: {
            thresholdPercent: settings.autoCompact.thresholdPercent,
            ...policy.autoCompactTokens === undefined ? {} : { autoCompactTokens: policy.autoCompactTokens },
            ...policy.microDeadlineTokens === undefined ? {} : { microDeadlineTokens: policy.microDeadlineTokens },
            paramSource: settings.profile === 'custom'
              ? 'custom-manual'
              : overriddenLinkedFields === 3 ? 'deployment-override'
                : overriddenLinkedFields > 0 ? 'mixed'
                  : policy.microDeadlineTokens === undefined ? 'fixed-preset' : 'auto-compact-linked',
          },
          ...route === undefined ? {} : { route },
          ...route === undefined ? {} : tokenizerAuditFact(route),
        })
      }
      return policy
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error)
      this.auditFailure(session, stage, 'policy-resolution', error)
      this.warnOnce(
        session,
        `custom-policy:${settings.profile}:${reason}`,
        'context-compression kept original tool results because the Custom policy is not effective: %s',
        reason,
      )
      return undefined
    }
  }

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
  private contextWindowForRequest(
    session: Session,
  ): ResolvedContextWindow {
    const none: ResolvedContextWindow = { tokens: undefined, source: 'none' }
    const settings = this.activeSettings(session)
    // History linkage needs routed capacity for standard profiles, and the
    // Custom percentage policy needs it for context-percent documents. Off and
    // Native never link, and token-unit Custom stays manual.
    if (settings.profile === 'off' || settings.profile === 'native') return none
    if (settings.profile === 'custom' && settings.custom.unit !== 'context-percent') return none
    const config = session.requestHeader()?.config
    if (config === undefined || config.provider.length === 0 || config.model.length === 0) return none
    const routed = session.requestContext()
    if (routed !== undefined && routed.provider === config.provider && routed.model === config.model) {
      if (Number.isSafeInteger(routed.contextWindow) && routed.contextWindow !== undefined && routed.contextWindow > 0) {
        rememberWindow(config.provider, config.model, routed.contextWindow)
        return { tokens: routed.contextWindow, source: 'routed' }
      }
      this.warnOnce(
        session,
        `custom-context-window-capacity:${config.provider}\0${config.model}`,
        'context-compression kept the context-linked policy inactive because %s/%s has no positive durable context capacity',
        config.provider,
        config.model,
      )
    } else if (routed !== undefined) {
      // A different route owns the durable capacity: never cache it onto this one.
      this.warnOnce(
        session,
        `custom-context-window-route:${config.provider}\0${config.model}`,
        'context-compression kept the context-linked policy inactive because durable route capacity belongs to %s/%s, not %s/%s',
        routed.provider,
        routed.model,
        config.provider,
        config.model,
      )
    }
    const known = lastKnownWindow(config.provider, config.model)
    if (known !== undefined) {
      this.warnOnce(
        session,
        `window-source:last-known:${config.provider}/${config.model}`,
        'context-compression used the last known context window for %s/%s (routed capacity not yet durable)',
        config.provider,
        config.model,
      )
      return { tokens: known, source: 'last-known' }
    }
    const logged = latestContextWindow(looseEvents(session), config.provider, config.model)
    if (logged !== undefined) {
      rememberWindow(config.provider, config.model, logged)
      this.warnOnce(
        session,
        `window-source:session-log:${config.provider}/${config.model}`,
        'context-compression recovered the context window for %s/%s from this session log',
        config.provider,
        config.model,
      )
      return { tokens: logged, source: 'session-log' }
    }
    return none
  }

  private runRequestBoundary(
    session: Session,
    turn: number,
    step: number,
    signal: AbortSignal,
  ): void {
    const resolvedWindow = this.contextWindowForRequest(session)
    const contextWindowTokens = resolvedWindow.tokens
    if (signal.aborted) return
    const policy = this.activePolicy(session, contextWindowTokens, 'fresh', resolvedWindow.source)
    if (policy === undefined) return
    const capacity = contextWindowTokens === undefined ? {} : { contextWindowTokens }
    this.pruneSession(session, { stage: 'fresh', freshTurn: turn, freshStep: step, ...capacity })
    if (policy.historyMode !== 'disabled' || policy.tailTrim?.enabled === true) {
      this.pruneSession(session, { stage: 'pressure', ...capacity })
    }
  }

  /** Resolve historical-aging authority without accepting caller-supplied elevation. */
  private historyAllowed(session: Session, policy: CompressionPolicy, view: CompactionTokenView): boolean {
    switch (policy.historyMode) {
      case 'disabled':
        return false
      case 'routine':
        return true
      case 'capacity-pressure':
        return this.capacityPressureActive(session, view, policy)
      case 'adaptive':
        return false
      /* v8 ignore next -- closed-union exhaustiveness guard */
      default:
        return assertNever(policy.historyMode, 'history mode')
    }
  }

  /**
   * Match the compaction-basic pressure gate using public durable data. The
   * frozen Auto Compact deadline `D = floor(A x 0.875)` replaces the legacy
   * fixed 0.7 ratio once the standard-profile linkage resolved; without
   * linkage the 0.7 ratio is the documented fallback and reproduces the
   * previous behavior.
   */
  private capacityPressureActive(
    session: Session,
    view: CompactionTokenView,
    policy: CompressionPolicy,
  ): boolean {
    const deadline = policy.microDeadlineTokens
    if (deadline !== undefined) return view.totalTokens >= deadline
    const header = session.requestHeader()?.config
    const routed = session.requestContext()
    const contextWindow = routed?.contextWindow
    if (header === undefined || routed === undefined
      || routed.provider !== header.provider
      || routed.model !== header.model
      || contextWindow === undefined
      || !Number.isSafeInteger(contextWindow)
      || contextWindow <= 0) return false
    return view.totalTokens >= Math.floor(contextWindow * CAPACITY_PRESSURE_RATIO)
  }

  /** Emit one bounded, independently correlatable postflight cost diagnostic per completed attempt. */
  private logAdaptivePostflight(session: Session, usage: ObservedPromptUsage): void {
    const attemptId = String(usage.attemptId)
    if (this.state.postflightDiagnostics.get(session) === attemptId) return
    this.state.postflightDiagnostics.set(session, attemptId)

    const key = usage.key
    let priceRecord: Readonly<Record<string, unknown>> | undefined
    let cost: ReturnType<typeof priceOfficialDeepSeekUsage> | { readonly kind: 'unpriced'; readonly reason: string }
    if (key === undefined) {
      cost = { kind: 'unpriced', reason: 'measurement key unavailable' }
    } else if (usage.responseModelId !== key.modelId) {
      cost = { kind: 'unpriced', reason: 'response model mismatch or unavailable' }
    } else if (usage.observedOutputTokens === undefined) {
      cost = { kind: 'unpriced', reason: 'output token count unavailable' }
    } else if (usage.cacheStatus !== 'complete'
      || usage.cacheReadTokens === undefined
      || usage.cacheMissTokens === undefined) {
      cost = { kind: 'unpriced', reason: 'complete cache split unavailable' }
    } else {
      const startedAt = new Date(usage.startedAtMs)
      const completedAt = new Date(usage.completedAtMs)
      const resolution = resolveOfficialDeepSeekPrice({
        provider: key.provider,
        baseUrlClass: key.baseUrlClass,
        apiRoute: key.apiRoute,
        modelId: key.modelId,
        currency: 'USD',
        at: startedAt,
      })
      if (resolution.kind === 'priced') {
        priceRecord = {
          catalogVersion: resolution.record.catalogVersion,
          checkedAt: resolution.record.checkedAt,
          sourceUrl: resolution.record.sourceUrl,
          currency: resolution.record.currency,
          modelId: resolution.record.modelId,
          apiRoute: resolution.record.apiRoute,
          startBand: resolution.record.band,
        }
      }
      cost = priceOfficialDeepSeekUsage({
        provider: key.provider,
        baseUrlClass: key.baseUrlClass,
        apiRoute: key.apiRoute,
        modelId: key.modelId,
        currency: 'USD',
        startedAt,
        completedAt,
        usage: {
          cacheReadTokens: usage.cacheReadTokens,
          cacheMissTokens: usage.cacheMissTokens,
          outputTokens: usage.observedOutputTokens,
        },
      })
    }

    this.ctx.logger.debug(`context-compression adaptive postflight ${JSON.stringify({
      sessionId: String(session.id),
      providerRequestOrdinal: Number(usage.providerRequestOrdinal),
      attemptId,
      startedAtMs: usage.startedAtMs,
      completedAtMs: usage.completedAtMs,
      measurementKind: usage.measurement.kind,
      catalogVersion: DEEPSEEK_OFFICIAL_PRICE_CATALOG_VERSION,
      ...(priceRecord === undefined ? {} : { priceRecord }),
      usage: {
        promptTokens: usage.observedPromptTokens,
        ...(usage.observedOutputTokens === undefined ? {} : { outputTokens: usage.observedOutputTokens }),
        cacheStatus: usage.cacheStatus ?? 'unknown',
        ...(usage.cacheReadTokens === undefined ? {} : { cacheReadTokens: usage.cacheReadTokens }),
        ...(usage.cacheMissTokens === undefined ? {} : { cacheMissTokens: usage.cacheMissTokens }),
      },
      cost,
    })}`)
  }

  /** Decide one already-planned History batch from adjacent request-level facts only. */
  private adaptiveHistoryAllowed(
    session: Session,
    view: CompactionTokenView,
    plans: readonly PlannedReplacement[],
    capacityPressure: boolean,
  ): boolean {
    const log = (
      allowHistory: boolean,
      reason: string,
      detail: Readonly<Record<string, unknown>> = {},
    ): boolean => {
      this.ctx.logger.debug(`context-compression adaptive ${JSON.stringify({
        sessionId: String(session.id),
        allowHistory,
        reason,
        catalogVersion: DEEPSEEK_OFFICIAL_PRICE_CATALOG_VERSION,
        ...detail,
      })}`)
      return allowHistory
    }
    const usage = view.lastCompletedUsage
    if (usage !== undefined) this.logAdaptivePostflight(session, usage)
    if (plans.length === 0) return false
    if (capacityPressure) return log(true, 'capacity-override')

    const exactReclaimedTokens = plans.reduce(
      (sum, plan) => sum + plan.tokensBefore - plan.tokensAfter,
      0,
    )
    const earliestChangedSeq = Math.min(...plans.map(plan => plan.candidate.seq))
    const inputs = this.adaptiveCostInputs(session, view, exactReclaimedTokens, earliestChangedSeq)
    if (inputs.kind === 'unavailable') return log(false, inputs.reason)
    const decision = decideConservativeAdaptive({
      capacityPressure: false,
      bounds: inputs.bounds,
      inputCacheHitRate: inputs.hit,
      inputCacheMissRate: inputs.miss,
      observedCacheReadTokens: inputs.observedCacheReadTokens,
    })
    return log(decision.allowHistory, decision.reason, {
      priceBand: inputs.priceBand,
      observedPromptTokens: inputs.observedPromptTokens,
      observedCacheReadTokens: inputs.observedCacheReadTokens,
      bounds: inputs.bounds,
      ...'minimumRemovalValue' in decision
        ? { minimumRemovalValue: decision.minimumRemovalValue }
        : {},
      ...'maximumCacheLossPenalty' in decision
        ? { maximumCacheLossPenalty: decision.maximumCacheLossPenalty }
        : {},
    })
  }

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
  private adaptiveCostInputs(
    session: Session,
    view: CompactionTokenView,
    exactReclaimedTokens: number,
    earliestChangedSeq: number,
  ):
    | {
      readonly kind: 'available'
      readonly bounds: ReturnType<typeof deriveAdaptiveTokenBounds>
      readonly hit: string
      readonly miss: string
      readonly observedCacheReadTokens: number
      readonly priceBand: string
      readonly observedPromptTokens: number
    }
    | { readonly kind: 'unavailable', readonly reason: string } {
    void session
    const usage = view.lastCompletedUsage
    if (usage === undefined) return { kind: 'unavailable', reason: 'usage-unavailable' }
    const currentKey = view.latestEnvelopeKey
    if (usage.key === undefined || currentKey === undefined) {
      return { kind: 'unavailable', reason: 'measurement-key-unavailable' }
    }
    if (!sameProviderMeasurementKey(usage.key, currentKey)) {
      return { kind: 'unavailable', reason: 'measurement-key-mismatch' }
    }
    if (usage.responseModelId !== usage.key.modelId) {
      return { kind: 'unavailable', reason: 'response-model-mismatch-or-unavailable' }
    }
    if (usage.cacheStatus !== 'complete'
      || usage.cacheReadTokens === undefined
      || usage.cacheMissTokens === undefined) {
      return { kind: 'unavailable', reason: 'cache-split-incomplete' }
    }
    const price = resolveOfficialDeepSeekPrice({
      provider: usage.key.provider,
      baseUrlClass: usage.key.baseUrlClass,
      apiRoute: usage.key.apiRoute,
      modelId: usage.key.modelId,
      currency: 'USD',
      at: new Date(),
    })
    if (price.kind === 'unpriced') {
      return { kind: 'unavailable', reason: `adaptive-unknown-price:${price.reason}` }
    }
    const bounds = deriveAdaptiveTokenBounds({
      exactReclaimedTokens,
      earliestChangedSeq,
      previousPromptTokens: usage.observedPromptTokens,
      expectedTokenizerRevision: usage.key.tokenizerRevision,
      previousRequestMeasurement: usage.measurement,
      measuredNodes: view.measuredNodes,
    })
    return {
      kind: 'available',
      bounds,
      hit: price.record.inputCacheHit,
      miss: price.record.inputCacheMiss,
      observedCacheReadTokens: usage.cacheReadTokens,
      priceBand: price.record.band,
      observedPromptTokens: usage.observedPromptTokens,
    }
  }

  private decisions(session: Session): Set<number> {
    let decisions = this.state.firstExposure.get(session)
    if (decisions === undefined) {
      decisions = new Set()
      this.state.firstExposure.set(session, decisions)
    }
    return decisions
  }

  /**
   * TokenPilot-style skipReduction: recovery tool output is permanently exempt
   * from every reduction pass so retrieved content can never enter a
   * compress-restore-oscillation loop. A call-name match covers the built-in
   * recovery tool; the per-session set admits future recovery paths.
   */
  private isRecoveryExempt(session: Session, candidate: SnapshotCandidate): boolean {
    if (candidate.call.name === RUNTIME_TOOL_NAMES.RETRIEVE) return true
    return this.state.recoveryExemptions.get(session)?.has(candidate.seq) ?? false
  }

  /** Register a result seq as permanently exempt from further reduction. */
  private grantRecoveryExemption(session: Session, seq: number): void {
    let exemptions = this.state.recoveryExemptions.get(session)
    if (exemptions === undefined) {
      exemptions = new Set()
      this.state.recoveryExemptions.set(session, exemptions)
    }
    exemptions.add(seq)
  }

  private decideFreshStep(
    session: Session,
    options: PruneSessionOptions,
    policy: CompressionPolicy,
    view: CompactionTokenView,
  ): PruneResult {
    if (options.freshTurn === undefined || options.freshStep === undefined) {
      this.auditComponent(session, policy, 'fresh', 'fresh',
        policy.freshEnabled ? 'skipped' : 'disabled',
        policy.freshEnabled ? 'missing-completed-step-coordinates' : 'profile-policy')
      this.auditComponent(session, policy, 'aggregate', 'fresh',
        policy.aggregateEnabled ? 'skipped' : 'disabled',
        policy.aggregateEnabled ? 'missing-completed-step-coordinates' : 'profile-policy')
      return emptyResult()
    }
    const decisions = this.decisions(session)
    const snapshot = this.snapshot(session, view)
    const candidates = snapshot.filter(candidate =>
      typeof candidate.event.surfaceOp !== 'object'
      && candidate.event.data.turn === options.freshTurn
      && candidate.event.data.step === options.freshStep
      && !decisions.has(candidate.seq))
    if (candidates.length === 0) {
      this.auditComponent(session, policy, 'fresh', 'fresh',
        policy.freshEnabled ? 'skipped' : 'disabled',
        policy.freshEnabled ? 'no-new-tool-result-candidates' : 'profile-policy')
      this.auditComponent(session, policy, 'aggregate', 'fresh',
        policy.aggregateEnabled ? 'skipped' : 'disabled',
        policy.aggregateEnabled ? 'no-new-tool-result-candidates' : 'profile-policy')
      return emptyResult()
    }
    // 节省统计(负节省配对):新全文工具结果按 (session,seq) 一次性过账——
    // 命中"此前压缩过的原文哈希"即记抵消。挂在压力门控之前:全文重读无论
    // 本轮是否再次压缩,都使原声称的节省不再成立(先骨架后全文 = 负节省)。
    const ledger = getSavingsLedger()
    const sid = String(session.id)
    for (const candidate of candidates) {
      const text = flattenPlainText(viewToolResult(candidate.event.data.message).blocks as ContentBlock[])
      if (text === undefined) continue
      ledger.noteFullText({
        sessionId: sid,
        seq: candidate.seq,
        text,
        measure: () =>
          candidate.count.kind === 'exact-tokenizer' && typeof candidate.count.tokens === 'number'
            ? { tokens: candidate.count.tokens, basis: 'exact-tokenizer' }
            : { tokens: Math.ceil(candidate.characterPressure / 4), basis: 'characters' },
      })
    }

    const plans = new Map<number, PlannedReplacement>()
    let freshPlanned = 0
    const dedupeEnabled = policy.presetOptions?.dedupeToolResults === true
    // Token-basis max, mirroring freshBelowTrigger: exact tokenizer where
    // available, else the 4.0 char estimate. Drives the 'at-or-below-trigger'
    // audit reason on the same basis the fresh gate uses.
    const maxCandidateTokens = candidates.length === 0
      ? undefined
      : Math.max(...candidates.map(candidate => candidate.count.kind === 'exact-tokenizer'
        ? candidate.count.tokens
        : charsToTokens(candidate.characterPressure)))
    if (policy.freshEnabled) {
      if (candidates.some(candidate => candidate.call.name !== RUNTIME_TOOL_NAMES.RETRIEVE
        && candidate.count.kind !== 'exact-tokenizer')) {
        this.warnExactUnavailable(session, view, 'fresh')
      }
      for (const candidate of candidates) {
        if (this.isRecoveryExempt(session, candidate)) continue
        if (dedupeEnabled) {
          const dedupePlan = this.planDedupe(candidate, session, policy, view)
          if (dedupePlan !== null) {
            plans.set(candidate.seq, dedupePlan)
            continue
          }
        }
        const plan = this.planFresh(candidate, session, policy, view)
        if (plan !== null) {
          plans.set(candidate.seq, plan)
          freshPlanned += 1
        }
      }
    }
    let aggregateInputChars: number | undefined
    let aggregatePlanned = 0
    if (policy.aggregateEnabled) {
      let total = candidates.reduce((sum, candidate) => sum
        + (plans.get(candidate.seq)?.charsAfter ?? candidate.characterPressure), 0)
      aggregateInputChars = total
      if (total > charsForTokens(policy.aggregateTriggerTokens)) {
        const remaining = candidates
          .filter(candidate => !this.isRecoveryExempt(session, candidate))
          .sort((a, b) => Number(isError(a)) - Number(isError(b))
            || (plans.get(b.seq)?.charsAfter ?? b.characterPressure)
              - (plans.get(a.seq)?.charsAfter ?? a.characterPressure))
        for (const candidate of remaining) {
          const previous = plans.get(candidate.seq)
          const plan = this.planAggregate(candidate, session, view)
          const previousChars = previous?.charsAfter ?? candidate.characterPressure
          if (plan === null || plan.charsAfter >= previousChars) continue
          plans.set(candidate.seq, plan)
          aggregatePlanned += 1
          total -= previousChars - plan.charsAfter
          if (total <= charsForTokens(policy.aggregateTargetTokens)) break
        }
        if (total > charsForTokens(policy.aggregateTargetTokens)) {
          this.ctx.logger.warn(
            'context-compression fresh aggregate residual: %d characters exceed target %d',
            total,
            charsForTokens(policy.aggregateTargetTokens),
          )
        }
      }
    }

    const freshCandidates = candidates
      .map(candidate => plans.get(candidate.seq))
      .filter((plan): plan is PlannedReplacement => plan !== undefined)
    const landed = this.landAll(session, this.adviseReplacements(session, policy, freshCandidates, 'fresh'))
    const freshLanded = landed.some(entry => entry.stage === 'fresh'
      && plans.get(entry.originalSeq)?.component === 'fresh')
    const aggregateLanded = landed.some(entry => entry.stage === 'fresh'
      && plans.get(entry.originalSeq)?.component === 'aggregate')
    if (!freshLanded) {
      this.auditComponent(session, policy, 'fresh', 'fresh',
        policy.freshEnabled ? 'skipped' : 'disabled',
        !policy.freshEnabled ? 'profile-policy'
          : (maxCandidateTokens ?? 0) <= policy.freshTriggerTokens ? 'at-or-below-trigger'
            : freshPlanned > 0 && aggregatePlanned > 0 ? 'superseded-by-aggregate'
              : freshPlanned === 0 ? 'no-valid-reduction'
                : 'recovery-tool-unavailable', {
          measurementKind: 'characters',
          ...(maxCandidateTokens === undefined ? {} : { currentTokens: maxCandidateTokens }),
          triggerTokens: policy.freshTriggerTokens,
          targetTokens: policy.freshTargetTokens,
        })
    }
    if (!aggregateLanded) {
      this.auditComponent(session, policy, 'aggregate', 'fresh',
        policy.aggregateEnabled ? 'skipped' : 'disabled',
        !policy.aggregateEnabled ? 'profile-policy'
          : (aggregateInputChars ?? 0) <= charsForTokens(policy.aggregateTriggerTokens) ? 'at-or-below-trigger'
            : aggregatePlanned === 0 ? 'no-valid-reduction'
              : 'recovery-tool-unavailable', {
          measurementKind: 'characters',
          ...(aggregateInputChars === undefined ? {} : { currentTokens: charsToTokens(aggregateInputChars) }),
          triggerTokens: policy.aggregateTriggerTokens,
          targetTokens: policy.aggregateTargetTokens,
        })
    }
    for (const candidate of candidates) decisions.add(candidate.seq)
    return summarize(landed)
  }

  private snapshot(session: Session, view: CompactionTokenView): SnapshotCandidate[] {
    const events = sessionEvents(session)
    // F14 incremental cache: rebuild calls map only when event count changes
    let cached = this.state.callsCache.get(session)
    if (cached === undefined || cached.eventCount !== events.length) {
      const calls = new Map<string, ToolCallInfo>()
      const startIndex = cached?.eventCount ?? 0
      // Start from existing map if available, only process new events
      if (cached !== undefined && cached.eventCount < events.length) {
        for (const [key, value] of cached.map) calls.set(key, value)
      }
      for (let i = cached !== undefined ? startIndex : 0; i < events.length; i++) {
        const event = events[i]!
        if (event.type === 'tool/call') {
          calls.set(event.data.callId, { name: event.data.name, arguments: event.data.arguments })
        }
      }
      cached = { map: calls, eventCount: events.length }
      this.state.callsCache.set(session, cached)
    }
    const calls = cached.map
    const candidates: SnapshotCandidate[] = []
    const measured = new Map(view.measuredNodes.map(node => [node.seq, node.count]))
    const projectionPrices = new Map(view.nodes.map(node => [node.seq, node.tokens]))
    for (const seq of [...session.surface.nodes]) {
      const event = eventBySeq(events, seq)
      if (event?.type !== 'tool/result') continue
      const shadowedHeuristicTokenCount = projectionPrices.get(seq)
      if (shadowedHeuristicTokenCount === undefined) {
        throw new Error(`surface node ${String(seq)} is absent from the atomic legacy projection`)
      }
      // Generation-gated triple view: block set / error flag / call id move
      // together across the 0.1.x envelope and the flat 0.2.0 message.
      const resultView = viewToolResult(event.data.message)
      const content = resultView.blocks as ContentBlock[]
      candidates.push({
        seq,
        event,
        call: calls.get(resultView.callId ?? '') ?? { name: 'unknown', arguments: '{}' },
        count: onlyTextBlocks(content) === null
          ? unavailableCount(`surface node ${String(seq)} contains unsupported rich tool-result content`)
          : measured.get(seq) ?? unavailableCount(`surface node ${String(seq)} is absent from the atomic token view`),
        shadowedHeuristicTokenCount,
        characterPressure: pressureCost(content),
      })
    }
    return candidates
  }

  private planNative(
    candidate: SnapshotCandidate,
    session: Session,
    stage: PruneStage,
    policy: CompressionPolicy,
    view: CompactionTokenView,
  ): PlannedReplacement | null {
    if (this.isRecoveryExempt(session, candidate)) return null
    if (candidate.characterPressure <= charsForTokens(policy.nativeTriggerTokens)) return null
    const resultContent = viewToolResult(candidate.event.data.message).blocks as ContentBlock[]
    if (onlyTextBlocks(resultContent) === null) return null
    const sourceSeq = rootToolResultSeq(session, candidate.seq)
    // R9b site: the marker's retrieve hint starts at the event line right
    // after the retained head, computed inside nativePruneContent.
    const marker = (startLine: number): string => recoveryMarker(sourceRefFn(session, sourceSeq), 'tool result middle pruned', startLine)
    let head = this.state.config.headChars
    let tail = this.state.config.tailChars
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const threshold = head + codePointLength(marker(1)) + tail
      const content = nativePruneContent(resultContent, threshold, head, tail, marker)
      if (content !== null) {
        const plan = this.plan(
          candidate,
          content,
          sourceSeq,
          'native-head-tail',
          stage,
          'native-tool-result',
          undefined,
          view,
        )
        if (plan !== null && plan.tokensAfter <= policy.nativeTargetTokens) return plan
      }
      if (head === 0 && tail === 0) break
      head = Math.floor(head / 2)
      tail = Math.floor(tail / 2)
    }
    return this.planAggregate(
      candidate,
      session,
      view,
      'native-whole-result',
      stage,
      policy.nativeTargetTokens,
      'native-tool-result',
    )
  }

  /**
   * TokenPilot-inspired A1: replace a byte-identical repeat of an earlier
   * oversized tool result with a pointer to its first occurrence. The first
   * occurrence's hash is always recorded so later repeats can point at the
   * append-only original event even after the surface copy is reduced.
   */
  private planDedupe(
    candidate: SnapshotCandidate,
    session: Session,
    policy: CompressionPolicy,
    view: CompactionTokenView,
  ): PlannedReplacement | null {
    if (typeof candidate.event.surfaceOp === 'object') return null
    const text = flattenPlainText(viewToolResult(candidate.event.data.message).blocks as ContentBlock[])
    if (text === undefined) return null
    if (freshBelowTrigger(candidate, policy)) return null
    let table = this.state.dedupeTables.get(session)
    if (table === undefined) {
      table = new DedupeTable()
      this.state.dedupeTables.set(session, table)
    }
    const hash = dedupeHash(text, 'trim-eol')
    const entry = table.get(hash)
    if (entry !== undefined && entry.seq !== candidate.seq) {
      const placeholder = dedupePlaceholder(entry, codePointLength(text))
      const plan = this.plan(
        candidate,
        [{ type: 'text', text: placeholder }],
        entry.seq,
        'dedupe-pointer',
        'fresh',
        'fresh',
        undefined,
        view,
        { noNetSavingsGuard: true },
      )
      if (plan !== null) return plan
      return null
    }
    if (entry === undefined) {
      table.record(hash, {
        seq: candidate.seq,
        sourceRef: sourceRefFn(session, candidate.seq),
        toolName: candidate.call.name,
        originalChars: codePointLength(text),
      })
    }
    return null
  }

  private planFresh(
    candidate: SnapshotCandidate,
    session: Session,
    policy: CompressionPolicy,
    view: CompactionTokenView,
  ): PlannedReplacement | null {
    // A replace event already reflects one frozen first-exposure decision. The
    // pre-step coordinate filter prevents previously-kept originals from ever
    // being reconsidered after their first request.
    if (typeof candidate.event.surfaceOp === 'object') return null
    const resultView = viewToolResult(candidate.event.data.message)
    if (freshBelowTrigger(candidate, policy)) return null
    const sourceSeq = candidate.seq
    const sourceRef = sourceRefFn(session, sourceSeq)
    const textBlock = onlyTextBlock(resultView.blocks as ContentBlock[])
    if (textBlock !== null) {
      let budgetChars = Math.max(1, Math.floor(codePointLength(textBlock.text) * 0.75))
      const codeSkeleton = this.activeSettings(session).codeSkeleton.enabled
      for (let attempt = 0; attempt < 10; attempt += 1) {
        const output = reduceFreshToolResult({
          toolName: candidate.call.name,
          argumentsText: candidate.call.arguments,
          text: textBlock.text,
          budgetChars,
          sourceRef,
          isError: resultView.isError || candidate.event.data.error !== undefined,
          codeSkeleton,
        })
        if (output !== null) {
          // T4.8 pairing footer: a read result that supersedes a live shallow
          // map carries the data-shaped reminder (sibling ref + discard hint).
          const footer = this.shallowPairFooter(session, candidate)
          const reducedText = footer === undefined
            ? output.text
            : `${output.text}\n\n${footer}`
          const plan = this.plan(
            candidate,
            [{ ...textBlock, text: reducedText }],
            sourceSeq,
            output.reducer,
            'fresh',
            'fresh',
            undefined,
            view,
            {
              noNetSavingsGuard: policy.presetOptions?.noNetSavingsGuard === true,
              ...(output.elidedLines === undefined ? {} : { elidedLines: output.elidedLines }),
            },
          )
          if (plan !== null && plan.charsAfter <= charsForTokens(policy.freshTargetTokens)) return plan
        }
        if (budgetChars === 1) break
        budgetChars = Math.max(1, Math.floor(budgetChars / 2))
      }
    }

    return this.planAggregate(
      candidate,
      session,
      view,
      'fresh-whole-result',
      'fresh',
      policy.freshTargetTokens,
      'fresh',
    )
  }

  private planAggregate(
    candidate: SnapshotCandidate,
    session: Session,
    view: CompactionTokenView,
    reducer = 'fresh-step-aggregate',
    stage: PruneStage = 'fresh',
    targetTokens?: number,
    component: CompressionAuditComponent = 'aggregate',
    historyMode?: HistoryMode,
  ): PlannedReplacement | null {
    if (isError(candidate)) {
      return this.planErrorEvidence(
        candidate,
        session,
        view,
        stage,
        targetTokens,
        component,
        historyMode,
      )
    }
    const sourceSeq = rootToolResultSeq(session, candidate.seq)
    const sourceRef = sourceRefFn(session, sourceSeq)
    // The placeholder below is a single text block, so a rich tool result (for
    // example one carrying an image) must never reach it. The character basis
    // no longer inherits the exact-tokenizer precondition that used to reject
    // this path implicitly, so the guard has to be explicit.
    const redactedContent = viewToolResult(candidate.event.data.message).blocks as ContentBlock[]
    if (onlyTextBlocks(redactedContent) === null) return null
    const text = [
      '[Tool result reduced to satisfy the completed-step aggregate budget]',
      `tool: ${candidate.call.name}`,
      `source: ${sourceRef}`,
      `Retrieve a narrow slice via ${RUNTIME_TOOL_NAMES.RETRIEVE} if needed.`,
    ].join('\n')
    const plan = this.plan(
      candidate,
      [{ type: 'text', text }],
      sourceSeq,
      reducer,
      stage,
      component,
      historyMode,
      view,
    )
    return plan !== null && (targetTokens === undefined || plan.tokensAfter <= targetTokens)
      ? plan
      : null
  }

  /** Preserve bounded diagnostic evidence whenever an all-text error is reduced. */
  private planErrorEvidence(
    candidate: SnapshotCandidate,
    session: Session,
    view: CompactionTokenView,
    stage: PruneStage,
    targetTokens?: number,
    component: CompressionAuditComponent = 'aggregate',
    historyMode?: HistoryMode,
  ): PlannedReplacement | null {
    if (!isError(candidate)) return null
    const blocks = onlyTextBlocks(viewToolResult(candidate.event.data.message).blocks as ContentBlock[])
    if (blocks === null) return null
    const text = blocks.map(block => block.text).join('\n')
    const sourceSeq = rootToolResultSeq(session, candidate.seq)
    const sourceRef = sourceRefFn(session, sourceSeq)
    const output = historicalPlaceholder({
      toolName: candidate.call.name,
      sourceRef,
      charsBefore: codePointLength(text),
      isError: true,
      text,
      compact: false,
    })
    const input = {
      toolName: candidate.call.name,
      argumentsText: candidate.call.arguments,
      text,
      budgetChars: 1_200,
      sourceRef,
      isError: true,
    }
    if (!verifyReduction(input, output)) return null
    const plan = this.plan(
      candidate,
      [{ type: 'text', text: output.text }],
      sourceSeq,
      'error-evidence-placeholder',
      stage,
      component,
      historyMode,
      view,
    )
    return plan !== null && (targetTokens === undefined || plan.tokensAfter <= targetTokens)
      ? plan
      : null
  }

  private planHistoricalAging(
    session: Session,
    policy: CompressionPolicy,
    view: CompactionTokenView,
  ): HistoryPlanOutcome {
    const candidates = this.snapshot(session, view)
    const events = sessionEvents(session)
    const chars = candidates.map(candidate => candidate.characterPressure)
    const total = chars.reduce((sum, charsOfNode) => sum + charsOfNode, 0)
    const trigger = charsForTokens(policy.historyTriggerTokens)
    // Full-request last chance: ordinary prose, images, prompts, or schemas can
    // push the complete request past the Auto Compact deadline before the tool
    // results alone cross the profile trigger.
    const deadline = policy.microDeadlineTokens
    const lastChance = deadline !== undefined && view.totalTokens >= deadline
    if (total <= trigger && !lastChance) return { kind: 'below-profile-trigger' }

    const protectedSeqs = this.protectedHistoryCandidateSeqs(candidates, policy)
    const isUnsafe = (candidate: SnapshotCandidate): boolean => {
      if (this.isRecoveryExempt(session, candidate)) return true
      const block = onlyTextBlock(viewToolResult(candidate.event.data.message).blocks as ContentBlock[])
      return block?.text.includes('[Old tool result content cleared from active context]') === true
    }
    // Distinguish "nothing safe to touch" (recovery tool output or already
    // cleared) from "everything left is inside the protected working set":
    // both skip, but they are different operational facts.
    const safe = candidates.filter(candidate => !isUnsafe(candidate))
    const eligible: SnapshotCandidate[] = safe.filter(candidate => !protectedSeqs.has(candidate.seq))
    if (eligible.length === 0) {
      return safe.length === 0
        ? { kind: 'no-safe-candidates' }
        : { kind: 'protected-working-set' }
    }
    const planned: PlannedReplacement[] = []
    let reclaim = 0
    // All arithmetic runs on the character basis: token-named thresholds
    // enter via charsForTokens.
    const minReclaimChars = charsForTokens(policy.historyMinReclaimTokens)
    const microTarget = deadline === undefined ? undefined : Math.max(0, charsForTokens(deadline) - minReclaimChars)
    const required = Math.max(
      minReclaimChars,
      total - trigger,
      ...(microTarget === undefined ? [] : [charsForTokens(view.totalTokens) - microTarget]),
    )
    const batchTarget = microTarget === undefined
      ? minReclaimChars
      : required
    for (const candidate of eligible) {
      const resultView = viewToolResult(candidate.event.data.message)
      const block = onlyTextBlock(resultView.blocks as ContentBlock[])
      // TokenPilot-inspired R2: a read output whose file was later mutated is
      // superseded — its text can no longer match the file — so it takes the
      // small whole-result placeholder before the ordinary reducer runs.
      if (policy.presetOptions?.readState === true && block !== null && !this.ptcAgingBlocked(session)) {
        const readPath = toolCallPath(candidate.call.arguments)
        const estimatorExpired = this.state.estimatorVerdicts.get(session)?.get(candidate.seq) === true
        if (readPath !== undefined
          && (isSupersededRead(events, candidate.seq, readPath) || estimatorExpired)) {
          const plan = this.planAggregate(
            candidate,
            session,
            view,
            'superseded-read-whole-result',
            'pressure',
            undefined,
            'history',
            policy.historyMode,
          )
          if (plan === null) continue
          planned.push(plan)
          reclaim += plan.charsBefore - plan.charsAfter
          if (reclaim >= required) break
          continue
        }
      }
      const sourceSeq = rootToolResultSeq(session, candidate.seq)
      if (block === null) {
        const plan = this.planAggregate(
          candidate,
          session,
          view,
          'historical-rich-whole-result',
          'pressure',
          undefined,
          'history',
          policy.historyMode,
        )
        if (plan === null) continue
        planned.push(plan)
        reclaim += plan.charsBefore - plan.charsAfter
        if (reclaim >= required) break
        continue
      }
      const output = historicalPlaceholder({
        toolName: candidate.call.name,
        sourceRef: sourceRefFn(session, sourceSeq),
        charsBefore: codePointLength(block.text),
        isError: resultView.isError || candidate.event.data.error !== undefined,
        text: block.text,
        compact: false,
      })
      const verifyInput = {
        toolName: candidate.call.name,
        argumentsText: candidate.call.arguments,
        text: block.text,
        budgetChars: 1_200,
        sourceRef: sourceRefFn(session, sourceSeq),
        isError: resultView.isError || candidate.event.data.error !== undefined,
      }
      if (!verifyReduction(verifyInput, output)) continue
      // TokenPilot-inspired R3: when read-state semantics are on, append an
      // error/warn/info census of the omitted lines so the model keeps
      // meta-knowledge about what was dropped.
      let replacementText = output.text
      if (policy.presetOptions?.readState === true) {
        const omitted = countOmittedLines(block.text, output.text)
        const census = omitted === undefined ? undefined : clusterOmittedLines(block.text, omitted)
        if (census !== undefined) replacementText = `${output.text}
[... ${census} ...]`
      }
      const plan = this.plan(
        candidate,
        [{ ...block, text: replacementText }],
        sourceSeq,
        output.reducer,
        'pressure',
        'history',
        policy.historyMode,
        view,
        { ...(output.elidedLines === undefined ? {} : { elidedLines: output.elidedLines }) },
      )
      if (plan === null) continue
      planned.push(plan)
      reclaim += plan.charsBefore - plan.charsAfter
      if (reclaim >= required) break
    }
    // Linked batches must reach the deadline target; unlinked batches keep
    // the traditional minimum-reclaim commit threshold.
    if (reclaim >= batchTarget && planned.length > 0) return historyOutcome(planned)
    return lastChance
      ? { kind: 'cannot-reach-deadline-target', reclaim, required }
      : { kind: 'insufficient-reclaim', reclaim, required }
  }

  private protectedHistoryResultSeqs(
    session: Session,
    policy: CompressionPolicy,
    view: CompactionTokenView,
  ): Set<number> {
    const candidates = this.snapshot(session, view)
    return this.protectedHistoryCandidateSeqs(candidates, policy)
  }

  /** Select the newest completed tool calls and token tail for History-derived stages. */
  private protectedHistoryCandidateSeqs(
    candidates: readonly SnapshotCandidate[],
    policy: CompressionPolicy,
  ): Set<number> {
    const protectedSeqs = new Set<number>()
    for (let index = candidates.length - 1;
      index >= 0 && candidates.length - index <= policy.historyKeepRecentToolCalls;
      index--) {
      const candidate = candidates[index]
      if (candidate !== undefined) protectedSeqs.add(candidate.seq)
    }
    let recentChars = 0
    for (let index = candidates.length - 1;
      index >= 0 && recentChars < charsForTokens(policy.historyKeepRecentTokens);
      index--) {
      const candidate = candidates[index]
      if (candidate === undefined) continue
      protectedSeqs.add(candidate.seq)
      recentChars += candidate.characterPressure
    }
    return protectedSeqs
  }

  /** Atomically replace at most one oldest safe completed tool-call group. */
  private landOldestTailTrimGroup(
    session: Session,
    policy: CompressionPolicy,
    view: CompactionTokenView,
  ): void {
    const tailTrim = policy.tailTrim
    if (tailTrim?.enabled !== true) return
    const events = sessionEvents(session)
    if (view.currentSurfaceChars <= charsForTokens(tailTrim.triggerTokens)) {
      this.auditComponent(session, policy, 'tail-trim', 'pressure', 'skipped',
        'at-or-below-trigger', {
          measurementKind: 'characters',
          currentTokens: charsToTokens(view.currentSurfaceChars),
          triggerTokens: tailTrim.triggerTokens,
        })
      return
    }
    const surfaceCount = view.currentSurface
    const exactSurface = surfaceCount.kind === 'exact-tokenizer' ? surfaceCount : undefined
    if (!this.hasRecoveryTool(session)) {
      this.auditComponent(session, policy, 'tail-trim', 'pressure', 'skipped',
        'recovery-tool-unavailable', {
          measurementKind: 'characters',
          currentTokens: charsToTokens(view.currentSurfaceChars),
          triggerTokens: tailTrim.triggerTokens,
        })
      return
    }
    if (!hasOpenTurn(session)) {
      this.auditComponent(session, policy, 'tail-trim', 'pressure', 'skipped',
        'no-open-turn', {
          measurementKind: 'characters',
          currentTokens: charsToTokens(view.currentSurfaceChars),
          triggerTokens: tailTrim.triggerTokens,
        })
      return
    }
    const protectedResults = this.protectedHistoryResultSeqs(session, policy, view)
    const measured = new Map(view.measuredNodes.map(node => [node.seq, node.count]))
    const nodeChars = new Map(view.measuredNodes.map(node => [node.seq, node.characterPressure]))
    const heuristic = new Map(view.nodes.map(node => [node.seq, node.tokens]))
    const completedTurns = new Set<number>()
    const completedSteps = new Set<string>()
    for (const event of events) {
      if (event.type === 'turn/end') completedTurns.add(event.data.turn)
      else if (event.type === 'step/end') completedSteps.add(`${String(event.data.turn)}:${String(event.data.step)}`)
    }
    const firstCompletedSurfaceTurn = session.surface.nodes
      .map(seq => eventBySeq(events, seq))
      .filter((event): event is SessionEvent<'assistant/message'> | SessionEvent<'tool/result'> =>
        (event?.type === 'assistant/message' || event?.type === 'tool/result')
          && completedTurns.has(event.data.turn))
      .reduce<number | undefined>(
        (first, event) => first === undefined ? event.data.turn : Math.min(first, event.data.turn),
        undefined,
      )
    const nodes = [...session.surface.nodes]
    for (let index = 0; index < nodes.length; index++) {
      const assistantSeq = nodes[index]
      if (assistantSeq === undefined) continue
      const assistant = eventBySeq(events, assistantSeq)
      if (assistant?.type !== 'assistant/message'
        || assistant.data.interrupted === true
        || assistant.data.message.content.length === 0
        || assistant.data.message.content.some(block => block.type !== 'tool-call')
        || assistant.data.turn === firstCompletedSurfaceTurn
        || !completedTurns.has(assistant.data.turn)
        || !completedSteps.has(`${String(assistant.data.turn)}:${String(assistant.data.step)}`)) continue
      const calls = assistant.data.message.content as Extract<ContentBlock, { type: 'tool-call' }>[]
      if (calls.some(call => call.name === RUNTIME_TOOL_NAMES.RETRIEVE)) continue
      const callIds = calls.map(call => String(call.id))
      if (new Set(callIds).size !== callIds.length) continue
      const resultSeqs = nodes.slice(index + 1, index + 1 + calls.length)
      if (resultSeqs.length !== calls.length || resultSeqs.some(seq => protectedResults.has(seq))) continue
      const results = resultSeqs.map(seq => eventBySeq(events, seq))
      // One generation-gated triple view per result message, shared by the
      // safety gate below and the call-id pairing.
      const resultViews = results.map(event =>
        event?.type === 'tool/result' ? viewToolResult(event.data.message) : undefined)
      if (results.some((event, resultIndex): boolean => {
        const view = resultViews[resultIndex]
        if (event?.type !== 'tool/result' || view === undefined
          || event.data.turn !== assistant.data.turn || event.data.step !== assistant.data.step
          || event.data.error !== undefined) return true
        if (view.isError) return true
        // Images and other rich inner blocks stay fail-open: a TailTrim stub
        // would silently delete them from the active context.
        return (view.blocks as ContentBlock[]).some((contentBlock: ContentBlock) => contentBlock.type !== 'text')
      })) continue
      const nextSeq = nodes[index + 1 + calls.length]
      const next = nextSeq === undefined ? undefined : eventBySeq(events, nextSeq)
      if (next?.type === 'tool/result'
        && next.data.turn === assistant.data.turn
        && next.data.step === assistant.data.step) continue
      const resultIds = resultViews.map(view => view === undefined ? '' : String(view.callId))
      if (new Set(resultIds).size !== resultIds.length
        || resultIds.some((id, resultIndex) => id !== callIds[resultIndex])) continue
      const shadowedSeqs = [assistantSeq, ...resultSeqs]
      const roots = shadowedSeqs.map(seq => this.uniqueAppendRoot(session, seq))
      if (roots.some(root => root === null)) continue
      const sourceEventSeqs = roots as number[]
      if (new Set(sourceEventSeqs).size !== sourceEventSeqs.length) continue
      // Exact tokens stay telemetry-only: they are recorded when every
      // shadowed node shares the surface tokenizer identity, and derived from
      // characters otherwise. The skip decisions above and below are all
      // character-based.
      let exactTokensBefore: number | undefined
      if (exactSurface !== undefined) {
        let sum = 0
        let allExact = true
        for (const seq of shadowedSeqs) {
          const count = measured.get(seq)
          if (count?.kind !== 'exact-tokenizer'
            || count.tokenizerId !== exactSurface.tokenizerId
            || count.tokenizerRevision !== exactSurface.tokenizerRevision) {
            allExact = false
            break
          }
          sum += count.tokens
        }
        if (allExact) exactTokensBefore = sum
      }
      const charsBefore = shadowedSeqs.reduce((sum, seq) => sum + (nodeChars.get(seq) ?? 0), 0)
      const manifestSeq = events.length
      const ref = tailTrimRef(String(session.id), manifestSeq)
      const stub = tailTrimStub(ref, calls.map(call => call.name), sourceEventSeqs)
      if (stub === null) continue
      const stubChars = codePointLength(stub)
      if (stubChars <= 0
        || charsBefore - stubChars < charsForTokens(policy.historyMinReclaimTokens)) continue
      let exactTokensAfter: number | undefined
      if (exactTokensBefore !== undefined && exactSurface !== undefined) {
        const stubCount = countExactCanonicalTextFields(
          [stub],
          candidate => view.countCanonicalText(candidate),
          'TailTrim group stub',
        )
        if (stubCount.kind === 'exact-tokenizer'
          && stubCount.tokenizerId === exactSurface.tokenizerId
          && stubCount.tokenizerRevision === exactSurface.tokenizerRevision) {
          exactTokensAfter = stubCount.tokens
        }
      }
      const exact = exactTokensBefore !== undefined && exactTokensAfter !== undefined
      const tokensBefore = exactTokensBefore ?? charsToTokens(charsBefore)
      const tokensAfter = exactTokensAfter ?? charsToTokens(stubChars)
      const heuristicTokens = shadowedSeqs.reduce((sum, seq) => sum + (heuristic.get(seq) ?? 0), 0)
      const range = { start: SessionSeq(assistantSeq), end: SessionSeq(resultSeqs.at(-1) ?? assistantSeq) }
      const surfaceRange = { op: 'replace' as const, startSeq: range.start, endSeq: range.end }
      // Live-surface truth BEFORE any append: the manifest's shadowedSeqs must
      // equal the exact current surface slice of the range, and the
      // replacement's sourceEventSeqs must cover every removed node. A
      // non-contiguous subset (assistant + its results, skipping intervening
      // surface nodes) or a stale endpoint would leave an orphan manifest the
      // host rejects — skip with zero writes instead.
      const resolved = resolveTrueSpan([...session.surface.nodes].map(Number), range.start, range.end)
      if (!resolved.ok) continue
      const trueSeqs = (resolved.seqs.length > 0 ? resolved.seqs : shadowedSeqs)
        .map(seq => SessionSeq(Number(seq)))
      if (!this.reserveTailTrimBoundaryAttempt(session)) {
        this.auditComponent(session, policy, 'tail-trim', 'pressure', 'skipped',
          'already-attempted-at-request-boundary', {
            measurementKind: 'characters',
            currentTokens: charsToTokens(view.currentSurfaceChars),
            triggerTokens: tailTrim.triggerTokens,
          })
        return
      }
      const manifest = session.append('compaction/prune', {
        shadowedRange: range,
        shadowedSeqs: [...trueSeqs],
        shadowedTokenCount: heuristicTokens,
      })
      let replacement: SessionEvent<'user/message'>
      try {
        replacement = session.append('user/message', tailTrimMessage(stub), {
          surfaceOp: surfaceRange,
          sourceEventSeqs: [manifest.seq, ...trueSeqs],
        })
      } catch (error) {
        this.auditPublicationFailure(
          session,
          'pressure',
          'tail-trim',
          manifest.seq,
          error,
        )
        return
      }
      emitCompressionAudit(this.ctx.logger, {
        schemaVersion: 1,
        kind: 'rewrite',
        sessionId: String(session.id),
        profile: policy.profile,
        component: 'tail-trim',
        stage: 'pressure',
        reducer: 'pair-preserving-tail-trim',
        manifestEventType: 'compaction/prune',
        manifestSeq: manifest.seq,
        replacementSeq: replacement.seq,
        sourceSeqs: sourceEventSeqs,
        tokensBefore,
        tokensAfter,
        tokensRemoved: tokensBefore - tokensAfter,
        measurementBasis: exact ? 'exact-tokenizer' : 'characters',
        tokenizerId: exact === true && exactSurface !== undefined
          ? exactSurface.tokenizerId
          : 'characters',
        tokenizerRevision: exact === true && exactSurface !== undefined
          ? exactSurface.tokenizerRevision
          : 'chars-per-token-4.0',
      })
      // 节省统计:tail-trim 组的原文配对键(纯文本结果才登记,富内容跳过——
      // 与 land() 同口径:只记已落盘、可配对者)。
      const groupText = shadowedSeqs
        .map(seq => sessionEvents(session)[seq])
        .filter((event): event is SessionEvent<'tool/result'> => event?.type === 'tool/result')
        .map(event => flattenPlainText(viewToolResult(event.data.message).blocks as ContentBlock[]))
        .filter((text): text is string => text !== undefined)
        .join('\n')
      if (groupText.length > 0) {
        getSavingsLedger().recordSaving({
          sessionId: String(session.id),
          component: 'tail-trim',
          tokensBefore,
          tokensAfter,
          basis: exact ? 'exact-tokenizer' : 'characters',
          sourceSeq: manifestSeq,
          replacementSeq: Number(replacement.seq),
          originalText: groupText,
        })
        // T6 接线:tail-trim 组回收的持久 saving claim(与内存账本同点同值)。
        reclaimFromTailTrim({
          sessionId: String(session.id),
          tokensBefore,
          tokensAfter,
          basis: exact ? 'exact-tokenizer' : 'characters',
          replacementSeq: Number(replacement.seq),
        })
      }
      return
    }
    this.auditComponent(session, policy, 'tail-trim', 'pressure', 'skipped',
      'no-safe-eligible-tool-group', {
        measurementKind: 'characters',
        currentTokens: charsToTokens(view.currentSurfaceChars),
        triggerTokens: tailTrim.triggerTokens,
      })
  }

  private reserveTailTrimBoundaryAttempt(session: Session): boolean {
    const boundary = this.state.activeRequestBoundaries.get(session)
    if (boundary === undefined) return true
    if (this.state.tailTrimBoundaryAttempts.get(session) === boundary) return false
    this.state.tailTrimBoundaryAttempts.set(session, boundary)
    return true
  }

  private uniqueAppendRoot(session: Session, seq: number): number | null {
    const events = sessionEvents(session)
    const pending: Array<{ seq: number; depth: number }> = [{ seq, depth: 0 }]
    const visited = new Set<number>()
    const roots = new Set<number>()
    while (pending.length > 0) {
      const next = pending.pop()
      if (next === undefined || next.depth > 64 || visited.has(next.seq)) continue
      visited.add(next.seq)
      if (visited.size > 64) return null
      const event = eventBySeq(events, next.seq)
      if (event === undefined || (event.type !== 'assistant/message' && event.type !== 'tool/result')) return null
      if (event.surfaceOp === 'append') roots.add(event.seq)
      else if (typeof event.surfaceOp === 'object') {
        const sources = event.sourceEventSeqs
        if (sources === undefined || sources.length === 0) return null
        for (const source of sources) pending.push({ seq: source, depth: next.depth + 1 })
      } else return null
      if (roots.size > 1) return null
    }
    return roots.size === 1 ? [...roots][0] ?? null : null
  }

  private plan(
    candidate: SnapshotCandidate,
    content: ContentBlock[],
    sourceSeq: number,
    reducer: string,
    stage: PruneStage,
    component: CompressionAuditComponent,
    historyMode: HistoryMode | undefined,
    view: CompactionTokenView,
    options: { readonly noNetSavingsGuard?: boolean, readonly elidedLines?: number } = {},
  ): PlannedReplacement | null {
    const charsBefore = candidate.characterPressure
    const charsAfter = pressureCost(content)
    // Character proof replaces the exact-tokenizer precondition: a reduction
    // must shrink the decision surface regardless of the routed model id.
    if (charsAfter <= 0 || charsAfter >= charsBefore) return null
    // Tokens are telemetry only: exact when both sides share one bundled
    // tokenizer identity, otherwise derived from the character measurement.
    const countBefore = candidate.count
    const countAfter = countToolContent(content, view)
    const exact = countBefore.kind === 'exact-tokenizer'
      && countAfter.kind === 'exact-tokenizer'
      && countAfter.tokenizerId === countBefore.tokenizerId
      && countAfter.tokenizerRevision === countBefore.tokenizerRevision
    const tokensBefore = exact ? countBefore.tokens : charsToTokens(charsBefore)
    const tokensAfter = exact ? countAfter.tokens : charsToTokens(charsAfter)
    // TokenPilot-style no-net-savings: even when the exact tokenizer reports a
    // saving, a replacement whose text is not smaller than its original adds
    // noise without reclaiming context. Text-level because the placeholder
    // guidance lines (source refs, retrieval hints) must pay for themselves.
    if (options.noNetSavingsGuard === true) {
      const originalBlocks = onlyTextBlocks(viewToolResult(candidate.event.data.message).blocks as ContentBlock[])
      const replacementBlocks = onlyTextBlocks(content)
      if (originalBlocks !== null && replacementBlocks !== null) {
        const originalChars = originalBlocks.reduce((sum, block) => sum + codePointLength(block.text), 0)
        const replacementChars = replacementBlocks.reduce((sum, block) => sum + codePointLength(block.text), 0)
        if (replacementChars >= originalChars) return null
      }
    }
    return {
      candidate,
      content,
      sourceSeq,
      reducer,
      stage,
      component,
      ...historyMode === undefined ? {} : { historyMode },
      charsBefore,
      charsAfter,
      tokensBefore,
      tokensAfter,
      measurementBasis: exact ? 'exact-tokenizer' : 'characters',
      tokenizerId: exact ? countBefore.tokenizerId : 'characters',
      tokenizerRevision: exact ? countBefore.tokenizerRevision : 'chars-per-token-4.0',
      ...options.elidedLines === undefined ? {} : { elidedLines: options.elidedLines },
    }
  }

  private land(session: Session, plan: PlannedReplacement): PrunedEntry | null {
    const { candidate } = plan
    // F1: Net-gain gate — skip cuts that don't clear the threshold
    // F1: Net-gain gate — disabled by default (0 = pass-through, preserving old behavior)
    const minNetGain = (this.activeSettings(session) as unknown as Record<string, unknown>).minNetGain as number | undefined ?? 0
    if (minNetGain > 0 && !checkNetGain(plan.tokensBefore, plan.tokensAfter, minNetGain)) {
      return null
    }
    // 0.1.7-rc.2: the tool message's own `content` is the result block set —
    // no wrapping result block anymore. The triple view still resolves the
    // call id axis on a legacy envelope.
    const resultView = viewToolResult(candidate.event.data.message)
    const message = freezeMessage<ToolResultMessage>({
      ...candidate.event.data.message,
      content: plan.content,
    })
    const manifest = session.append('compaction/prune', {
      shadowedRange: { start: SessionSeq(candidate.seq), end: SessionSeq(candidate.seq) },
      shadowedSeqs: [SessionSeq(candidate.seq)],
      shadowedTokenCount: candidate.shadowedHeuristicTokenCount,
    })
    let replacement: SessionEvent<'tool/result'>
    try {
      replacement = session.append('tool/result', {
        ...candidate.event.data,
        message,
      }, {
        surfaceOp: { op: 'replace', startSeq: SessionSeq(candidate.seq), endSeq: SessionSeq(candidate.seq) },
        sourceEventSeqs: [SessionSeq(candidate.seq)],
      })
    } catch (error) {
      this.auditPublicationFailure(
        session,
        plan.stage,
        plan.component,
        manifest.seq,
        error,
      )
      return null
    }
    emitCompressionAudit(this.ctx.logger, {
      schemaVersion: 1,
      kind: 'rewrite',
      sessionId: String(session.id),
      profile: this.activeSettings(session).profile,
      component: plan.component,
      stage: plan.stage,
      reducer: plan.reducer,
      ...plan.historyMode === undefined ? {} : { historyMode: plan.historyMode },
      manifestEventType: 'compaction/prune',
      manifestSeq: manifest.seq,
      replacementSeq: replacement.seq,
      sourceSeqs: [plan.sourceSeq],
      tokensBefore: plan.tokensBefore,
      tokensAfter: plan.tokensAfter,
      tokensRemoved: plan.tokensBefore - plan.tokensAfter,
      measurementBasis: plan.measurementBasis,
      tokenizerId: plan.tokenizerId,
      tokenizerRevision: plan.tokenizerRevision,
      // task_4c/G7 telemetry: original-event lines the reducer elided. Audit
      // record ONLY — the replacement content is untouched by this field.
      ...plan.elidedLines === undefined ? {} : { elidedLines: plan.elidedLines },
    })
    // 节省统计:已实现的削减才入账(tokensBefore−tokensAfter,审计同源同口径);
    // 原文哈希登记,供后续全文重读/retrieve 抵消配对。
    const pairedOriginal = originalTextForSavings(candidate)
    getSavingsLedger().recordSaving({
      sessionId: String(session.id),
      component: plan.component,
      tokensBefore: plan.tokensBefore,
      tokensAfter: plan.tokensAfter,
      basis: plan.measurementBasis,
      sourceSeq: plan.sourceSeq,
      replacementSeq: Number(replacement.seq),
      ...(pairedOriginal === undefined ? {} : { originalText: pairedOriginal }),
    })
    // T6 接线:主 land 的持久 saving claim——随写随刷同步小事务,失败仅门闩
    // warn 不阻断压缩主路径(stats-sync 内部兜异常)。
    claimFromLand({
      sessionId: String(session.id),
      component: plan.component,
      tokensBefore: plan.tokensBefore,
      tokensAfter: plan.tokensAfter,
      basis: plan.measurementBasis,
      replacementSeq: Number(replacement.seq),
    })
    // F2: Append to per-cut audit index (fire-and-forget)
    appendCut({
      ts: new Date().toISOString(),
      sessionId: String(session.id),
      strategy: plan.stage === 'fresh' ? (plan.reducer.includes('skeleton') ? 'skeleton' : 'small-knife') : 'small-knife',
      component: plan.component,
      eventSeqs: [candidate.seq],
      tokensBefore: plan.tokensBefore,
      tokensAfter: plan.tokensAfter,
      netGain: plan.tokensBefore - plan.tokensAfter - 80,
      cacheRecomputeEst: 0,
      cardRef: `session://${String(session.id)}/event/${candidate.seq}`,
      profile: this.activeSettings(session).profile,
    })
    return {
      originalSeq: candidate.seq,
      sourceSeq: plan.sourceSeq,
      replacementSeq: replacement.seq,
      callId: resultView.callId as ToolCallId,
      reducer: plan.reducer,
      stage: plan.stage,
      charsBefore: plan.charsBefore,
      charsAfter: plan.charsAfter,
      tokensBefore: plan.tokensBefore,
      tokensAfter: plan.tokensAfter,
    }
  }

  private landAll(session: Session, plans: readonly PlannedReplacement[]): PrunedEntry[] {
    if (plans.length === 0) return []
    if (!this.hasRecoveryTool(session)) {
      this.warnOnce(
        session,
        'missing-context-retrieve',
        `context-compression kept original tool results because ${RUNTIME_TOOL_NAMES.RETRIEVE} is unavailable`,
      )
      return []
    }
    if (!hasOpenTurn(session)) {
      throw new Error('tool-result pruning cannot append a surface replacement outside any open turn')
    }
    const landed: PrunedEntry[] = []
    for (const plan of plans) {
      const entry = this.land(session, plan)
      if (entry === null) break
      landed.push(entry)
    }
    return landed
  }

  private hasRecoveryTool(session: Session): boolean {
    const tools = this.ctx.get('tools')
    if (tools === undefined) return false
    const agent = this.ctx.get('agents')?.get(session.id)
    return tools.get(RUNTIME_TOOL_NAMES.RETRIEVE, agent) !== undefined
  }

  private auditHistoryEvaluation(
    session: Session,
    policy: CompressionPolicy,
    view: CompactionTokenView,
    allowed: boolean,
    outcome: HistoryPlanOutcome,
  ): void {
    if (policy.historyMode === 'disabled') {
      this.auditComponent(session, policy, 'history', 'pressure', 'disabled', 'profile-policy', {
        historyMode: policy.historyMode,
      })
      return
    }
    if (!allowed && outcome.kind === 'planned') {
      // The authority gate itself refused: below the frozen micro deadline
      // (capacity-pressure) or the adaptive cost estimate rejected the batch.
      const deadlineTrigger = policy.microDeadlineTokens
      const capacity = deadlineTrigger === undefined ? session.requestContext()?.contextWindow : undefined
      const capacityTrigger = deadlineTrigger !== undefined
        ? deadlineTrigger
        : Number.isSafeInteger(capacity) && capacity !== undefined && capacity > 0
          ? Math.floor(capacity * CAPACITY_PRESSURE_RATIO)
          : undefined
      this.auditComponent(session, policy, 'history', 'pressure', 'skipped',
        policy.historyMode === 'capacity-pressure'
          ? 'below-micro-deadline' : 'adaptive-cost-rejected', {
          historyMode: policy.historyMode,
          measurementKind: 'characters',
          currentTokens: view.totalTokens,
          ...(capacityTrigger === undefined ? {} : { triggerTokens: capacityTrigger }),
        })
      return
    }
    const deadline = policy.microDeadlineTokens
    const lastChance = deadline !== undefined && view.totalTokens >= deadline
    const detail = (extra: Readonly<Record<string, number>> = {}): Readonly<{
      historyMode?: HistoryMode
      measurementKind?: 'exact-tokenizer' | 'tokenizer-estimate' | 'characters' | 'unavailable'
      currentTokens?: number
      triggerTokens?: number
      reclaimTokens?: number
      requiredTokens?: number
    }> => ({
      historyMode: policy.historyMode,
      measurementKind: 'characters',
      currentTokens: view.totalTokens,
      ...(outcome.kind === 'insufficient-reclaim' || outcome.kind === 'cannot-reach-deadline-target'
        ? { reclaimTokens: outcome.reclaim, requiredTokens: outcome.required }
        : {}),
      ...extra,
    })
    switch (outcome.kind) {
      case 'below-profile-trigger':
        this.auditComponent(session, policy, 'history', 'pressure', 'skipped',
          'below-profile-trigger', detail({ triggerTokens: policy.historyTriggerTokens }))
        return
      case 'no-safe-candidates':
        this.auditComponent(session, policy, 'history', 'pressure', 'skipped',
          'no-safe-candidates', detail({ triggerTokens: policy.historyTriggerTokens }))
        return
      case 'protected-working-set':
        this.auditComponent(session, policy, 'history', 'pressure', 'skipped',
          'protected-working-set', detail({ triggerTokens: policy.historyTriggerTokens }))
        return
      case 'insufficient-reclaim':
        this.auditComponent(session, policy, 'history', 'pressure', 'skipped',
          'insufficient-reclaim', detail({ triggerTokens: policy.historyTriggerTokens }))
        return
      case 'cannot-reach-deadline-target':
        // Planning engaged through the full-request last-chance gate; the
        // routine trigger numbers below would misdescribe why nothing landed.
        this.auditComponent(session, policy, 'history', 'pressure', 'skipped',
          'cannot-reach-deadline-target', detail(lastChance ? { triggerTokens: deadline } : {}))
        return
      case 'planned':
        // A committed batch that landed nothing means the recovery tool was
        // unavailable at landing time; a degenerate empty commit reads as an
        // unreachable target instead.
        this.auditComponent(session, policy, 'history', 'pressure', 'skipped',
          outcome.plans.length > 0 ? 'recovery-tool-unavailable' : 'insufficient-reclaim',
          detail({ triggerTokens: lastChance ? deadline : policy.historyTriggerTokens }))
        return
      /* v8 ignore next -- closed-union exhaustiveness guard */
      default:
        return assertNever(outcome, 'history plan outcome')
    }
  }

  private auditComponent(
    session: Session,
    policy: CompressionPolicy,
    component: CompressionAuditComponent,
    stage: PruneStage,
    status: CompressionAuditEvaluationStatus,
    reason: string,
    detail: Readonly<{
      historyMode?: HistoryMode
      measurementKind?: 'exact-tokenizer' | 'tokenizer-estimate' | 'characters' | 'unavailable'
      currentTokens?: number
      triggerTokens?: number
      targetTokens?: number
      reclaimTokens?: number
      requiredTokens?: number
    }> = {},
  ): void {
    emitCompressionAudit(this.ctx.logger, {
      schemaVersion: 1,
      kind: 'component-evaluation',
      sessionId: String(session.id),
      profile: policy.profile,
      component,
      stage,
      status,
      reason,
      ...detail,
    })
  }

  /** Emit the native-auto-compact audit for one summary manifest, once. */
  private emitNativeSummaryAudit(
    session: Session,
    manifestSeq: number,
    data: { provider?: unknown, model?: unknown, shadowedTokenCount?: unknown },
  ): void {
    let audited = this.auditedNativeSummaries.get(session)
    if (audited === undefined) {
      audited = new Set()
      this.auditedNativeSummaries.set(session, audited)
    }
    if (audited.has(manifestSeq)) return
    audited.add(manifestSeq)
    emitCompressionAudit(this.ctx.logger, {
      schemaVersion: 1,
      kind: 'native-auto-compact',
      sessionId: String(session.id),
      manifestEventType: 'compaction/summary',
      manifestSeq,
      reducer: 'llm-summary',
      provider: data.provider === undefined ? 'unknown' : String(data.provider),
      model: data.model === undefined ? 'unknown' : String(data.model),
      tokensBefore: typeof data.shadowedTokenCount === 'number' ? data.shadowedTokenCount : null,
      tokensAfter: null,
    })
  }

  /**
   * 0.1.5 commits Native auto-compact by reopening the Session with a seed
   * log; seed events never reach the `session/event` firehose, so scan the
   * snapshot for summary manifests the live listener could not observe.
   */
  private scanForSeededNativeSummary(session: Session): void {
    for (const event of sessionEvents(session)) {
      if (event.type === 'compaction/summary') {
        this.emitNativeSummaryAudit(session, event.seq, event.data)
      }
    }
  }

  private auditFailure(
    session: Session,
    stage: PruneStage,
    operation:
      | 'request-boundary'
      | 'terminal-pass'
      | 'policy-resolution'
      | 'summary-locator'
      | 'sediment'
      | 'publication',
    error: unknown,
  ): void {
    emitCompressionAudit(this.ctx.logger, {
      schemaVersion: 1,
      kind: 'failure',
      sessionId: String(session.id),
      stage,
      operation,
      errorName: error instanceof Error ? error.name : 'UnknownError',
      // T33:错误消息是审计面唯一自由文本——首行+截断净化后再进任何记录面。
      errorMessage: sanitizeAuditMessage(error),
    })
  }

  private auditPublicationFailure(
    session: Session,
    stage: PruneStage,
    component: CompressionAuditComponent,
    manifestSeq: number,
    error: unknown,
  ): void {
    emitCompressionAudit(this.ctx.logger, {
      schemaVersion: 1,
      kind: 'failure',
      sessionId: String(session.id),
      stage,
      operation: 'publication',
      component,
      manifestSeq,
      errorName: error instanceof Error ? error.name : 'UnknownError',
      errorMessage: 'surface replacement append failed after compaction/prune committed',
    })
  }

  private warnExactUnavailable(
    session: Session,
    view: CompactionTokenView,
    gate: 'native' | 'fresh' | 'aggregate' | 'history' | 'tailtrim',
  ): void {
    const provider = view.providerRoute ?? 'unbound-provider'
    const model = view.modelId ?? 'unbound-model'
    this.warnOnce(
      session,
      `exact-tokenizer:${gate}:${provider}\0${model}`,
      'context-compression %s is measuring on the character basis: exact tokenizer counts are unavailable for %s/%s',
      gate,
      provider,
      model,
    )
  }

  private warnOnce(
    session: Session,
    key: string,
    message: string,
    ...args: unknown[]
  ): void {
    let warned = this.state.warnedFailures.get(session)
    if (warned === undefined) {
      warned = new Set()
      this.state.warnedFailures.set(session, warned)
    }
    if (warned.has(key)) return
    warned.add(key)
    this.ctx.logger.warn(message, ...args)
  }

}

export default ToolResultPruner
