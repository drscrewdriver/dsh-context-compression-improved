/**
 * Turn-tail executor — the single entry point wiring site and tests share
 * (plan turntail-fix, task_3.2/spec §二).
 *
 * One `turn/end` seam does two independent things:
 *
 *   B (noise)  ALWAYS, regardless of the 450k gate and of all three switches:
 *              fold cross-turn accumulated noise (historical reads, historical
 *              progress-union reminders) into one-line stubs. The measured
 *              session held 7 notices / 2.4k tok on a surface of ~85k, which the
 *              card gate would never reach — that decoupling is the whole point
 *              of spec B6.
 *   A (card)   only when `resolveTurnTailMode` names an executor AND the
 *              window gate passes: replace this turn's assistant/tool events
 *              with the delta card (all of them, including the last round;
 *              the only exemption is A1b's mid-turn host compaction).
 *
 * Every step is fail-open and independently recorded: one failed noise run or
 * one refused card leaves the rest of the seam intact.
 *
 * @module runtime/turn-tail
 */
import { buildTurnTailCard, cardSectionsOf, type TurnTailCard } from './card.ts'
import type { ForwardPlan, ForwardProvenance } from '../forward/forward-plan.ts'
import { computeTurnDelta, type TurnDelta, type TurnDeltaEvent } from './delta.ts'
import {
  collectNoise,
  progressBoardRule,
  progressNoticeRule,
  runtimeContextRule,
  supersededReadRule,
  type NoisePlan,
  type NoiseRule,
  type NoiseScan,
} from './noise.ts'
import {
  evaluateTurnTailGate,
  isMidTurnForcedCompaction,
  resolveTurnTailFloor,
  resolveTurnTailMode,
  type CompactionProbeEvent,
  type TurnTailMode,
  type TurnTailSettingsView,
} from './decide.ts'
import { publishNoiseStub, publishTextOverSpan } from '../sediment-publish.ts'
import type { TurnTailDecision } from '../turntail-index.ts'

/** Minimal append-capable session face (a real Session satisfies it). */
export interface TurnTailSession {
  readonly id: string | number
  append(type: never, data: never, options?: never): { seq: number }
}

/** Noise switches resolved from the sediment section (spec §四). */
export interface TurnTailNoiseSettings {
  readonly progressNotice: boolean
  readonly supersededRead: boolean
  readonly keepRecent: number
  /**
   * Fold historical `runtime-context` snapshots (plan cci-breakpoint-hot-compression
   * §三.3). Default true: the snapshot re-lands every turn and accumulates.
   */
  readonly runtimeContext?: boolean
  /** Newest runtime-context snapshots kept verbatim (default 1). */
  readonly keepRecentRuntimeContext?: number
  /**
   * Fold historical progress-board injections. Default false: the raw board is
   * the only carrier until the card's own board anchor lands.
   */
  readonly progressBoard?: boolean
  /** Newest progress-board injections kept verbatim (default 1). */
  readonly keepRecentProgressBoard?: number
}

/** Everything the executor needs; the wiring site builds it per turn. */
export interface TurnTailDeps {
  readonly settings: TurnTailSettingsView
  /** Projected events of THIS turn (including the trailing turn/end). */
  readonly projectedEvents: readonly TurnDeltaEvent[]
  /** Whole-session projection + live surface, for cross-turn noise selection. */
  readonly scan: NoiseScan
  /** Events used by the A1b evasion check (whole log, not just the turn). */
  readonly compactionProbes: readonly CompactionProbeEvent[]
  readonly liveTokens: number
  readonly baselineTokens: number
  readonly contextWindow: number | undefined
  readonly noise: TurnTailNoiseSettings
  /** Tokens after the span (rewrite cost); 0 disables the guard. */
  readonly tailTokens?: number
  readonly rewriteGuardRatio?: number
  /** Narrative channel (only when intentSummary is on); fail-open to undefined. */
  readonly foldNarrative?: (delta: TurnDelta) => string | undefined
  /**
   * LLM denoise bullets for this turn (plan cci-segment-denoise). Absent/empty
   * keeps the card byte-identical to the mechanical one.
   */
  readonly semantics?: string
  /**
   * Forward view of the progress board (plan cci-forward-task-reference). Null /
   * undefined means no board: the card stays byte-identical to the mechanical one.
   */
  readonly forward?: ForwardPlan | null
  /**
   * Recorded when `forward` produced nothing, so "why is there no 后续任务 段"
   * stays answerable from the decision line alone (plan task_5.1).
   */
  readonly forwardSkipped?: ForwardProvenance
  /** Extra decision-record counters (denoise tier), optional. */
  readonly denoiseStats?: {
    readonly semanticMs?: number
    readonly waitedMs?: number
    readonly failedSegments?: number
  }
  /**
   * Seqs a landed SEGMENT card already shadows in this session (plan
   * cci-breakpoint-hot-compression, task_20). The whole-turn card must not
   * span them again: they are excluded from the delta, and a span that would
   * still start at or before the newest segment seq is refused as
   * `segment-overlap` (fail-open — the segment cards already saved the text).
   */
  readonly segmentSeqs?: readonly number[]
  readonly record?: (decision: TurnTailDecision) => void
  readonly onLanded?: (savedTokens: number, card: TurnTailCard, replacementSeq: number) => void
  readonly warn?: (reason: string, error: unknown) => void
}

