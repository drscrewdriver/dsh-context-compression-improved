/**
 * Digest-assembling compaction engine.
 *
 * This class is the ONLY thing that replaces a Host package in the generated
 * composition: the overlay row's `name` points here while `digestEnabled` is
 * true. It overrides exactly one member — `summarize`, the documented
 * extension point — and inherits replay, durable marker, locking, pricing and
 * shrink assertions unchanged.
 *
 * The returned result is deliberately UNMARKED (`llmStreamCall` absent): the
 * assembly may have made zero model calls, or several during the pre-compute
 * phase, so claiming "exactly one call through this context's llm seam" would
 * be a lie the pricing side would believe.
 *
 * @module dsh-context-compression-improved/compaction
 */
import { BasicCompactionEngine } from '@deepseek-ai/dsh-compaction-basic'
import { assembleDigests, type AssembleInput, type AssembleOutcome } from './runtime/digest/assemble.ts'
import { projectContentText } from './runtime/digest/ingest.ts'
import { humanUserEntriesOf, renderProtectedUserSection } from './runtime/digest/protected-user.ts'
import { isPassThrough, loadCheckpointPredicate, splitPassThrough } from './runtime/digest/passthrough.ts'
import {
  digestConfigFor,
  recordLastCompaction,
  takeDigestForceLive,
  type DigestConfig,
} from './runtime/digest/runtime.ts'
import { digestStoreFor } from './runtime/digest/store.ts'

// Resolve the Host's checkpoint predicate once; the marker-shape check covers
// a host that cannot resolve the package, so this never blocks a decision.
void loadCheckpointPredicate()

/** The unmarked summary shape this engine produces. */
export interface DigestCompactionSummary {
  readonly summary: { type: 'text', text: string }[]
  readonly provider: string
  readonly model: string
  readonly maxTokens?: number
}

/** Extra knobs for one assembly (tests and the command surface). */
export interface AssembleCompactionOptions {
  /** `/ctx-compact now`: ignore the digest cache for this one call. */
  readonly forceLive?: boolean
  readonly config?: DigestConfig
}

function sessionIdOf(agent: unknown): string | undefined {
  const session = (agent as { session?: { id?: unknown } } | undefined)?.session
  const id = session?.id
  if (id === undefined || id === null) return undefined
  const text = String(id)
  return text === '' ? undefined : text
}

/**
 * Assemble one compaction summary from the digests prepared for this session.
 * @param input - the replayed region the Host wants condensed.
 * @param sessionId - owning session (the digest cache key space).
 * @param options - cache bypass and config override.
 * @returns the unmarked summary, or `null` when the caller must fall back to the Host summarizer.
 */
export async function assembleCompactionSummary(
  input: AssembleInput,
  sessionId: string | undefined,
  options: AssembleCompactionOptions = {},
): Promise<DigestCompactionSummary | null> {
  const config = options.config ?? digestConfigFor(sessionId)
  if (!config.enabled || sessionId === undefined) {
    recordLastCompaction(sessionId, { at: Date.now(), route: 'digest-disabled' })
    return null
  }
  if (options.forceLive === true) {
    recordLastCompaction(sessionId, { at: Date.now(), route: 'host-fallback', reason: 'force-live' })
    return null
  }
  const store = digestStoreFor(sessionId)
  const outcome: AssembleOutcome | null = assembleDigests(input, {
    store,
    coverageMin: config.coverageMin,
    protectedUserEnabled: config.protectedUserEnabled !== false,
  })
  if (outcome === null) {
    recordLastCompaction(sessionId, { at: Date.now(), route: 'host-fallback', reason: 'coverage-or-shrink' })
    return null
  }
  // Archive every turn this span absorbed WHOLE. A turn only partly inside the
  // span keeps its digest: a later compaction may still assemble it.
  const ids = new Set<string>()
  for (const message of input.messages) {
    const id = (message as { id?: unknown }).id
    if (typeof id === 'string') ids.add(id)
  }
  for (const entry of store.entriesFullyCoveredBy(ids)) store.markConsumed(entry.messageIds)
  recordLastCompaction(sessionId, {
    at: Date.now(),
    route: 'assembled',
    coverage: outcome.coverage,
    compressibleSourceTokens: outcome.compressibleSourceTokens,
    compressibleOutTokens: outcome.compressibleOutTokens,
    passthroughTokens: outcome.passthroughTokens,
    digestRuns: outcome.digestRuns,
    liveRuns: outcome.liveRuns,
    ruleRuns: outcome.ruleRuns,
  })
  return {
    summary: [{ type: 'text', text: outcome.text }],
    provider: 'dsh-context-compression-improved',
    model: 'digest-assembled',
    maxTokens: 0,
  }
}

