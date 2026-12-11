import "./types.js";
import { BasicCompactionEngine } from "@deepseek-ai/dsh-compaction-basic";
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
  /**
   * Verbatim human text inside the assembled summary. Absent reads as ON: the
   * section only ever ADDS human words that the summary would otherwise
   * rewrite, so an older config object (or a test fixture) gets it too.
   */
  readonly protectedUserEnabled?: boolean;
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