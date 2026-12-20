/**
 * Breakpoint index (plan cci-breakpoint-hot-compression, Phase 1).
 *
 * A breakpoint ("anchor") is an event group that MUST stay verbatim: a failure
 * line, a real human user message, a write-family result, an existing cleaning
 * stub / CCI card, or a progress-board injection. Anchors are barriers: the
 * contiguous, complete tool-round groups between them are candidate
 * compression units.
 *
 * The module is a pure function over a projected event list — it never touches
 * a session, a model, or disk — and every unit must still pass
 * `classifySpan() === 'plain'`. A unit that would split a call/result pair is
 * DROPPED, not narrowed: "rather compress less than break pairing".
 *
 * Anchor predicates reuse the production judgements on purpose
 * (`verbatimFailureLines`, `isHumanUser`, `isWriteToolName`, the noise-stub
 * labels); this module adds ordering and segmentation, not new semantics.
 *
 * @module runtime/breakpoint
 */
import { estimateTokens } from '../sediment-card.ts'
import { classifySpan, type SpanShape } from '../sediment-publish.ts'
import { closeRounds, type SurfaceEvent } from '../sediment-span.ts'
import { isWriteToolName } from '../triage/masks.ts'
import { verbatimFailureLines } from '../turn-tail/delta.ts'
import { isHumanUser } from '../turn-tail/index.ts'

/** The five anchor families (spec §一). */
export type AnchorKind = 'failure' | 'user' | 'write' | 'stub' | 'board'

/** Anchors that segment units by default (`board` stays opt-in until an anchor section protects it). */
export const DEFAULT_ANCHOR_KINDS: readonly AnchorKind[] = ['failure', 'user', 'write', 'stub']

/**
 * Fixed first-line prefixes that mark an existing stub/card. Keep in sync with:
 * `noise.ts` rule labels, `tail-trim.ts` stub, `turn-tail/card.ts` HEAD and the
 * segment card head — the spec pins them and the drift test re-reads all three.
 */
export const BREAKPOINT_STUB_PREFIXES = [
  '[superseded-read 已折叠]',
  '[progress-notice 已折叠]',
  '[runtime-context 已折叠]',
  '[TailTrim: completed tool-call group]',
  'CCI turn 尾卡',
  'CCI 分段卡',
] as const

/** One event as the breakpoint planner sees it (projection + provenance). */
export interface BreakpointEvent extends SurfaceEvent {
  readonly source?: {
    readonly kind?: unknown
    readonly form?: unknown
    readonly rpcId?: unknown
    readonly summary?: unknown
  }
}

/** One breakpoint: the seq that must stay verbatim and why. */
export interface Anchor {
  readonly seq: number
  readonly kind: AnchorKind
  readonly toolName?: string
}

/** A compressible unit: contiguous complete round groups, no anchor inside. */
export interface BreakpointUnit {
  readonly startSeq: number
  readonly endSeq: number
  /** Every surface seq in the positional span (injected messages included). */
  readonly seqs: readonly number[]
  readonly tokens: number
  readonly shape: SpanShape
  readonly rounds: number
}

/** A candidate unit refused by the pairing guard, kept for one-line diagnosis. */
export interface BreakpointDrop {
  readonly startSeq: number
  readonly endSeq: number
  readonly seqs: readonly number[]
  readonly shape: SpanShape
  readonly rounds: number
}

export interface BreakpointPlan {
  readonly anchors: readonly Anchor[]
  readonly units: readonly BreakpointUnit[]
  /** Non-plain candidates, dropped rather than narrowed (observability only). */
  readonly dropped: readonly BreakpointDrop[]
}

/** Planner input: this turn's projection, the live surface order, and knobs. */
export interface BreakpointInput {
  readonly events: readonly BreakpointEvent[]
  /** Live surface node seqs, in order — units are only made of these. */
  readonly seqs: readonly number[]
  /** Which anchors segment (default {@link DEFAULT_ANCHOR_KINDS}). */
  readonly anchorKinds?: readonly AnchorKind[]
  /** Raw snapshot for the pairing guard (defaults to `events`). */
  readonly snapshot?: readonly unknown[]
}

/** Evaluators injected for tests; production always uses the real ones. */
export interface BreakpointEvaluators {
  readonly classify?: (seqs: readonly number[]) => SpanShape
}