/**
 * Compaction backend that assembles pre-computed turn digests when enabled and
 * defers to the Host summarizer on every other path.
 */
export default class ImprovedCompactionEngine extends BasicCompactionEngine {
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
  private async summarizeForceLive(
    input: AssembleInput,
    agent: unknown,
    signal: AbortSignal | undefined,
    config: DigestConfig,
  ): Promise<DigestCompactionSummary | null> {
    const segments = splitPassThrough(input.messages)
    const passthroughText = segments
      .filter(segment => segment.kind === 'passthrough')
      .map(segment => segment.messages.map(message => projectContentText(message.content ?? [])).join('\n\n'))
      .filter(text => text.trim() !== '')
      .join('\n\n')
    const compressible = input.messages.filter(message =>
      message.role !== 'system' && !isPassThrough(message))
    if (compressible.length === 0) return null
    const live = await super.summarize(
      { ...input, messages: compressible } as never,
      agent as never,
      signal,
    ) as unknown as { summary: readonly { type?: string, text?: string }[], provider: string, model: string }
    const liveText = live.summary
      .map(block => (block.type === 'text' && typeof block.text === 'string' ? block.text : ''))
      .filter(text => text !== '')
      .join('\n')
    if (liveText === '' && passthroughText === '') return null
    // Same verbatim section the assembled path lands (spec: one contract on
    // both surfaces). The manual `/ctx-compact now` pass rewrites the whole
    // region too, so a user's instruction must not decay into prose here.
    const protectedUser = config.protectedUserEnabled !== false
      ? renderProtectedUserSection(humanUserEntriesOf(input.messages), passthroughText.length + liveText.length)
      : undefined
    const text = [protectedUser?.text ?? '', passthroughText, liveText].filter(text => text !== '').join('\n\n')
    return {
      summary: [{ type: 'text', text }],
      provider: live.provider,
      model: live.model,
      maxTokens: 0,
    }
  }

  /**
   * Assemble when this session's digests cover the region; otherwise run the
   * Host's own one-shot summarization call.
   * @param input - replayed conversation prefix to condense.
   * @param agent - owner of the target session.
   * @param signal - optional cancellation.
   * @returns the summary result recorded with the checkpoint.
   */
  protected override async summarize(
    input: AssembleInput,
    agent: unknown,
    signal?: AbortSignal,
  ): Promise<DigestCompactionSummary> {
    const sessionId = sessionIdOf(agent)
    const forceLive = sessionId === undefined ? false : takeDigestForceLive(sessionId)
    if (forceLive && sessionId !== undefined && digestConfigFor(sessionId).enabled) {
      const merged = await this.summarizeForceLive(input, agent, signal, digestConfigFor(sessionId))
      recordLastCompaction(sessionId, {
        at: Date.now(),
        route: merged === null ? 'host-fallback' : 'assembled',
        ...(merged === null ? { reason: 'force-live-empty' } : {}),
      })
      if (merged !== null) return merged
      return await super.summarize(input as never, agent as never, signal) as unknown as DigestCompactionSummary
    }
    const assembled = await assembleCompactionSummary(input, sessionId, { forceLive: false })
    if (assembled !== null) return assembled
    // The base implementation's return type is the Host's SummaryResult union;
    // it is structurally the same unmarked branch this class returns.
    return await super.summarize(input as never, agent as never, signal) as unknown as DigestCompactionSummary
  }
}
