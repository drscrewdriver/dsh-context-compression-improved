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
import { buildTurnTailCard, type TurnTailCard } from './card.ts'
import { computeTurnDelta, type TurnDelta, type TurnDeltaEvent } from './delta.ts'
import {
  collectNoise,
  progressNoticeRule,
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

function noiseRules(settings: TurnTailNoiseSettings): NoiseRule[] {
  const rules: NoiseRule[] = []
  if (settings.supersededRead) rules.push(supersededReadRule())
  if (settings.progressNotice) rules.push(progressNoticeRule(settings.keepRecent))
  return rules
}

/** Max noise runs folded per seam: bounds the append burst, never the pass. */
const MAX_NOISE_RUNS = 16

/**
 * Plan and publish one turn tail. Synchronous by design: it runs inside the
 * `turn/end` seam, and every branch is bounded work (no model call unless the
 * caller supplied one already-resolved narrative).
 */
export function planAndPublishTurnTail(
  session: TurnTailSession,
  turn: number,
  deps: TurnTailDeps,
): TurnTailOutcome {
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
  const record = (entry: Omit<TurnTailDecision, 'ts' | 'sessionId' | 'floor' | 'liveTokens' | 'contextWindow'>): void => {
    try {
      deps.record?.({
        ts: new Date().toISOString(),
        sessionId: String(session.id),
        ...entry,
        floor: Number.isFinite(floor) ? floor : null,
        liveTokens: deps.liveTokens,
        contextWindow: deps.contextWindow ?? null,
      })
    } catch (error) {
      deps.warn?.('record-failed', error)
    }
  }

  // A1b: the host already forced a full compaction on this turn — yield
  // completely (no card AND no noise write: MP-11 asserts zero surface writes).
  if (isMidTurnForcedCompaction(deps.compactionProbes, turn)) {
    record({
      turn,
      mode: mode.mode,
      decision: 'skipped',
      reason: 'yield-mid-turn-compaction',
      tokensBefore: 0,
      tokensAfter: 0,
      errorLinesCount: 0,
      redundantCount: 0,
      noise: noiseSummary,
    })
    return { decision: 'skipped', reason: 'yield-mid-turn-compaction', mode: mode.mode, noise: noiseSummary }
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

  if (mode.mode === 'off') {
    record({
      turn,
      mode: mode.mode,
      decision: 'skipped',
      reason: 'mode-off',
      tokensBefore: 0,
      tokensAfter: 0,
      errorLinesCount: 0,
      redundantCount: 0,
      noise: { ...noiseSummary, hits: foldedNoise, tokens: noiseTokens },
    })
    return {
      decision: 'skipped',
      reason: 'mode-off',
      mode: mode.mode,
      noise: { ...noiseSummary, hits: foldedNoise, tokens: noiseTokens },
    }
  }

  if (mode.mode === 'tail-trim') {
    // The single-round fallback is the existing TailTrim landing path; this
    // executor only records that the seam ran (spec A3: tailTrim keeps its
    // own executor, the card pipeline stays out of its way).
    record({
      turn,
      mode: mode.mode,
      decision: 'skipped',
      reason: 'delegated-tail-trim',
      tokensBefore: 0,
      tokensAfter: 0,
      errorLinesCount: 0,
      redundantCount: 0,
      noise: { ...noiseSummary, hits: foldedNoise, tokens: noiseTokens },
    })
    return {
      decision: 'skipped',
      reason: 'delegated-tail-trim',
      mode: mode.mode,
      noise: { ...noiseSummary, hits: foldedNoise, tokens: noiseTokens },
    }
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
  if (gate !== null && !gate.decision) {
    record({
      turn,
      mode: mode.mode,
      decision: 'skipped',
      reason: gate.reason,
      tokensBefore: 0,
      tokensAfter: 0,
      errorLinesCount: 0,
      redundantCount: 0,
      noise: { ...noiseSummary, hits: foldedNoise, tokens: noiseTokens },
    })
    return {
      decision: 'skipped',
      reason: gate.reason,
      mode: mode.mode,
      noise: { ...noiseSummary, hits: foldedNoise, tokens: noiseTokens },
    }
  }

  // ── A: the turn card ──
  const excluded = noisePlan.excludedSeqs
  const cardable = deps.projectedEvents.filter(event => !excluded.has(event.seq))
  const delta = computeTurnDelta(cardable, turn)
  const narrative = mode.useFold ? deps.foldNarrative?.(delta) : undefined
  const card = buildTurnTailCard(delta, narrative)
  if (card === null) {
    record({
      turn,
      mode: mode.mode,
      decision: 'skipped',
      reason: delta.hasRichBlocks ? 'rich-blocks' : 'empty-delta',
      tokensBefore: 0,
      tokensAfter: 0,
      errorLinesCount: delta.errorLines.length,
      redundantCount: delta.redundantSeqs.length,
      noise: { ...noiseSummary, hits: foldedNoise, tokens: noiseTokens },
    })
    return {
      decision: 'skipped',
      reason: delta.hasRichBlocks ? 'rich-blocks' : 'empty-delta',
      mode: mode.mode,
      noise: { ...noiseSummary, hits: foldedNoise, tokens: noiseTokens },
    }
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
      noise: { ...noiseSummary, hits: foldedNoise, tokens: noiseTokens },
    })
    return {
      decision: 'skipped',
      reason: 'no-gain',
      mode: mode.mode,
      noise: { ...noiseSummary, hits: foldedNoise, tokens: noiseTokens },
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
      noise: { ...noiseSummary, hits: foldedNoise, tokens: noiseTokens },
    })
    return {
      decision: 'skipped',
      reason: 'rewrite-guard',
      mode: mode.mode,
      noise: { ...noiseSummary, hits: foldedNoise, tokens: noiseTokens },
    }
  }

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
    record({
      turn,
      mode: mode.mode,
      decision: 'skipped',
      reason: 'empty-span',
      tokensBefore: card.sourceTokens,
      tokensAfter: card.retainedTokens,
      errorLinesCount: delta.errorLines.length,
      redundantCount: delta.redundantSeqs.length,
      noise: { ...noiseSummary, hits: foldedNoise, tokens: noiseTokens },
    })
    return {
      decision: 'skipped',
      reason: 'empty-span',
      mode: mode.mode,
      noise: { ...noiseSummary, hits: foldedNoise, tokens: noiseTokens },
    }
  }

  const published = publishTextOverSpan(session, card.text, card.sourceTokens, {
    startSeq: firstSeq,
    endSeq: lastSeq,
    shadowedSeqs: spanSeqs,
  })
  const decisionEntry = {
    turn,
    mode: mode.mode,
    decision: published.ok ? 'landed' as const : 'skipped' as const,
    reason: published.reason,
    spanSeqs: [firstSeq, lastSeq] as [number, number],
    tokensBefore: card.sourceTokens,
    tokensAfter: card.retainedTokens,
    errorLinesCount: delta.errorLines.length,
    redundantCount: delta.redundantSeqs.length,
    noise: { ...noiseSummary, hits: foldedNoise, tokens: noiseTokens },
  }
  record(decisionEntry)
  if (published.ok) {
    try {
      deps.onLanded?.(saving, card, published.replacementSeq ?? 0)
    } catch (error) {
      deps.warn?.('on-landed-failed', error)
    }
  } else {
    deps.warn?.(published.reason, undefined)
  }
  return {
    decision: published.ok ? 'landed' : 'skipped',
    reason: published.reason,
    mode: mode.mode,
    noise: { ...noiseSummary, hits: foldedNoise, tokens: noiseTokens },
    card,
    ...(published.replacementSeq === undefined ? {} : { replacementSeq: published.replacementSeq }),
    seqsBefore: spanSeqs.length,
  }
}
