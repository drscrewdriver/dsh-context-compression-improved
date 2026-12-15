/**
 * Sediment orchestrator (plan cci-sedimentation-triage, Phase 3, T3.6).
 *
 * Host-agnostic by injection: the wiring site (pruner) supplies the settings
 * snapshot reader, the event reader, and the call-id map; this module owns
 * the per-session clock and the turn-end decision pipeline:
 *
 *   settings gate → clock predicate → span plan (reason gate)
 *   → triage → card build (tier gates) → rewrite guard → publish.
 *
 * With `sediment.enabled=false` (the default) the FIRST check short-circuits
 * and nothing else in this module runs — the M1 zero-drift guarantee holds by
 * construction: no event accumulation, no card, no append.
 */
import { planTurnSpan, triageSpanBlocks, type SurfaceEvent } from './sediment-span.ts'
import { buildTurnCard, estimateTokens } from './sediment-card.ts'
import { passesRewriteGuard, projectSurfaceEvent, publishSettledCard, type PublishResult } from './sediment-publish.ts'
import { SedimentClock, type CommitDecision } from './sediment-clock.ts'
import { mergeExtraPatterns, type LineRule } from './triage/signals.ts'
import { buildFoldPrompt, type FoldPrompt } from './fold-router.ts'
import type { MaskVerdict } from './triage/types.ts'
import type { SedimentMode, SedimentSettings } from './types.ts'
import { SedimentFoldBreaker } from './sediment-fold-breaker.ts'
import { recoverableView } from './retrieve.ts'

/** Minimal append-capable session face (real Session satisfies it). */
export interface SedimentSession {
  readonly id: string | number
  append(type: never, data: never, options?: never): { seq: number }
}

export interface OrchestratorOptions {
  /** Frozen per-session settings snapshot reader; undefined = not yet observed. */
  readonly settingsFor: (sessionId: string) => SedimentSettings | undefined
  /** Raw host events for one turn (including the trailing turn/end). */
  readonly eventsFor: (session: SedimentSession, turn: number) => ReadonlyArray<{
    seq: number
    type: string
    data?: Record<string, unknown>
  }>
  /** call-id → tool name/args map built by the wiring site. */
  readonly callInfoFor: (sessionId: string) => (callId: string | undefined) => { name: string; argsJson: string } | undefined
  /** Tokens on the surface AFTER the span (rewrite tail estimate). */
  readonly tailTokensFor: (session: SedimentSession, endSeq: number) => number
  readonly onLanded?: (sessionId: string, savedTokens: number, tier: string, result: PublishResult) => void
  readonly onSkip?: (sessionId: string, reason: string) => void
  /** Narrative tier 2 channel (T4.5): present only when a fold endpoint is configured. */
  readonly fold?: {
    readonly run: (sessionId: string, prompt: FoldPrompt, signal: AbortSignal) => Promise<string | undefined>
  }
  /** Feedback-loop state (T3.11): conservative arms the tightened rewrite guard. */
  readonly feedback?: () => { readonly conservative: boolean; readonly reason: string }
}

export interface TurnOutcome {
  readonly committed: boolean
  readonly reason: string
}

/**
 * The last seq of `[startSeq, endSeq]` that actually carries text.
 *
 * A card's pointer promises "the original text is here", so it must name a
 * RECOVERABLE event. `planTurnSpan` only ever ends on a projected message
 * surface (it filters `turn/end` out and never sees `step/end`), so today the
 * span end is already readable — this keeps that property true rather than
 * assumed, and covers a host that widens the projection later. `undefined`
 * when the span holds no readable event; the caller keeps `plan.endSeq` then.
 *
 * @param events - the raw events of one turn.
 * @param startSeq - the span's first seq (inclusive).
 * @param endSeq - the span's last seq (inclusive).
 * @returns the greatest readable seq inside the span, or `undefined`.
 */
export function lastReadableSeq(
  events: ReadonlyArray<{ seq: number; type: string; data?: Record<string, unknown> }>,
  startSeq: number,
  endSeq: number,
): number | undefined {
  let best: number | undefined
  for (const event of events) {
    const seq = Number(event.seq)
    if (!Number.isFinite(seq) || seq < startSeq || seq > endSeq) continue
    if (recoverableView(event as never) === null) continue
    if (best === undefined || seq > best) best = seq
  }
  return best
}