export interface TurnTailOutcome {
  readonly decision: 'landed' | 'skipped'
  readonly reason: string
  readonly mode: TurnTailMode['mode']
  readonly noise: { readonly hits: number; readonly tokens: number; readonly rules: readonly string[] }
  readonly card?: TurnTailCard
  readonly replacementSeq?: number
  readonly seqsBefore?: number
}

export function noiseRules(settings: TurnTailNoiseSettings): NoiseRule[] {
  const rules: NoiseRule[] = []
  if (settings.supersededRead) rules.push(supersededReadRule())
  if (settings.progressNotice) rules.push(progressNoticeRule(settings.keepRecent))
  if (settings.runtimeContext === true) {
    rules.push(runtimeContextRule(settings.keepRecentRuntimeContext ?? 1))
  }
  if (settings.progressBoard === true) {
    rules.push(progressBoardRule(settings.keepRecentProgressBoard ?? 1))
  }
  return rules
}

/** Max noise runs folded per seam: bounds the append burst, never the pass. */
const MAX_NOISE_RUNS = 16

/** One human user message inside a shadowed span. */
export interface HumanUserMessage {
  readonly seq: number
  readonly text: string
}

/**
 * Single-point human-user discriminator (plan cci-absorb-2026-12 R2).
 *
 * Measured on the live corpus: a real user message is the only kind whose
 * `source.kind` is `'user'` AND that carries an `rpcId` (3,795/3,795). The four
 * host injections (runtime-context / plugin:* / skill-catalog / time-context)
 * fail one of the two tests, so they never enter the protected section.
 * @param event - a projected event (only type and source are read).
 * @returns true only for a real user message.
 */
export function isHumanUser(event: {
  readonly type?: unknown
  readonly source?: { readonly kind?: unknown, readonly rpcId?: unknown }
}): boolean {
  if (event.type !== 'user/message') return false
  if (event.source?.kind !== 'user') return false
  const rpcId = event.source.rpcId
  return typeof rpcId === 'string' && rpcId.length > 0
}

/**
 * The human user messages inside a shadowed span, seq ascending, order kept.
 * Filtering only: the span itself is never narrowed here (saving is kept).
 * @param events - the turn's projected events.
 * @param spanSeqs - the positional span the host will fold.
 * @returns one entry per real user message inside the span.
 */
export function humanUserEvents(
  events: readonly TurnDeltaEvent[],
  spanSeqs: readonly number[],
): HumanUserMessage[] {
  const inSpan = new Set(spanSeqs)
  return events
    .filter(event => inSpan.has(event.seq) && isHumanUser(event))
    .map(event => ({ seq: event.seq, text: event.text }))
}

/**
 * The forward block of one decision line (plan cci-forward-task-reference
 * task_5.2): the produced provenance when there is a view, the recorded skip
 * reason when there is none, and nothing at all when the caller never looked.
 * @param deps - the seam deps.
 * @returns fields to spread into a {@link TurnTailDecision}.
 */
function forwardFieldsOf(deps: TurnTailDeps): { forward?: ForwardProvenance } {
  if (deps.forward !== undefined && deps.forward !== null) return { forward: deps.forward.provenance }
  if (deps.forwardSkipped === undefined) return {}
  return { forward: deps.forwardSkipped }
}

