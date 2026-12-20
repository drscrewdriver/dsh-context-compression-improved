/** Structured, content-free runtime audit records for context compression. */

import type { AdviceBand } from './tokenpilot/benefit.ts'
import type {
  CompressionPolicy,
  CompressionProfile,
  ContextCompressionSettings,
  HistoryMode,
  ResolvedConfig,
} from './types.ts'

/** Stable prefix used to locate one JSON audit record in Harness runtime logs. */
export const COMPRESSION_AUDIT_PREFIX = 'context-compression audit '

/** Compression primitive that committed one model-free surface rewrite. */
export type CompressionAuditComponent =
  | 'fresh'
  | 'aggregate'
  | 'history'
  | 'tail-trim'
  | 'native-tool-result'
  | 'dedupe'
  | 'summary-locator'
  /** Breakpoint segment card (plan cci-breakpoint-hot-compression). */
  | 'segment-card'

/** Non-mutating outcome of evaluating one component at one runtime boundary. */
export type CompressionAuditEvaluationStatus = 'disabled' | 'skipped'

interface CompressionAuditBase {
  readonly schemaVersion: 1
  readonly sessionId: string
}

/** Complete settings and deployment config frozen on first runtime observation. */
export interface CompressionPolicyFrozenAuditRecord extends CompressionAuditBase {
  readonly kind: 'policy-frozen'
  readonly settingsSource: 'host-settings' | 'plugin-config-fallback'
  /** Where the frozen Auto Compact threshold came from. */
  readonly autoCompactThresholdSource?: 'generation-config' | 'host-settings' | 'schema-default'
  /** Present when the stored document was invalid and the session froze losslessly. */
  readonly settingsInvalidFallback?: 'lossless-off'
  readonly settings: ContextCompressionSettings
  readonly deploymentConfig: ResolvedConfig
}

/** Routed request facts captured alongside one policy resolution. */
export interface CompressionRouteAuditFact {
  readonly provider: string
  readonly model: string
  readonly modality?: string
}

/** Bundled tokenizer identity backing exact counts for one route. */
export interface CompressionTokenizerAuditFact {
  readonly repository: string
  readonly revision: string
}

/** How the resolved History watermarks were derived for one Session. */
export interface CompressionCoordinationAuditFact {
  /** Frozen Auto Compact threshold percent from the settings snapshot. */
  readonly thresholdPercent: number
  /** `A = floor(C × a)`; undefined when linkage did not resolve. */
  readonly autoCompactTokens?: number
  /** `D = floor(A × 0.875)`; undefined when linkage did not resolve. */
  readonly microDeadlineTokens?: number
  /**
   * Whether History follows the Auto Compact watermark, explicit deployment
   * overrides, a mix of both, Custom manual tokens, or the fixed preset.
   */
  readonly paramSource: 'auto-compact-linked' | 'deployment-override' | 'mixed' | 'custom-manual' | 'fixed-preset'
}

/** One effective policy resolution, including context-percent capacity when used. */
export interface CompressionPolicyResolvedAuditRecord extends CompressionAuditBase {
  readonly kind: 'policy-resolved'
  readonly policy: CompressionPolicy
  readonly contextWindowTokens?: number
  /**
   * Which layer answered the context-window question (R1): the durable
   * `request/context` fold, a last-known route cache, this session's log, or
   * nothing (the blind spot). Absent on records written before R1.
   */
  readonly contextWindowSource?: 'routed' | 'last-known' | 'session-log' | 'none'
  readonly coordination?: CompressionCoordinationAuditFact
  readonly route?: CompressionRouteAuditFact
  readonly tokenizer?: CompressionTokenizerAuditFact
}

/** One committed model-free surface rewrite and its accounting. */
export interface CompressionRewriteAuditRecord extends CompressionAuditBase {
  readonly kind: 'rewrite'
  readonly profile: CompressionProfile
  readonly component: CompressionAuditComponent
  readonly stage: 'fresh' | 'pressure'
  readonly reducer: string
  readonly historyMode?: HistoryMode
  readonly manifestEventType: 'compaction/prune'
  readonly manifestSeq: number
  readonly replacementSeq: number
  readonly sourceSeqs: readonly number[]
  readonly tokensBefore: number
  readonly tokensAfter: number
  readonly tokensRemoved: number
  /**
   * Which measurement backed this record's decision and token figures:
   * 'exact-tokenizer' when both sides of the reduction carry one bundled
   * tokenizer identity, 'characters' when the proof ran on Unicode code
   * points and `tokensBefore/After` were derived at 4.0 chars per token
   * (`tokenizerId: 'characters'`, `tokenizerRevision: 'chars-per-token-4.0'`).
   */
  readonly measurementBasis: 'exact-tokenizer' | 'characters'
  readonly tokenizerId: string
  readonly tokenizerRevision: string
  /**
   * Original-event lines the reducer elided (task_4c/G7, from
   * `ReducerOutput.elidedLines` via the plan). Present when the landing
   * reducer reports it; absent for placeholder/trim rewrites. Exists so the
   * compress→retrieve M/N ratio is computable from session logs alone —
   * never printed into replacement content.
   */
  readonly elidedLines?: number
}

