/**
 * Turn-tail card assembly (plan turntail-fix, task_1.4, spec A2).
 *
 * Fixed section order, errors first so they survive any downstream skim:
 *
 *   CCI turn 尾卡。turn <n>，区间 seq <a>-<b>；原文仍在会话日志里。
 *   错误特征（逐字）:
 *   - [stderr] ...
 *   分段:
 *   - 写 src/a.ts (seq 12-13)
 *   ...
 *   收尾正文（LLM）:          ← only with the narrative tier
 *   去冗余: <k> 个重复读/调用已折叠（seq 3, 7）
 *   Retained ≈<r> tok / source ≈<s> tok.
 *
 * `buildTurnTailCard` returns `null` for an empty delta and for rich blocks —
 * the caller then publishes nothing (fail-open, never a content-losing卡).
 *
 * @module runtime/turn-tail/card
 */
import { estimateTokens } from '../sediment-card.ts'
import { RUNTIME_TOOL_NAMES } from '../tool-names.ts'
import type { ForwardPlan } from '../forward/forward-plan.ts'
import type { TurnDelta } from './delta.ts'
import { compressSegments, type SegmentOut } from './segments.ts'

export interface TurnTailCard {
  readonly turn: number
  readonly startSeq: number
  readonly endSeq: number
  readonly head: string
  readonly errorLines: readonly string[]
  /**
   * Forward-task bullets (plan cci-forward-task-reference); empty when there is
   * no usable progress-board view. READ-ONLY echo of the card section.
   */
  readonly forwardLines: readonly string[]
  /** LLM-denoised bullets; empty when the denoise tier is off or all failed. */
  readonly semanticLines: readonly string[]
  readonly segmentLines: readonly string[]
  readonly redundancyLine: string
  readonly narrative: string
  readonly footer: string
  readonly retainedTokens: number
  readonly sourceTokens: number
  readonly text: string
}

const HEAD = 'CCI turn 尾卡'
const ERROR_HEADING = '错误特征（逐字）:'
/**
 * Forward tasks heading (plan cci-forward-task-reference task_2.1). The wording
 * is load-bearing: the section is an EXPECTATION, and without the qualifier a
 * reader (or the model, next turn) would file it under what already happened.
 */
export const FORWARD_HEADING = '后续任务（参考，非新指令）:'
/** Semantic (LLM) bullets. Absent section = byte-identical mechanical card. */
export const SEMANTIC_HEADING = '语义要点（LLM）:'
const SEGMENT_HEADING = '分段:'
const NARRATIVE_HEADING = '收尾正文（LLM）:'

/** Flatten a semantic block into card lines (bullet marker normalised). */
function semanticBullets(text: string): string[] {
  const out: string[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (line === '') continue
    if (line.startsWith('【') && line.endsWith('】')) continue
    out.push(line.startsWith('-') ? `- ${line.replace(/^[-*]\s*/u, '')}` : `- ${line}`)
  }
  return out
}

/** Redundancy footnote; empty when nothing folded. */
function redundancyLine(delta: TurnDelta): string {
  const redundant = delta.redundantSeqs
  if (redundant.length === 0) return ''
  const shown = [...new Set(redundant)].slice(0, 12).join(', ')
  const more = redundant.length > 12 ? '…' : ''
  return `去冗余: ${redundant.length} 个重复读/调用已折叠（seq ${shown}${more}）`
}

function cardSpan(delta: TurnDelta): { start: number; end: number } {
  const seqs = [...delta.omittedSeqs].sort((a, b) => a - b)
  const first = seqs[0]
  const last = seqs[seqs.length - 1]
  return { start: first ?? 0, end: last ?? 0 }
}

/**
 * Assemble the card. `null` = nothing worth (or nothing safe) to publish.
 *
 * Section order is fixed (errors first so they survive any skim), and the
 * semantic section is purely ADDITIVE: with `semantics` undefined the output is
 * byte-identical to the mechanical card (plan cci-segment-denoise checklist).
 * @param delta - this turn's mechanical delta.
 * @param narrativeText - legacy closing narrative (intentSummary tier).
 * @param semantics - LLM denoise bullets; undefined/empty keeps the section out.
 * @param sessionId - owning session id, used for the recall pointer.
 * @param forward - forward view from the progress board; null/undefined keeps
 *   the card byte-identical to the mechanical one.
 * @returns the card, or null when the turn must not be carded.
 */