/** Everything one plan carries beyond the outcome (landing needs the span). */
export interface TurnTailPlan {
  readonly outcome: TurnTailOutcome
  /** Non-null only when the plan reached the landing branch. */
  readonly landing?: TurnTailLanding
}

/** The publishable part of one plan. */
export interface TurnTailLanding {
  readonly turn: number
  readonly mode: TurnTailMode['mode']
  readonly text: string
  readonly card: TurnTailCard
  readonly sourceTokens: number
  readonly retainedTokens: number
  readonly saving: number
  readonly spanSeqs: readonly number[]
  readonly firstSeq: number
  readonly lastSeq: number
  readonly errorLinesCount: number
  readonly redundantCount: number
  readonly noise: { readonly hits: number; readonly tokens: number; readonly rules: readonly string[] }
}

/**
 * Plan one turn tail. Synchronous by design: it runs inside the `turn/end`
 * seam, and every branch is bounded work (no model call unless the caller
 * supplied one already-resolved narrative).
 *
 * Plan/land is split (plan cci-segment-denoise task_5.3) so the semantic tier
 * can land the SAME card later, once its residual segments finished: the plan
 * is pure, the landing is the only part that appends.
 * @param session - the owning session (used for the decision record id only).
 * @param turn - the turn being closed.
 * @param deps - projection, settings and callbacks for this turn.
 * @returns the outcome plus, when it reached the landing branch, the landing.
 */