/** Why an enabled component did not rewrite, or why it was disabled. */
export interface CompressionComponentEvaluationAuditRecord extends CompressionAuditBase {
  readonly kind: 'component-evaluation'
  readonly profile: CompressionProfile
  readonly component: CompressionAuditComponent
  readonly stage: 'fresh' | 'pressure'
  readonly status: CompressionAuditEvaluationStatus
  readonly reason: string
  readonly historyMode?: HistoryMode
  readonly measurementKind?: 'exact-tokenizer' | 'tokenizer-estimate' | 'characters' | 'unavailable'
  readonly currentTokens?: number
  readonly triggerTokens?: number
  readonly targetTokens?: number
  /** Reclaim the planned batch reached (insufficient-reclaim family only). */
  readonly reclaimTokens?: number
  /** Reclaim the batch required (insufficient-reclaim family only). */
  readonly requiredTokens?: number
}

/** One fail-open runtime error, without prompt or tool-result content. */
export interface CompressionFailureAuditRecord extends CompressionAuditBase {
  readonly kind: 'failure'
  readonly stage: 'fresh' | 'pressure'
  readonly operation:
    | 'request-boundary'
    | 'terminal-pass'
    | 'policy-resolution'
    | 'summary-locator'
    | 'sediment'
    | 'publication'
  readonly component?: CompressionAuditComponent
  readonly manifestSeq?: number
  readonly errorName: string
  readonly errorMessage: string
}

/** One observed core Native auto-compaction summary event. */
export interface NativeAutoCompactAuditRecord extends CompressionAuditBase {
  readonly kind: 'native-auto-compact'
  readonly manifestEventType: 'compaction/summary'
  readonly manifestSeq: number
  readonly reducer: 'llm-summary'
  readonly provider: string
  readonly model: string
  readonly tokensBefore: number | null
  readonly tokensAfter: null
}

/** One Exact Sources locator block appended to a landed Auto Compact summary. */
export interface SummaryLocatorAuditRecord extends CompressionAuditBase {
  readonly kind: 'summary-locator'
  readonly profile: CompressionProfile
  readonly checkpointSeq: number
  readonly summarySeq: number
  readonly locatorChars: number
  readonly spillFiles: number
  readonly touchedFiles: number
}

/** One background estimator pass. Only numeric metadata — never prompts or keys. */
export interface EstimatorOutcomeAuditRecord extends CompressionAuditBase {
  readonly kind: 'estimator-outcome'
  readonly profile: CompressionProfile
  readonly channel: 'host' | 'direct'
  readonly sampled: number
  readonly expired: number
  readonly latencyMs: number
  readonly ok: boolean
}

/** One background relevance-advisor pass. Only numeric metadata — never prompts, keys, or content. */
export interface AdvisorOutcomeAuditRecord extends CompressionAuditBase {
  readonly kind: 'advisor-outcome'
  /** Which advisory stage produced this record. */
  readonly phase: 'summary' | 'scoring' | 'decay'
  /** LLM channel; omitted for the locally computed 'decay' phase. */
  readonly channel?: 'host' | 'direct'
  readonly ok: boolean
  /** Whether the pass found candidates to sample (scoring phase). */
  readonly sampledCount?: number
  /** Prefix-decay figure in [0, 1] (decay phase; also emitted by summary/scoring on success). */
  readonly decay?: number
  /** Weighted surface the decay was computed over, in Unicode code points. */
  readonly weightedChars?: number
  /** Turn index the pass ran at. */
  readonly turnIndex?: number
  /** Aligned failure/skip reason code (e.g. 'no-direct-endpoint', 'parse-failed'). */
  readonly reason?: string
  readonly latencyMs: number
}

/**
 * One advisory benefit-model label for a batch that LANDED. The retired review
 * gate used these bands to withhold a batch; a reduction must never block
 * automatic processing, so the band is published as advice instead. Numeric and
 * enum fields only — never content.
 */