export function buildTurnTailCard(
  delta: TurnDelta,
  narrativeText?: string,
  semantics?: string,
  sessionId?: string,
  forward?: ForwardPlan | null,
): TurnTailCard | null {
  if (delta.hasRichBlocks) return null
  const segments: SegmentOut[] | null = compressSegments(delta)
  if (segments === null) return null
  const semanticLines = semantics === undefined ? [] : semanticBullets(semantics)
  if (segments.length === 0 && delta.errorLines.length === 0 && semanticLines.length === 0) return null
  const span = cardSpan(delta)
  // A RECALL POINTER, not decoration: the card's whole promise is "the原文 is
  // still in the log", and a bare seq range cannot be opened by a reader or an
  // agent. The session:// form is the host's retrievable reference.
  //
  // Two defects shaped this choice, both from real corpus:
  //  1. `cardSpan().start` is min(omittedSeqs) — usually the turn's
  //     `turn/start`, which retrieve cannot serve, so every recall threw
  //     "event N is not a tool/result".
  //  2. Pointing at the newest TOOL result (the old fix) is servable but
  //     answers the wrong question: the reader of a turn card usually wants
  //     the turn's closing answer. One corpus run read `event/922` (a tool
  //     result), then guessed `event/923` hoping for the answer — a
  //     `step/end` — and failed again.
  // So the pointer is the LAST recoverable seq the card stands for: the
  // closing assistant message when the turn has one, else the newest tool
  // result. `retrieve` serves assistant/user text too, so this handle opens.
  const recoverableSeqs = delta.segments
    .flatMap(segment => segment.seqs)
    .sort((a, b) => b - a)
  const pointerSeq = recoverableSeqs[0] ?? span.start
  const pointer = sessionId === undefined || span.start <= 0
    ? ''
    : ` 需要逐字细节时：${RUNTIME_TOOL_NAMES.RETRIEVE}(ref="session://${sessionId}/event/${String(pointerSeq)}", query="…")`
  const head = `${HEAD}。turn ${delta.turn}，区间 seq ${span.start}-${span.end}；原文已完整留存（本 turn）。${pointer}`
  const errorLines = delta.errorLines.map(entry => `- ${entry.line}`)
  const forwardLines = (forward?.cardLines ?? []).map(line => `- ${line}`)
  const segmentLines = segments.map(segment => segment.line)
  const redundancy = redundancyLine(delta)
  const narrative = narrativeText?.trim() ?? ''
  const body = [head, ...(errorLines.length === 0 ? [] : [ERROR_HEADING, ...errorLines]),
    ...(forwardLines.length === 0 ? [] : [FORWARD_HEADING, ...forwardLines]),
    ...(semanticLines.length === 0 ? [] : [SEMANTIC_HEADING, ...semanticLines]),
    ...(segmentLines.length === 0 ? [] : [SEGMENT_HEADING, ...segmentLines]),
    ...(narrative === '' ? [] : [NARRATIVE_HEADING, narrative]),
    ...(redundancy === '' ? [] : [redundancy])].join('\n')
  const retainedTokens = estimateTokens(body)
  const sourceTokens = delta.segments.reduce((sum, segment) => sum + segment.textTokens, 0)
    + delta.errorLines.reduce((sum, entry) => sum + estimateTokens(entry.line), 0)
  const footer = `Retained ≈${retainedTokens} tok / source ≈${sourceTokens} tok.`
  const text = `${body}\n${footer}`
  return {
    turn: delta.turn,
    startSeq: span.start,
    endSeq: span.end,
    head,
    errorLines,
    forwardLines,
    semanticLines,
    segmentLines,
    redundancyLine: redundancy,
    narrative,
    footer,
    retainedTokens,
    sourceTokens,
    text,
  }
}

/** Render the card to its single replacement message body. */
export function renderTurnTailCard(card: TurnTailCard): string {
  return card.text
}

/**
 * Which sections actually made it into this card (plan cci-forward-task-reference
 * task_5.1). Recorded in the decision index so "why does the card look thin" is
 * answerable from the log alone, without the card text.
 * @param card - a built card.
 * @returns the present section names, in render order.
 */
export function cardSectionsOf(card: TurnTailCard): string[] {
  return [
    'head',
    ...(card.errorLines.length === 0 ? [] : ['errors']),
    ...(card.forwardLines.length === 0 ? [] : ['forward']),
    ...(card.semanticLines.length === 0 ? [] : ['semantics']),
    ...(card.segmentLines.length === 0 ? [] : ['segments']),
    ...(card.narrative === '' ? [] : ['narrative']),
    ...(card.redundancyLine === '' ? [] : ['redundancy']),
  ]
}