export function planTurnTail(
  session: TurnTailSession,
  turn: number,
  deps: TurnTailDeps,
): TurnTailPlan {
  const mode = resolveTurnTailMode(deps.settings)
  const noisePlan: NoisePlan = collectNoise(
    deps.scan,
    turn,
    noiseRules(deps.noise),
  )
  const noiseSummary = {
    hits: noisePlan.hits.length,
    tokens: noisePlan.tokens,
    rules: noisePlan.rules,
  }
  // NO GATE BY DEFAULT (spec A4 corrected 2026-12-01): 450k is the HOST's global
  // compaction threshold, NOT a turn-tail trigger. Turn-tail compresses every
  // turn/end regardless of the turn index or of how small the context window is.
  // The two sediment floor keys remain as an opt-in emergency brake (either one
  // set above 0 re-enables the floor + growth gate).
  const brake = deps.settings.sediment
  const gated = (brake?.floorCapTokens ?? 0) > 0 || (brake?.floorFraction ?? 0) > 0
  const floor = gated ? resolveTurnTailFloor(deps.contextWindow, brake) : 0
  const denoiseFields = deps.denoiseStats === undefined
    ? {}
    : {
        ...(deps.denoiseStats.semanticMs === undefined ? {} : { semanticMs: deps.denoiseStats.semanticMs }),
        ...(deps.denoiseStats.waitedMs === undefined ? {} : { waitedMs: deps.denoiseStats.waitedMs }),
        ...(deps.denoiseStats.failedSegments === undefined ? {} : { failedSegments: deps.denoiseStats.failedSegments }),
      }
  const forwardFields = forwardFieldsOf(deps)
  const record = (entry: Omit<TurnTailDecision, 'ts' | 'sessionId' | 'floor' | 'liveTokens' | 'contextWindow'>): void => {
    try {
      deps.record?.({
        ts: new Date().toISOString(),
        sessionId: String(session.id),
        ...entry,
        ...forwardFields,
        ...denoiseFields,
        floor: Number.isFinite(floor) ? floor : null,
        liveTokens: deps.liveTokens,
        contextWindow: deps.contextWindow ?? null,
      })
    } catch (error) {
      deps.warn?.('record-failed', error)
    }
  }
  const skip = (
    reason: string,
    counters: { readonly errorLinesCount?: number, readonly redundantCount?: number } = {},
    noise: { readonly hits: number, readonly tokens: number, readonly rules: readonly string[] } = noiseSummary,
  ): TurnTailPlan => {
    record({
      turn,
      mode: mode.mode,
      decision: 'skipped',
      reason,
      tokensBefore: 0,
      tokensAfter: 0,
      errorLinesCount: counters.errorLinesCount ?? 0,
      redundantCount: counters.redundantCount ?? 0,
      noise,
    })
    return { outcome: { decision: 'skipped', reason, mode: mode.mode, noise } }
  }

  // A1b: the host already forced a full compaction on this turn — yield
  // completely (no card AND no noise write: MP-11 asserts zero surface writes).
  if (isMidTurnForcedCompaction(deps.compactionProbes, turn)) {
    return skip('yield-mid-turn-compaction')
  }

  // ── B: noise folding, decoupled from every gate and switch (spec B6) ──
  //
  // The surface list is maintained positionally as we fold, because the HOST
  // resolves a replacement range positionally (indexOf(start)..indexOf(end)) and
  // demands that sourceEventSeqs cite EVERY node in that positional slice. A
  // numeric [first..last] is not enough: replacement markers sit at the position
  // of what they replaced, so the slice can hold nodes outside the numeric
  // range. Real-corpus replay rejected exactly that ("sourceEventSeqs must
  // include every shadowed surface node") before this was fixed.
  let surface = [...deps.scan.surfaceSeqs]
  // Only a hit that actually landed may be excluded from the card delta: a
  // refused/failed fold leaves its events on the surface, so the card must
  // still see them (spec B1).
  const foldedSeqs = new Set<number>()
  let foldedNoise = 0
  let noiseTokens = 0
  for (const hit of noisePlan.hits.slice(0, MAX_NOISE_RUNS)) {
    try {
      const wanted = new Set(hit.seqs)
      const positions: number[] = []
      surface.forEach((seq, index) => {
        if (wanted.has(seq)) positions.push(index)
      })
      const first = positions[0]
      const last = positions[positions.length - 1]
      if (first === undefined || last === undefined) continue
      const slice = surface.slice(first, last + 1)
      const published = publishNoiseStub(session, {
        ...hit,
        start: slice[0] ?? hit.start,
        end: slice[slice.length - 1] ?? hit.end,
        seqs: slice,
      })
      if (published.ok && published.replacementSeq !== undefined) {
        foldedNoise += 1
        noiseTokens += hit.tokens
        for (const seq of hit.seqs) foldedSeqs.add(seq)
        surface = [
          ...surface.slice(0, first),
          published.replacementSeq,
          ...surface.slice(last + 1),
        ]
      } else {
        deps.warn?.(`noise-${hit.rule}:${published.reason}`, undefined)
      }
    } catch (error) {
      deps.warn?.(`noise-${hit.rule}-threw`, error)
    }
  }
  const noiseLanded = { ...noiseSummary, hits: foldedNoise, tokens: noiseTokens }

  if (mode.mode === 'off') return skip('mode-off', {}, noiseLanded)

  if (mode.mode === 'tail-trim') {
    // The single-round fallback is the existing TailTrim landing path; this
    // executor only records that the seam ran (spec A3: tailTrim keeps its
    // own executor, the card pipeline stays out of its way).
    return skip('delegated-tail-trim', {}, noiseLanded)
  }

  // Opt-in brake only. Ungated (the default) → no floor, no growth check.
  const gate = gated
    ? evaluateTurnTailGate({
        enabled: true,
        liveTokens: deps.liveTokens,
        contextWindow: deps.contextWindow,
        baselineTokens: deps.baselineTokens,
        ...(brake?.floorFraction === undefined ? {} : { floorFraction: brake.floorFraction }),
        ...(brake?.floorCapTokens === undefined ? {} : { floorCapTokens: brake.floorCapTokens }),
      })
    : null
  if (gate !== null && !gate.decision) return skip(gate.reason, {}, noiseLanded)

  // ── A: the turn card ──
  // Segment-card seqs are excluded exactly like folded noise stubs: the card
  // that owns them already carries the recall pointer, and re-shadowing them
  // would overwrite that pointer (task_20).
  const segmentSeqs = deps.segmentSeqs ?? []
  const excluded: ReadonlySet<number> = new Set<number>([
    ...foldedSeqs,
    ...segmentSeqs,
  ])
  const cardable = deps.projectedEvents.filter(event => !excluded.has(event.seq))
  const delta = computeTurnDelta(cardable, turn)
  // R2: resolve the positional span BEFORE the card, because the card must quote
  // the human user messages that this span folds away.
  const shadowed = delta.omittedSeqs.filter(seq => !excluded.has(seq)).sort((a, b) => a - b)
  // Resolve the span the host will actually shadow: the positional slice of the
  // CURRENT surface between the first and the last node this turn owns. Injected
  // user/messages (runtime context, goal continuations, kept protocol notices)
  // live between those nodes and MUST be cited, or the host refuses the
  // replacement — a real-corpus finding, not a theoretical one.
  const owned = new Set(shadowed)
  const ownedPositions: number[] = []
  surface.forEach((seq, index) => {
    if (owned.has(seq)) ownedPositions.push(index)
  })
  const firstPosition = ownedPositions[0]
  const lastPosition = ownedPositions[ownedPositions.length - 1]
  const spanSeqs = firstPosition === undefined || lastPosition === undefined
    ? []
    : surface.slice(firstPosition, lastPosition + 1)
  const firstSeq = spanSeqs[0]
  const lastSeq = spanSeqs[spanSeqs.length - 1]
  if (firstSeq === undefined || lastSeq === undefined) {
    return skip(
      'empty-span',
      { errorLinesCount: delta.errorLines.length, redundantCount: delta.redundantSeqs.length },
      noiseLanded,
    )
  }
  // Ordering invariant (task_20): the span must not contain a landed segment
  // card. The comparison is POSITIONAL, not numeric — a card appended later
  // carries a higher seq than the events it shadows, so `spanSeqs[0] >
  // lastSegmentSeq` is unsatisfiable by construction (spike finding, findings
  // §6). What matters is that the span slice contains no segment-card node: a
  // contiguous span that cannot avoid one is refused as `segment-overlap`
  // (fail-open — the segment cards already saved that text).
  if (segmentSeqs.length > 0 && firstPosition !== undefined && lastPosition !== undefined) {
    const segmentPositions = new Set<number>()
    for (const seq of segmentSeqs) {
      const position = surface.indexOf(seq)
      if (position >= 0) segmentPositions.add(position)
    }
    for (let position = firstPosition; position <= lastPosition; position += 1) {
      if (!segmentPositions.has(position)) continue
      return skip(
        'segment-overlap',
        { errorLinesCount: delta.errorLines.length, redundantCount: delta.redundantSeqs.length },
        noiseLanded,
      )
    }
  }
  const humanUsers = humanUserEvents(deps.projectedEvents, spanSeqs)
  const narrative = mode.useFold ? deps.foldNarrative?.(delta) : undefined
  const card = buildTurnTailCard(delta, narrative, deps.semantics, String(session.id), deps.forward, humanUsers)
  if (card === null) {
    // R6 three states: a rich-only turn has nothing compressible and still
    // skips; a text-only/tiny turn is empty-delta as before.
    const richOnly = delta.hasRichBlocks && delta.segments.length === 0 && delta.errorLines.length === 0
    return skip(
      richOnly ? 'rich-only' : 'empty-delta',
      { errorLinesCount: delta.errorLines.length, redundantCount: delta.redundantSeqs.length },
      noiseLanded,
    )
  }

  const saving = card.sourceTokens - card.retainedTokens
  if (saving <= 0) {
    // A card that does not shrink its span is pure cost (and would trip the
    // host-side shortening proof anyway): skip and say so.
    record({
      turn,
      mode: mode.mode,
      decision: 'skipped',
      reason: 'no-gain',
      tokensBefore: card.sourceTokens,
      tokensAfter: card.retainedTokens,
      errorLinesCount: delta.errorLines.length,
      redundantCount: delta.redundantSeqs.length,
      cardSections: cardSectionsOf(card),
      protectedUserFloorCards: card.protectedUserFloorCards,
      noise: noiseLanded,
    })
    return {
      outcome: { decision: 'skipped', reason: 'no-gain', mode: mode.mode, noise: noiseLanded },
    }
  }
  const guardRatio = deps.rewriteGuardRatio ?? 3
  const tailTokens = deps.tailTokens ?? 0
  if (!(saving > 0) || (tailTokens > 0 && saving < tailTokens * guardRatio)) {
    record({
      turn,
      mode: mode.mode,
      decision: 'skipped',
      reason: 'rewrite-guard',
      tokensBefore: card.sourceTokens,
      tokensAfter: card.retainedTokens,
      errorLinesCount: delta.errorLines.length,
      redundantCount: delta.redundantSeqs.length,
      cardSections: cardSectionsOf(card),
      protectedUserFloorCards: card.protectedUserFloorCards,
      noise: noiseLanded,
    })
    return {
      outcome: { decision: 'skipped', reason: 'rewrite-guard', mode: mode.mode, noise: noiseLanded },
    }
  }

  return {
    outcome: {
      decision: 'skipped',
      reason: 'planned',
      mode: mode.mode,
      noise: noiseLanded,
      card,
      seqsBefore: spanSeqs.length,
    },
    landing: {
      turn,
      mode: mode.mode,
      text: card.text,
      card,
      sourceTokens: card.sourceTokens,
      retainedTokens: card.retainedTokens,
      saving,
      spanSeqs,
      firstSeq,
      lastSeq,
      errorLinesCount: delta.errorLines.length,
      redundantCount: delta.redundantSeqs.length,
      noise: noiseLanded,
    },
  }
}