export interface ReductionAdviceAuditRecord extends CompressionAuditBase {
  readonly kind: 'reduction-advice'
  /** Profile the advised pass ran under. */
  readonly profile: CompressionProfile
  /** Band the benefit model labelled the landed batch with. */
  readonly band: AdviceBand
  /** Landing stage the batch was priced at. */
  readonly stage: 'fresh' | 'history'
  readonly itemSeqs: readonly number[]
  /** Candidates that carried a positive recovery and were priced. */
  readonly pricedCandidates: number
  /** Largest single-candidate token mass in the batch. */
  readonly maxTokensBefore: number
  readonly tokensBefore: number
  readonly tokensAfter: number
  readonly recoveredTokens: number
  readonly penaltyTokens: number
  /** Turns of discounted recovery needed to recoup the refill penalty. */
  readonly paybackTurns?: number
  /** Discounted net benefit over the remaining session; omitted when Ŝ is unknown. */
  readonly expectedSaving?: number
  /** Turn index the batch landed at. */
  readonly turnIndex?: number
}

/** Closed version-one context-compression audit vocabulary. */
export type CompressionAuditRecord =
  | CompressionPolicyFrozenAuditRecord
  | CompressionPolicyResolvedAuditRecord
  | CompressionRewriteAuditRecord
  | CompressionComponentEvaluationAuditRecord
  | CompressionTakeoverAuditRecord
  | CompressionFailureAuditRecord
  | NativeAutoCompactAuditRecord
  | SummaryLocatorAuditRecord
  | EstimatorOutcomeAuditRecord
  | AdvisorOutcomeAuditRecord
  | ReductionAdviceAuditRecord

/**
 * One takeover decision (plan cci-breakpoint-hot-compression, task_41/42).
 *
 * Recorded for every call the engine intercepts — including the delegations and
 * the refusals — because "why did it not compact" is the question a user asks
 * when the band did not fire. Content-free: watermarks and counts only.
 */
export interface CompressionTakeoverAuditRecord extends CompressionAuditBase {
  readonly kind: 'takeover'
  readonly profile: CompressionProfile
  readonly stage: 'pressure'
  readonly trigger: 'pressure' | 'context-overflow'
  readonly mode: 'absolute' | 'ratio' | 'delegate'
  readonly decision: 'compact' | 'idle' | 'delegate'
  readonly reason: string
  readonly route?: 'early' | 'urgent'
  readonly currentTokens?: number
  readonly triggerTokens?: number
  readonly urgentTokens?: number
  readonly retainTokens?: number
  readonly coverage?: number
  readonly startSeq?: number
  readonly endSeq?: number
}

/** Minimal logger method consumed by the audit publisher. */
export interface CompressionAuditLogger {
  /**
   * Publish one informational message.
   * @param message - complete single-line audit message.
   * @returns logger-specific chaining value, if any.
   */
  info(message: string): unknown
}

/**
 * Encode one stable single-line audit message.
 * @param record - content-free structured audit record.
 * @returns the fixed prefix followed by one JSON object.
 */
export function formatCompressionAudit(record: CompressionAuditRecord): string {
  return `${COMPRESSION_AUDIT_PREFIX}${JSON.stringify(record)}`
}

/**
 * Publish one audit message through the Harness logger.
 * @param logger - current plugin logger.
 * @param record - structured record committed by the caller.
 */
export function emitCompressionAudit(
  logger: CompressionAuditLogger,
  record: CompressionAuditRecord,
): void {
  try {
    logger.info(formatCompressionAudit(record))
  }
  catch {
    // Swallow logger failures: audit publication must not roll back a committed rewrite.
  }
}

/**
 * errorMessage 审计净化（spec T33）：首行 + 控制字符折叠 + 定长截断。
 *
 * 错误消息是审计面唯一的自由文本通道——审计经宿主 logger 落盘，而统计持久层
 * 的隐私红线是"自由文本绝不入表"。本净化让这条通道从源头受限：多行堆栈、
 * 控制字符、超长消息（可能夹带内容碎片）在进入任何记录面前先被压平。
 * errorName 保持结构化（Error.name / UnknownError），不经过本净化。
 */
export const AUDIT_MESSAGE_MAX_CHARS = 200

export function sanitizeAuditMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  const firstLine = raw.split(/\r?\n/u, 1)[0] ?? ''
  const collapsed = firstLine.replace(/[\p{Cc}]/gu, ' ').trim()
  return collapsed.length > AUDIT_MESSAGE_MAX_CHARS ? collapsed.slice(0, AUDIT_MESSAGE_MAX_CHARS) : collapsed
}