/** Compiled extra-pattern rules per session settings identity (cheap cache). */
const ruleCache = new WeakMap<SedimentSettings, readonly LineRule[]>()

function rulesFor(settings: SedimentSettings): readonly LineRule[] {
  let rules = ruleCache.get(settings)
  if (rules === undefined) {
    rules = mergeExtraPatterns(settings.extraSignalPatterns ?? [])
    ruleCache.set(settings, rules)
  }
  return rules
}

export class SedimentOrchestrator {
  private readonly clocks = new Map<string, SedimentClock>()

  private readonly breaker: SedimentFoldBreaker

  constructor(
    private readonly options: OrchestratorOptions,
    breaker: SedimentFoldBreaker = new SedimentFoldBreaker(),
  ) {
    this.breaker = breaker
  }

  clockFor(sessionId: string): SedimentClock {
    let clock = this.clocks.get(sessionId)
    if (clock === undefined) {
      clock = new SedimentClock()
      this.clocks.set(sessionId, clock)
    }
    return clock
  }

  /**
   * Entry point called by the wiring site on `turn/end`. Returns immediately
   * with reason 'disabled' when the gate is off — nothing downstream runs.
   */
  async handleTurnEnd(session: SedimentSession, turn: number, context: {
    readonly lastEventType: string | undefined
    readonly inFlightRequest: boolean
    readonly compactionOpen: boolean
    readonly officialCheckpointSeq: number | undefined
    readonly resumeFirstBatch: boolean
  }): Promise<TurnOutcome> {
    const sessionId = String(session.id)
    const settings = this.options.settingsFor(sessionId)
    if (settings === undefined || !settings.enabled) {
      return { committed: false, reason: 'disabled' }
    }
    const clock = this.clockFor(sessionId)
    const decision: CommitDecision = clock.decide({
      lastEventType: context.lastEventType,
      inFlightRequest: context.inFlightRequest,
      compactionOpen: context.compactionOpen,
      officialCheckpointSeq: context.officialCheckpointSeq,
      resumeFirstBatch: context.resumeFirstBatch,
    })
    if (!decision.ok) {
      // Consuming the yield is the clock's job: once skipped for an official
      // checkpoint, the next seam may proceed.
      if (context.officialCheckpointSeq !== undefined && decision.reason.startsWith('yield-official')) {
        clock.noteOfficialConsumed(context.officialCheckpointSeq)
      }
      this.options.onSkip?.(sessionId, decision.reason)
      return { committed: false, reason: decision.reason }
    }
    if (!clock.begin()) {
      return { committed: false, reason: 'already-committing' }
    }
    try {
      return await this.commitTurn(session, turn, settings)
    } finally {
      clock.end()
    }
  }

