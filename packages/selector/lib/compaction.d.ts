import "./types.js";
import { Session } from "@deepseek-ai/dsh-session";
import { BasicCompactionEngine } from "@deepseek-ai/dsh-compaction-basic";
import { CompactionResult, CompactionTrigger } from "@deepseek-ai/dsh-compaction";
import { Agent } from "@deepseek-ai/dsh-agent";
//#region src/runtime/digest/passthrough.d.ts
/** The minimal message face this module needs. */
interface PassThroughMessage {
  readonly id?: unknown;
  readonly role?: unknown;
  readonly source?: unknown;
  readonly content?: readonly unknown[];
}
//#endregion
//#region src/runtime/digest/assemble.d.ts
/** The minimal summarization-input face (structurally compatible with the Host's). */
interface AssembleInput {
  readonly messages: readonly PassThroughMessage[];
}
//#endregion
//#region src/runtime/digest/runtime.d.ts
/** Resolved digest knobs (the six keys, all defaulted). */
interface DigestConfig {
  readonly enabled: boolean;
  readonly providerKind: 'aux' | 'main';
  readonly chunkMaxTokens: number;
  readonly concurrency: number;
  readonly coverageMin: number;
  readonly budgetMs: number;
}
//#endregion
//#region src/compaction.d.ts
/** The unmarked summary shape this engine produces. */
interface DigestCompactionSummary {
  readonly summary: {
    type: 'text';
    text: string;
  }[];
  readonly provider: string;
  readonly model: string;
  readonly maxTokens?: number;
}
/** Extra knobs for one assembly (tests and the command surface). */
interface AssembleCompactionOptions {
  /** `/ctx-compact now`: ignore the digest cache for this one call. */
  readonly forceLive?: boolean;
  readonly config?: DigestConfig;
}
/**
 * Assemble one compaction summary from the digests prepared for this session.
 * @param input - the replayed region the Host wants condensed.
 * @param sessionId - owning session (the digest cache key space).
 * @param options - cache bypass and config override.
 * @returns the unmarked summary, or `null` when the caller must fall back to the Host summarizer.
 */
declare function assembleCompactionSummary(input: AssembleInput, sessionId: string | undefined, options?: AssembleCompactionOptions): Promise<DigestCompactionSummary | null>;
/**
 * Compaction backend that assembles pre-computed turn digests when enabled and
 * defers to the Host summarizer on every other path.
 */
declare class ImprovedCompactionEngine extends BasicCompactionEngine {
  /**
   * Take over the global compaction trigger (plan cci-breakpoint-hot-compression
   * Phase 5, tasks_41/42; spec §四 E3).
   *
   * The Host dispatches this member dynamically from its automatic path, so an
   * override is the supported seam. Three answers:
   *
   *   - `delegate` — run the Host implementation verbatim (overflow, takeover
   *     off, unknown window, ratio mode). Byte-identical to today.
   *   - `idle` — return `null` WITHOUT calling the Host: below the band, waiting
   *     for coverage, throttled, or out of per-turn budget.
   *   - `compact` — prune, re-measure, self-select the range and land it through
   *     `compactRegion`, so the durable marker/lock/pricing path stays the Host's.
   *
   * Every branch is fail-open: a takeover failure never costs the turn.
   * @param agent - agent whose latest routed request is measured.
   * @param trigger - pressure or provider-confirmed context overflow.
   * @param signal - cancellation forwarded to summarization.
   * @returns the compaction result, or `null` when nothing compacted.
   */
  compactIfNeeded(agent: Agent, trigger: CompactionTrigger, signal: AbortSignal): Promise<CompactionResult | null>;
  /**
   * The Host implementation, reached through one seam.
   *
   * Zero drift (task_43) means "takeover off" must produce the identical call —
   * arguments unchanged, exactly once, nothing else touched. Routing the call
   * through this member lets a test spy on that without a Host session.
   * @param agent - agent passed through untouched.
   * @param trigger - trigger passed through untouched.
   * @param signal - cancellation passed through untouched.
   * @returns the Host's own compaction result.
   */
  protected delegateToHost(agent: Agent, trigger: CompactionTrigger, signal: AbortSignal): Promise<CompactionResult | null>;
  /**
   * Resolve the takeover decision for this call.
   * @param agent - agent whose session supplies the surface and the header.
   * @param trigger - pressure or context overflow.
   * @param signal - cancellation for the model-info lookup.
   * @returns the decision; never throws for a missing window (that delegates).
   */
  private resolveTakeover;
  /**
   * Land one takeover compaction (task_42 wiring).
   *
   * Prune first (it shrinks the surface without a model call), re-measure, then
   * self-select the range so the cut lands on a natural boundary inside the
   * retained-tail band.
   * @param agent - owning agent.
   * @param decision - the `compact` decision.
   * @param trigger - pressure or context overflow.
   * @param signal - cancellation.
   * @returns the Host's compaction result, or `null` when no safe range exists.
   */
  private runTakeover;
  /** Record one declined takeover so `/ctx-compact status` can say why. */
  private recordIdleTakeover;
  /** Emit one content-free takeover audit row (task_41). */
  private emitTakeoverAudit;
  /**
   * Pairing predicate before `seq`, reached through a seam so a test can supply
   * an already-valid surface (the real one needs a full Host session).
   * @param session - session whose surface is checked.
   * @param seq - cut position.
   * @returns whether the cut splits no tool-call/result pair.
   */
  protected pairingBalancedBefore(session: Session, seq: number): boolean;
  /**
   * Pairing predicate after `seq` (see `pairingBalancedBefore`).
   * @param session - session whose surface is checked.
   * @param seq - cut position.
   * @returns whether the trailing cut splits no pair.
   */
  protected pairingBalancedAfter(session: Session, seq: number): boolean;
  /** Resolve the window facts the band needs, or nothing when unknown. */
  private takeoverWindow;
  /** The Host tool-result pruner, when this composition mounted one. */
  private prunerService;
  /**
   * `/ctx-compact now`: ignore the digest cache but STILL honour pass-through.
   *
   * The pre-compressed checkpoints are copied verbatim and the remaining
   * compressible messages go through one live Host summarization call. Both
   * halves are therefore never re-summarized, and the merged result is
   * unmarked (it is no longer a single identifiable Host call).
   * @param input - the replayed region.
   * @param agent - owning agent (forwarded to the Host summarizer).
   * @param signal - optional cancellation.
   * @returns the merged summary, or `null` when the region has nothing
   * compressible (the caller then falls back to the Host summarizer).
   */
  private summarizeForceLive;
  /**
   * Assemble when this session's digests cover the region; otherwise run the
   * Host's own one-shot summarization call.
   * @param input - replayed conversation prefix to condense.
   * @param agent - owner of the target session.
   * @param signal - optional cancellation.
   * @returns the summary result recorded with the checkpoint.
   */
  protected summarize(input: AssembleInput, agent: unknown, signal?: AbortSignal): Promise<DigestCompactionSummary>;
}
//#endregion
export { AssembleCompactionOptions, DigestCompactionSummary, assembleCompactionSummary, ImprovedCompactionEngine as default };