/** Anchors of one event, or null when it is ordinary compressible content. */
export function anchorOf(event: BreakpointEvent): Anchor | null {
  const text = event.text ?? ''
  const head = text.trimStart()
  for (const prefix of BREAKPOINT_STUB_PREFIXES) {
    if (head.startsWith(prefix)) return { seq: event.seq, kind: 'stub' }
  }
  if (event.type === 'user/message') {
    if (isHumanUser(event)) return { seq: event.seq, kind: 'user' }
    if (event.source?.kind === 'plugin:dsh-progress-union' && event.source.form !== 'notice') {
      return { seq: event.seq, kind: 'board' }
    }
    return null
  }
  if (event.isError === true) return { seq: event.seq, kind: 'failure' }
  if (failureLinesOf(event).length > 0) return { seq: event.seq, kind: 'failure' }
  if (event.type === 'tool/result' && typeof event.toolName === 'string' && isWriteToolName(event.toolName)) {
    return { seq: event.seq, kind: 'write', toolName: event.toolName }
  }
  return null
}

/** The verbatim failure lines this event would contribute to a card. */
function failureLinesOf(event: BreakpointEvent): string[] {
  if (event.type !== 'tool/result' && event.type !== 'assistant/message') return []
  return verbatimFailureLines(
    event.text ?? '',
    event.seq,
    event.type === 'assistant/message' ? 'assistant' : 'tool',
    undefined,
  )
}

/**
 * Index breakpoints and the units between them.
 *
 * @param input - projection, live surface order and knobs.
 * @param evaluators - optional overrides (tests only).
 * @returns anchors and pairing-safe units, both seq ascending.
 */
export function planBreakpoints(
  input: BreakpointInput,
  evaluators: BreakpointEvaluators = {},
): BreakpointPlan {
  const order = new Map<number, number>()
  input.seqs.forEach((seq, index) => {
    if (!order.has(seq)) order.set(seq, index)
  })
  const visible = input.events
    .filter(event => order.has(event.seq))
    .slice()
    .sort((left, right) => (order.get(left.seq) ?? 0) - (order.get(right.seq) ?? 0))

  const kinds = new Set<AnchorKind>(input.anchorKinds ?? DEFAULT_ANCHOR_KINDS)
  const anchors: Anchor[] = []
  for (const event of visible) {
    const anchor = anchorOf(event)
    if (anchor !== null && kinds.has(anchor.kind)) anchors.push(anchor)
  }
  const anchorSeqs = new Set(anchors.map(anchor => anchor.seq))
  const classify = evaluators.classify
    ?? ((seqs: readonly number[]) => classifySpan(input.snapshot ?? input.events, seqs))

  const units: BreakpointUnit[] = []
  const dropped: BreakpointDrop[] = []
  const rounds = closeRounds(visible)
  let start = -1
  let end = -1
  let groups = 0
  let cursor = -1

  const hasAnchorBetween = (from: number, to: number): boolean => {
    for (let index = Math.max(0, from); index <= to && index < visible.length; index += 1) {
      const event = visible[index]
      if (event !== undefined && anchorSeqs.has(event.seq)) return true
    }
    return false
  }

  const flush = (): void => {
    if (start < 0 || end < start) {
      start = -1
      end = -1
      groups = 0
      return
    }
    const slice = visible.slice(start, end + 1)
    const seqs = slice.map(event => event.seq)
    const tokens = slice.reduce((sum, event) => sum + estimateTokens(event.text ?? ''), 0)
    const shape = classify(seqs)
    const first = seqs[0] as number
    const last = seqs[seqs.length - 1] as number
    if (shape === 'plain') units.push({ startSeq: first, endSeq: last, seqs, tokens, shape, rounds: groups })
    else dropped.push({ startSeq: first, endSeq: last, seqs, shape, rounds: groups })
    start = -1
    end = -1
    groups = 0
  }

  for (const round of rounds) {
    // An anchor between the previous group and this one ends the unit here.
    if (start >= 0 && hasAnchorBetween(cursor + 1, round.start)) flush()
    // A round that CONTAINS an anchor is itself uncompressible and also a barrier.
    if (hasAnchorBetween(round.start, round.end)) {
      flush()
      cursor = round.end
      continue
    }
    if (start < 0) start = round.start
    end = round.end
    groups += 1
    cursor = round.end
  }
  flush()

  return { anchors, units, dropped }
}

/** One-line summary used by tests and the future audit line. */
export function breakpointSummary(plan: BreakpointPlan): string {
  const unitTokens = plan.units.reduce((sum, unit) => sum + unit.tokens, 0)
  return `anchors=${plan.anchors.length} units=${plan.units.length} unitTokens=${unitTokens} dropped=${plan.dropped.length}`
}