  private async commitTurn(
    session: SedimentSession,
    turn: number,
    settings: SedimentSettings,
  ): Promise<TurnOutcome> {
    const sessionId = String(session.id)
    const rawEvents = this.options.eventsFor(session, turn)
    const projected: SurfaceEvent[] = []
    for (const event of rawEvents) {
      const message = event.data?.message as Record<string, unknown> | undefined
      const callId = message?.toolCallId as string | undefined
      const surface = projectSurfaceEvent(event.seq, {
        type: event.type,
        data: event.data as never,
      }, this.options.callInfoFor(sessionId)(callId))
      if (surface !== null) projected.push(surface)
    }
    const plan = planTurnSpan(projected)
    if (!plan.completed) {
      this.options.onSkip?.(sessionId, 'reason-gate')
      return { committed: false, reason: 'reason-gate' }
    }
    if (plan.startSeq === null || plan.endSeq === null) {
      this.options.onSkip?.(sessionId, 'empty-span')
      return { committed: false, reason: 'empty-span' }
    }
    const triage = triageSpanBlocks(plan, rulesFor(settings))
    // Narrative mode (R4/D1): `mechanical` never calls the LLM at all;
    // `llm-first` ALWAYS asks first and only falls back to the mechanical tiers
    // when one of the three non-length conditions holds — unconfigured route,
    // no residual narrative input, or an open breaker. The closing body
    // length is deliberately NOT a skip reason any more (D1/F5b): it only
    // decides the fallback tier after the call failed.
    const mode: SedimentMode = settings.mode ?? 'mechanical'
    const routeConfigured = (settings.foldMode ?? '') !== ''
    const breakerOpen = mode === 'llm-first' && routeConfigured && this.breaker.isOpen(sessionId)
    const foldReady = mode === 'llm-first' && routeConfigured && this.options.fold !== undefined && !breakerOpen
    let foldText: string | undefined
    if (mode === 'llm-first') {
      if (!routeConfigured || this.options.fold === undefined) {
        this.options.onSkip?.(sessionId, 'llm-unconfigured')
      } else if (breakerOpen) {
        this.options.onSkip?.(sessionId, 'fold-breaker-open')
      } else {
        // Residual spans ONLY: protected/skeleton material is excluded by
        // buildFoldPrompt construction (S4). Timeout and failure are the
        // FoldRouter's fail-open contract; undefined drops the card to the
        // mechanical fallback tiers.
        const spans = triage.flatMap(result => result.residualNarrative)
        const masks = triage.map(result => result.mask).filter((mask): mask is MaskVerdict => mask !== undefined)
        const prompt = spans.length === 0
          ? null
          : buildFoldPrompt(spans, triage.flatMap(result => result.poolLines), masks)
        if (prompt === null) {
          this.options.onSkip?.(sessionId, 'fold-empty')
        } else {
          try {
            foldText = await this.options.fold!.run(sessionId, prompt, AbortSignal.timeout(20_000))
          } catch {
            foldText = undefined
            this.options.onSkip?.(sessionId, 'fold-timeout')
          }
          // An empty/whitespace answer is a failure, not a fold narrative: it
          // must not reach the card as tier `fold` (D3).
          if (foldText === undefined || foldText.trim() === '') foldText = undefined
          this.breaker.note(sessionId, foldText !== undefined)
        }
      }
    }
    const draft = buildTurnCard({
      startSeq: plan.startSeq,
      endSeq: plan.endSeq,
      triage,
      closingText: plan.closingText,
      foldAvailable: foldReady,
      ...(foldText === undefined ? {} : { foldText }),
      minClosingTokens: settings.minClosingTokens,
      // A card that cannot be opened is a dead end: cite the session and the
      // span's last READABLE seq so the head carries a handle that resolves
      // (the span always ends on the turn seam, which has no body of its own).
      sessionId,
      pointerSeq: lastReadableSeq(rawEvents, plan.startSeq, plan.endSeq) ?? plan.endSeq,
    })
    if (draft === null) {
      this.options.onSkip?.(sessionId, 'tier-skip')
      return { committed: false, reason: 'tier-skip' }
    }
    const tailTokens = this.options.tailTokensFor(session, plan.endSeq)
    // T3.11: a conservative gate (net-negative streak) tightens the rewrite
    // guard to ≥5x — cuts must clearly pay for the tail they invalidate.
    const feedback = this.options.feedback?.() ?? { conservative: false, reason: 'ok' }
    const guardRatio = feedback.conservative
      ? Math.max(settings.rewriteGuardRatio, 5)
      : settings.rewriteGuardRatio
    if (!passesRewriteGuard(draft, tailTokens, guardRatio)) {
      this.options.onSkip?.(sessionId, feedback.conservative ? `rewrite-guard-conservative:${feedback.reason}` : 'rewrite-guard')
      return { committed: false, reason: 'rewrite-guard' }
    }
    const result = publishSettledCard(session as never, draft, {
      startSeq: plan.startSeq,
      endSeq: plan.endSeq,
      shadowedSeqs: plan.blocks.map(block => block.seq),
    })
    if (result.ok) {
      this.options.onLanded?.(sessionId, draft.sourceTokens - draft.retainedTokens, draft.narrativeTier, result)
    } else {
      this.options.onSkip?.(sessionId, result.reason)
    }
    return { committed: result.ok, reason: result.reason }
  }
}

/** Re-exported for the wiring site's tail estimate fallback (kept single-sourced). */
export { estimateTokens }