/**
 * Publish one planned landing (the ONLY append in the card path).
 *
 * Kept separate from planning so the semantic tier can land the same plan after
 * its residual segments resolved, and so `turn/end` stays a bounded,
 * synchronous decision when the tier is off.
 * @param session - the owning session.
 * @param plan - the plan produced by {@link planTurnTail}.
 * @param deps - the same deps the plan was built from (record/warn/onLanded).
 * @returns the published outcome (never throws).
 */
export function landTurnTail(
  session: TurnTailSession,
  plan: TurnTailPlan,
  deps: TurnTailDeps,
): TurnTailOutcome {
  const landing = plan.landing
  if (landing === undefined) return plan.outcome
  const published = publishTextOverSpan(session, landing.text, landing.sourceTokens, {
    startSeq: landing.firstSeq,
    endSeq: landing.lastSeq,
    shadowedSeqs: landing.spanSeqs,
  })
  const floor = 0
  const denoiseFields = deps.denoiseStats === undefined
    ? {}
    : {
        ...(deps.denoiseStats.semanticMs === undefined ? {} : { semanticMs: deps.denoiseStats.semanticMs }),
        ...(deps.denoiseStats.waitedMs === undefined ? {} : { waitedMs: deps.denoiseStats.waitedMs }),
        ...(deps.denoiseStats.failedSegments === undefined ? {} : { failedSegments: deps.denoiseStats.failedSegments }),
      }
  try {
    deps.record?.({
      ts: new Date().toISOString(),
      sessionId: String(session.id),
      turn: landing.turn,
      mode: landing.mode,
      decision: published.ok ? 'landed' : 'skipped',
      reason: published.reason,
      spanSeqs: [landing.firstSeq, landing.lastSeq],
      tokensBefore: landing.sourceTokens,
      tokensAfter: landing.retainedTokens,
      errorLinesCount: landing.errorLinesCount,
      redundantCount: landing.redundantCount,
      noise: landing.noise,
      ...forwardFieldsOf(deps),
      cardSections: cardSectionsOf(landing.card),
      protectedUserFloorCards: landing.card.protectedUserFloorCards,
      ...denoiseFields,
      floor,
      liveTokens: deps.liveTokens,
      contextWindow: deps.contextWindow ?? null,
    })
  } catch (error) {
    deps.warn?.('record-failed', error)
  }
  if (published.ok) {
    try {
      deps.onLanded?.(landing.saving, landing.card, published.replacementSeq ?? 0)
    } catch (error) {
      deps.warn?.('on-landed-failed', error)
    }
  } else {
    deps.warn?.(published.reason, undefined)
  }
  return {
    decision: published.ok ? 'landed' : 'skipped',
    reason: published.reason,
    mode: landing.mode,
    noise: landing.noise,
    card: landing.card,
    ...(published.replacementSeq === undefined ? {} : { replacementSeq: published.replacementSeq }),
    seqsBefore: landing.spanSeqs.length,
  }
}

/**
 * Plan and publish one turn tail in one synchronous call.
 *
 * Kept as the compatibility entry point (every existing test and the off-switch
 * path call it): with the semantic tier off this is byte-for-byte the old
 * behaviour.
 * @param session - the owning session.
 * @param turn - the turn being closed.
 * @param deps - projection, settings and callbacks for this turn.
 * @returns the published outcome.
 */
export function planAndPublishTurnTail(
  session: TurnTailSession,
  turn: number,
  deps: TurnTailDeps,
): TurnTailOutcome {
  return landTurnTail(session, planTurnTail(session, turn, deps), deps)
}
