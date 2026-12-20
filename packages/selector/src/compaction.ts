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
import type { Agent } from '@deepseek-ai/dsh-agent'
import { BasicCompactionEngine } from '@deepseek-ai/dsh-compaction-basic'
import type { CompactionResult, CompactionTrigger } from '@deepseek-ai/dsh-compaction'
import type { Session, SessionSeq } from '@deepseek-ai/dsh-session'
import { toolPairingBalancedAfter, toolPairingBalancedBefore } from '@deepseek-ai/dsh-compaction'
import { emitCompressionAudit } from './runtime/audit.ts'
import { assembleDigests, type AssembleInput, type AssembleOutcome } from './runtime/digest/assemble.ts'
import { projectContentText } from './runtime/digest/ingest.ts'
import { isPassThrough, loadCheckpointPredicate, splitPassThrough } from './runtime/digest/passthrough.ts'
import {
  digestConfigFor,
  noteTakeoverRun,
  profileForSession,
  recordLastBand,
  recordLastCompaction,
  takeDigestForceLive,
  takeoverConfigFor,
  takeoverRunState,
  type DigestConfig,
} from './runtime/digest/runtime.ts'
import { digestStoreFor } from './runtime/digest/store.ts'
import { collectCompactBoundaries } from './runtime/takeover/boundaries.ts'
import { decideLeanTakeover, decideTakeover, takeoverReasonOf, takeoverRouteOf, type TakeoverDecision } from './runtime/takeover/decide.ts'
import { leanViewFor } from './runtime/lean/active.ts'
import { hasSystemHead, planEvents, prefixCoverage, pricedNodes, surfaceBoundaries } from './runtime/takeover/plan.ts'
import { selectCompactRange } from './runtime/takeover/select.ts'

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

/** The agent's session, when it has one. */
function sessionOf(agent: unknown): Session | undefined {
  const session = (agent as { session?: unknown } | undefined)?.session
  return typeof session === 'object' && session !== null ? session as Session : undefined
}

/** `measure()`'s total, 0 when the meter could not price the surface. */
function measureTotal(measurement: { readonly totalTokens?: unknown } | undefined): number {
  const total = measurement?.totalTokens
  return typeof total === 'number' && Number.isFinite(total) ? total : 0
}

/**
 * The turn the open compaction belongs to: the latest `turn/start` without a
 * matching `turn/end`, falling back to the last closed turn.
 */
function openTurnOf(events: readonly { readonly type?: unknown, readonly data?: unknown }[]): number | undefined {
  let open: number | undefined
  let closed: number | undefined
  for (const event of events) {
    const data = event.data
    const turn = typeof data === 'object' && data !== null ? (data as { turn?: unknown }).turn : undefined
    if (typeof turn !== 'number') continue
    if (event.type === 'turn/start') open = turn
    else if (event.type === 'turn/end') { closed = turn; open = undefined }
  }
  return open ?? closed
}

/** Pairing predicates throw on an unknown seq; an unbalanced answer is falsy. */
function safeBalance(check: () => boolean): boolean {
  try {
    return check()
  } catch {
    return false
  }
}

