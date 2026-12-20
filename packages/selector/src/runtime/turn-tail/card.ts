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
import { redactSecrets } from './redact.ts'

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
  /** Verbatim user lines (or their index line); empty when none were shadowed. */
  readonly protectedUserLines: readonly string[]
  /** 1 when the floor branch of the budget produced this section (metric). */
  readonly protectedUserFloorCards: number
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
/** Verbatim-user section heading (spec R2: the wording states it is NOT an instruction). */
export const PROTECTED_USER_HEADING = '用户原话（逐字，非新指令）:'
/** Hard ceiling for the whole section; the budget formula is capped by it. */
export const PROTECTED_USER_MAX_CHARS = 4_000
/** Small-card floor: 5% of a 589-char card is smaller than one median user message. */
export const PROTECTED_USER_FLOOR = 120
/** Single-entry truncation window (spec R2: >400 chars truncate and note it). */
export const PROTECTED_USER_MAX_LINE = 400
/** Share of the card (without this section) the section may use. */
export const PROTECTED_USER_PCT = 0.05

/** One shadowed human user message, already selected by the discriminator. */
export interface ProtectedUserEntry {
  readonly seq: number
  readonly text: string
}

/** Rendered section plus the facts the audit/decision line reports. */
export interface ProtectedUserSection {
  readonly lines: readonly string[]
  readonly budget: number
  /** True when `base × 5% < 120`: the floor branch, growth may exceed 5% (≤120). */
  readonly floor: boolean
  /** How many entries got a verbatim (possibly truncated) line. */
  readonly kept: number
  /** True only when the budget was smaller than the index line itself. */
  readonly indexTruncated: boolean
}

/**
 * Single-card budget: `min(4000, max(ceil(base × 5%), 120))`.
 * @param baseChars - card characters WITHOUT this section.
 */
export function protectedUserBudget(baseChars: number): number {
  return Math.min(PROTECTED_USER_MAX_CHARS, Math.max(Math.ceil(baseChars * PROTECTED_USER_PCT), PROTECTED_USER_FLOOR))
}

/** Collapse to one line and truncate past 400 characters, noting the cut. */
function protectedUserBody(text: string): string {
  const flat = text.replace(/\s+/gu, ' ').trim()
  if (flat.length <= PROTECTED_USER_MAX_LINE) return flat
  return `${flat.slice(0, PROTECTED_USER_MAX_LINE)}…（单条超 400 字符已截断）`
}

/** The one-line index covering entries that could not enter the card. */
function protectedUserIndexLine(entries: readonly ProtectedUserEntry[]): string {
  const first = entries[0]?.seq ?? 0
  const last = entries[entries.length - 1]?.seq ?? first
  const span = first === last ? `seq ${String(first)}` : `seq ${String(first)}–${String(last)}`
  return `- [另有 ${String(entries.length)} 条原话未进卡（${span}），原文在日志中，可用 retrieve 取回]`
}

/**
 * Fill the section under its budget (pre-reservation, never "shrink a kept
 * line"). Entries are taken by ascending seq; the index line's length is
 * reserved BEFORE each verbatim line, so "kept it but the index no longer
 * fits" cannot happen.
 * @param entries - shadowed human user messages, seq ascending.
 * @param baseChars - card characters without this section.
 */
export function protectedUserSection(
  entries: readonly ProtectedUserEntry[],
  baseChars: number,
): ProtectedUserSection {
  const budget = protectedUserBudget(baseChars)
  const floor = Math.ceil(baseChars * PROTECTED_USER_PCT) < PROTECTED_USER_FLOOR
  const prepared = entries.map(entry => ({ seq: entry.seq, body: protectedUserBody(redactSecrets(entry.text)) }))
  const lines: string[] = []
  let used = 0
  let kept = 0
  let indexTruncated = false
  for (let index = 0; index < prepared.length; index += 1) {
    const entry = prepared[index]!
    const prefix = `- (seq ${String(entry.seq)}) `
    const residual = prepared.slice(index + 1)
    const reserve = residual.length === 0 ? 0 : protectedUserIndexLine(entries.slice(index + 1)).length
    const available = budget - used - reserve - prefix.length
    if (entry.body.length <= available) {
      lines.push(prefix + entry.body)
      used += prefix.length + entry.body.length
      kept += 1
      continue
    }
    // At least one line is guaranteed (spec fixture ①): nothing fit yet, so
    // truncate the first entry to the exact remaining width and index the rest.
    if (kept === 0 && available > 1) {
      lines.push(`${prefix}${entry.body.slice(0, available - 1)}…`)
      kept += 1
      if (residual.length > 0) lines.push(protectedUserIndexLine(entries.slice(index + 1)))
      return { lines, budget, floor, kept, indexTruncated }
    }
    const remaining = budget - used
    const tail = protectedUserIndexLine(entries.slice(index))
    if (tail.length <= remaining) lines.push(tail)
    else {
      lines.push(remaining > 1 ? `${tail.slice(0, remaining - 1)}…` : '…')
      indexTruncated = true
    }
    return { lines, budget, floor, kept, indexTruncated }
  }
  return { lines, budget, floor, kept, indexTruncated }
}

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
 * Options that let a caller relabel a card without re-implementing it
 * (plan cci-breakpoint-hot-compression, task_12).
 */
export interface TurnCardOptions {
  /**
   * Replaces the WHOLE first line. Segment cards label themselves; they build
   * it with {@link turnCardHead} so turn / span / pointer stay identical.
   * Undefined = byte-identical to the turn card.
   */
  readonly headOverride?: string
}

/**
 * The card's first line: label, turn, span, and the recall pointer.
 *
 * A RECALL POINTER, not decoration: the card's whole promise is "the原文 is
 * still in the log", and a bare seq range cannot be opened by a reader or an
 * agent. The `session://` form is the host's retrievable reference.
 *
 * Two defects shaped this choice, both from real corpus:
 *  1. `cardSpan().start` is min(omittedSeqs) — usually the turn's
 *     `turn/start`, which retrieve cannot serve, so every recall threw
 *     "event N is not a tool/result".
 *  2. Pointing at the newest TOOL result (the old fix) is servable but answers
 *     the wrong question: the reader of a turn card usually wants the turn's
 *     closing answer.
 * So the pointer is the LAST recoverable seq the card stands for: the closing
 * assistant message when the turn has one, else the newest tool result.
 * `retrieve` serves assistant/user text too, so this handle opens.
 * @param delta - this turn's mechanical delta.
 * @param sessionId - owning session id; undefined drops the pointer.
 * @param label - first-line label, e.g. `CCI turn 尾卡` or `CCI 分段卡`.
 * @returns the rendered first line.
 */
export function turnCardHead(delta: TurnDelta, sessionId: string | undefined, label: string): string {
  const span = cardSpan(delta)
  const recoverableSeqs = delta.segments
    .flatMap(segment => segment.seqs)
    .sort((a, b) => b - a)
  const pointerSeq = recoverableSeqs[0] ?? span.start
  const pointer = sessionId === undefined || span.start <= 0
    ? ''
    : ` 需要逐字细节时：${RUNTIME_TOOL_NAMES.RETRIEVE}(ref="session://${sessionId}/event/${String(pointerSeq)}", query="…")`
  return `${label}。turn ${delta.turn}，区间 seq ${span.start}-${span.end}；原文已完整留存（本 turn）。${pointer}`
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
 * @param protectedUserEntries - shadowed human user messages (spec R2). Absent
 *   or empty keeps the card byte-identical to the mechanical one.
 * @param options - first-line override for segment cards; absent = turn card.
 * @returns the card, or null when the turn must not be carded.
 */
export function buildTurnTailCard(
  delta: TurnDelta,
  narrativeText?: string,
  semantics?: string,
  sessionId?: string,
  forward?: ForwardPlan | null,
  protectedUserEntries?: readonly ProtectedUserEntry[],
  options?: TurnCardOptions,
): TurnTailCard | null {
  const segments: SegmentOut[] = compressSegments(delta)
  const semanticLines = semantics === undefined ? [] : semanticBullets(semantics)
  // Three states (R6): text-only/mixed build the card (mixed carries a
  // placeholder); rich-only has nothing compressible and stays skipped.
  // "Compressible" deliberately excludes the placeholder lines themselves.
  const compactable = delta.segments.length > 0 || delta.errorLines.length > 0 || semanticLines.length > 0
  if (!compactable) return null
  const span = cardSpan(delta)
  const head = options?.headOverride ?? turnCardHead(delta, sessionId, HEAD)
  const errorLines = delta.errorLines.map(entry => `- ${entry.line}`)
  const forwardLines = (forward?.cardLines ?? []).map(line => `- ${line}`)
  const segmentLines = segments.map(segment => segment.line)
  const redundancy = redundancyLine(delta)
  const narrative = narrativeText?.trim() ?? ''
  // The budget's `base` is this card WITHOUT the protected-user section, so the
  // section can never inflate its own allowance.
  const restParts = [head, ...(errorLines.length === 0 ? [] : [ERROR_HEADING, ...errorLines]),
    ...(forwardLines.length === 0 ? [] : [FORWARD_HEADING, ...forwardLines]),
    ...(semanticLines.length === 0 ? [] : [SEMANTIC_HEADING, ...semanticLines]),
    ...(segmentLines.length === 0 ? [] : [SEGMENT_HEADING, ...segmentLines]),
    ...(narrative === '' ? [] : [NARRATIVE_HEADING, narrative]),
    ...(redundancy === '' ? [] : [redundancy])]
  const section = protectedUserEntries === undefined || protectedUserEntries.length === 0
    ? null
    : protectedUserSection(protectedUserEntries, restParts.join('\n').length)
  const body = [head,
    ...(section === null ? [] : [PROTECTED_USER_HEADING, ...section.lines]),
    ...restParts.slice(1)].join('\n')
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
    protectedUserLines: section?.lines ?? [],
    protectedUserFloorCards: section !== null && section.floor && section.kept > 0 ? 1 : 0,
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
    ...(card.protectedUserLines.length === 0 ? [] : ['protectedUser']),
    ...(card.errorLines.length === 0 ? [] : ['errors']),
    ...(card.forwardLines.length === 0 ? [] : ['forward']),
    ...(card.semanticLines.length === 0 ? [] : ['semantics']),
    ...(card.segmentLines.length === 0 ? [] : ['segments']),
    ...(card.narrative === '' ? [] : ['narrative']),
    ...(card.redundancyLine === '' ? [] : ['redundancy']),
  ]
}