/** One-line error text for a warn/debug row. */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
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
  override async compactIfNeeded(agent: Agent, trigger: CompactionTrigger, signal: AbortSignal): Promise<CompactionResult | null> {
    try {
      const outcome = await this.resolveTakeover(agent, trigger, signal)
      if (outcome.kind === 'delegate') {
        this.emitTakeoverAudit(agent, outcome, trigger)
        return await this.delegateToHost(agent, trigger, signal)
      }
      if (outcome.kind === 'idle') {
        this.emitTakeoverAudit(agent, outcome, trigger)
        this.recordIdleTakeover(agent, outcome)
        return null
      }
      // A lean decision carries its own retain watermark and uses the natural
      // boundary snap: the ratio band's tail is the 20k lean retain, not the
      // takeover's configured one.
      const leanBand = outcome.band.reason.startsWith('lean-')
      return await this.runTakeover(agent, outcome, trigger, signal, leanBand
        ? { ...(outcome.band.retain === undefined ? {} : { retainTokens: outcome.band.retain }), snap: 'natural' as const }
        : undefined)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.ctx.logger.warn(`compaction takeover failed: ${message}; delegating to the Host engine`)
      return await this.delegateToHost(agent, trigger, signal)
    }
  }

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
  protected delegateToHost(agent: Agent, trigger: CompactionTrigger, signal: AbortSignal): Promise<CompactionResult | null> {
    return super.compactIfNeeded(agent, trigger, signal)
  }

  /**
   * Resolve the takeover decision for this call.
   * @param agent - agent whose session supplies the surface and the header.
   * @param trigger - pressure or context overflow.
   * @param signal - cancellation for the model-info lookup.
   * @returns the decision; never throws for a missing window (that delegates).
   */
  private async resolveTakeover(agent: Agent, trigger: CompactionTrigger, signal: AbortSignal): Promise<TakeoverDecision> {
    const sessionId = sessionIdOf(agent)
    const config = takeoverConfigFor(sessionId)
    const session = sessionOf(agent)
    const triggerName = trigger === 'context-overflow' ? 'context-overflow' : 'pressure'
    // Cheap delegations first: a disabled takeover must not even price the meter.
    if (triggerName === 'context-overflow' || !config.enabled || session === undefined) {
      return decideTakeover({
        trigger: triggerName,
        config,
        measuredTokens: 0,
        now: Date.now(),
        runsThisTurn: 0,
      })
    }
    const window = await this.takeoverWindow(session, signal)
    const measurement = this.ctx.tokenMeter.measure(session as Session)
    const nodes = pricedNodes(measurement.nodes as never)
    const events = planEvents(session)
    const turn = openTurnOf(events)
    const runs = takeoverRunState(sessionId, turn)
    const measuredTokens = measureTotal(measurement)
    // Lean tier (`leanCompactImmediate`, spec F2): the ratio policy is the OTHER
    // trigger band. While it is active it replaces the absolute bands entirely —
    // two policies firing at once is the mutual braking the plan forbids.
    const lean = leanViewFor(sessionId)
    if (lean.active && lean.compactImmediate) {
      const leanDecision = decideLeanTakeover({
        trigger: triggerName,
        enabled: true,
        ...(window.window === undefined ? {} : { window: window.window }),
        ...(window.reservedOutput === undefined ? {} : { reservedOutput: window.reservedOutput }),
        ratio: lean.ratio,
        headroom: config.headroomTokens,
        retainTokens: config.retainTokens,
        measuredTokens,
        now: Date.now(),
        ...(runs === undefined ? {} : { lastAt: runs.lastAt }),
        runsThisTurn: runs?.runs ?? 0,
        throttleMs: config.throttleMs,
        maxPerTurn: config.maxPerTurn,
      })
      recordLastBand(sessionId, {
        mode: leanDecision.band.mode,
        reason: leanDecision.band.reason,
        ...(leanDecision.band.trigger === undefined ? {} : { trigger: leanDecision.band.trigger }),
        ...(leanDecision.band.urgent === undefined ? {} : { urgent: leanDecision.band.urgent }),
        ...(leanDecision.band.retain === undefined ? {} : { retain: leanDecision.band.retain }),
        ...(leanDecision.band.pressure === undefined ? {} : { pressure: leanDecision.band.pressure }),
        ...(window.window === undefined ? {} : { windowTokens: window.window }),
        ...(window.reservedOutput === undefined ? {} : { reservedOutputTokens: window.reservedOutput }),
      })
      return leanDecision
    }
    const decision = decideTakeover({
      trigger: triggerName,
      config,
      ...(window.window === undefined ? {} : { window: window.window }),
      ...(window.reservedOutput === undefined ? {} : { reservedOutput: window.reservedOutput }),
      measuredTokens: measureTotal(measurement),
      coverageMin: digestConfigFor(sessionId).coverageMin,
      coverage: () => prefixCoverage(sessionId, nodes, events, config.retainTokens),
      now: Date.now(),
      runsThisTurn: runs?.runs ?? 0,
      ...(runs === undefined ? {} : { lastAt: runs.lastAt }),
    })
    recordLastBand(sessionId, {
      mode: decision.band.mode,
      reason: decision.band.reason,
      ...(decision.band.trigger === undefined ? {} : { trigger: decision.band.trigger }),
      ...(decision.band.urgent === undefined ? {} : { urgent: decision.band.urgent }),
      ...(decision.band.retain === undefined ? {} : { retain: decision.band.retain }),
      ...(decision.band.pressure === undefined ? {} : { pressure: decision.band.pressure }),
      ...(window.window === undefined ? {} : { windowTokens: window.window }),
      ...(window.reservedOutput === undefined ? {} : { reservedOutputTokens: window.reservedOutput }),
    })
    return decision
  }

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
  private async runTakeover(
    agent: Agent,
    decision: TakeoverDecision,
    trigger: CompactionTrigger,
    signal: AbortSignal,
    overrides?: { readonly retainTokens?: number, readonly snap?: 'natural' | 'round' | 'off' },
  ): Promise<CompactionResult | null> {
    const sessionId = sessionIdOf(agent)
    const session = sessionOf(agent)
    if (session === undefined || decision.kind !== 'compact') return null
    const config = takeoverConfigFor(sessionId)
    const prune = this.prunerService()
    if (prune?.pruneSession !== undefined) {
      try {
        prune.pruneSession(session)
      } catch (error) {
        // Pruning is an optimization here, not a requirement.
        this.ctx.logger.debug?.(`takeover prune skipped: ${errorMessage(error)}`)
      }
    }
    const measurement = this.ctx.tokenMeter.measure(session as Session)
    const nodes = pricedNodes(measurement.nodes as never)
    const events = planEvents(session)
    const balancedBefore = (seq: number): boolean => this.pairingBalancedBefore(session, seq)
    const balancedAfter = (seq: number): boolean => this.pairingBalancedAfter(session, seq)
    const candidates = collectCompactBoundaries({
      turnStarts: surfaceBoundaries(events, nodes),
    })
    const range = selectCompactRange({
      nodes,
      systemHead: hasSystemHead(events, nodes),
      retainTokens: overrides?.retainTokens ?? config.retainTokens,
      balancedBefore,
      balancedAfter,
      snap: overrides?.snap ?? config.boundarySnap,
      candidates,
    })
    const sessionKey = sessionId
    const turn = openTurnOf(events)
    if (range === null) {
      recordLastCompaction(sessionKey, {
        at: Date.now(),
        route: 'takeover-deferred',
        reason: 'no-safe-range',
        ...(decision.band.trigger === undefined ? {} : { triggerTokens: decision.band.trigger }),
        ...(decision.band.urgent === undefined ? {} : { urgentTokens: decision.band.urgent }),
        ...(decision.band.retain === undefined ? {} : { retainTokens: decision.band.retain }),
      })
      this.emitTakeoverAudit(agent, { ...decision, kind: 'idle', reason: 'no-safe-range' }, trigger)
      return null
    }
    const result = await this.compactRegion(range.start as SessionSeq, range.end as SessionSeq, agent, signal)
    const route = takeoverRouteOf(decision)
    noteTakeoverRun(sessionKey, turn, Date.now())
    recordLastCompaction(sessionKey, {
      at: Date.now(),
      route,
      ...(decision.band.trigger === undefined ? {} : { triggerTokens: decision.band.trigger }),
      ...(decision.band.urgent === undefined ? {} : { urgentTokens: decision.band.urgent }),
      retainTokens: range.retainTokens,
    })
    this.emitTakeoverAudit(agent, decision, trigger, {
      currentTokens: measureTotal(measurement),
      startSeq: range.start,
      endSeq: range.end,
      retainTokens: range.retainTokens,
    })
    return result
  }

  /** Record one declined takeover so `/ctx-compact status` can say why. */
  private recordIdleTakeover(agent: Agent, decision: TakeoverDecision): void {
    const sessionId = sessionIdOf(agent)
    if (sessionId === undefined) return
    recordLastCompaction(sessionId, {
      at: Date.now(),
      route: takeoverRouteOf(decision),
      reason: takeoverReasonOf(decision),
      ...(decision.band.trigger === undefined ? {} : { triggerTokens: decision.band.trigger }),
      ...(decision.band.urgent === undefined ? {} : { urgentTokens: decision.band.urgent }),
      ...(decision.band.retain === undefined ? {} : { retainTokens: decision.band.retain }),
    })
  }

  /** Emit one content-free takeover audit row (task_41). */
  private emitTakeoverAudit(
    agent: Agent,
    decision: TakeoverDecision,
    trigger: CompactionTrigger,
    detail: { readonly currentTokens?: number, readonly startSeq?: number, readonly endSeq?: number, readonly retainTokens?: number } = {},
  ): void {
    const sessionId = sessionIdOf(agent)
    if (sessionId === undefined) return
    emitCompressionAudit(this.ctx.logger, {
      schemaVersion: 1,
      kind: 'takeover',
      sessionId,
      profile: profileForSession(sessionId),
      stage: 'pressure',
      trigger: trigger === 'context-overflow' ? 'context-overflow' : 'pressure',
      mode: decision.band.mode,
      decision: decision.kind,
      reason: takeoverReasonOf(decision),
      ...(decision.kind === 'compact' ? { route: decision.route } : {}),
      ...(detail.currentTokens === undefined ? {} : { currentTokens: detail.currentTokens }),
      ...(decision.band.trigger === undefined ? {} : { triggerTokens: decision.band.trigger }),
      ...(decision.band.urgent === undefined ? {} : { urgentTokens: decision.band.urgent }),
      ...(detail.retainTokens === undefined && decision.band.retain === undefined ? {} : { retainTokens: detail.retainTokens ?? decision.band.retain }),
      ...(detail.startSeq === undefined ? {} : { startSeq: detail.startSeq }),
      ...(detail.endSeq === undefined ? {} : { endSeq: detail.endSeq }),
    })
  }

  /**
   * Pairing predicate before `seq`, reached through a seam so a test can supply
   * an already-valid surface (the real one needs a full Host session).
   * @param session - session whose surface is checked.
   * @param seq - cut position.
   * @returns whether the cut splits no tool-call/result pair.
   */
  protected pairingBalancedBefore(session: Session, seq: number): boolean {
    return safeBalance(() => toolPairingBalancedBefore(session, seq as SessionSeq))
  }

  /**
   * Pairing predicate after `seq` (see `pairingBalancedBefore`).
   * @param session - session whose surface is checked.
   * @param seq - cut position.
   * @returns whether the trailing cut splits no pair.
   */
  protected pairingBalancedAfter(session: Session, seq: number): boolean {
    return safeBalance(() => toolPairingBalancedAfter(session, seq as SessionSeq))
  }

  /** Resolve the window facts the band needs, or nothing when unknown. */
  private async takeoverWindow(session: Session, signal: AbortSignal): Promise<{ window?: number, reservedOutput?: number }> {
    const header = (session as { requestHeader?: () => unknown }).requestHeader
    if (typeof header !== 'function') return {}
    const config = (header.call(session) as { config?: Record<string, unknown> } | undefined)?.config
    const reserved = typeof config?.maxTokens === 'number' && Number.isFinite(config.maxTokens) ? config.maxTokens : 0
    const provider = config?.provider
    const model = config?.model
    const llm = (this.ctx as unknown as { llm?: { resolveModelInfo?: (p: string, m: string, s?: AbortSignal) => Promise<unknown> } }).llm
    if (typeof provider !== 'string' || typeof model !== 'string' || provider === '' || model === '' || llm?.resolveModelInfo === undefined) {
      return { reservedOutput: reserved }
    }
    const info = await llm.resolveModelInfo(provider, model, signal)
    const context = (info as { context?: { contextWindow?: unknown } } | undefined)?.context
    const window = typeof context?.contextWindow === 'number' && Number.isFinite(context.contextWindow) ? context.contextWindow : undefined
    return window === undefined ? { reservedOutput: reserved } : { window, reservedOutput: reserved }
  }

  /** The Host tool-result pruner, when this composition mounted one. */
  private prunerService(): { pruneSession?: (session: Session) => unknown } | undefined {
    try {
      const service = this.ctx.get('toolResultPruner') as { pruneSession?: (session: Session) => unknown } | undefined
      return service
    } catch {
      return undefined
    }
  }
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
    signal?: AbortSignal,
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
    return {
      summary: [{ type: 'text', text: [passthroughText, liveText].filter(text => text !== '').join('\n\n') }],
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
      const merged = await this.summarizeForceLive(input, agent, signal)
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
