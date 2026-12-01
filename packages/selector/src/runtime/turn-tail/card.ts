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
import type { TurnDelta } from './delta.ts'
import { compressSegments, type SegmentOut } from './segments.ts'

export interface TurnTailCard {
  readonly turn: number
  readonly startSeq: number
  readonly endSeq: number
  readonly head: string
  readonly errorLines: readonly string[]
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
const SEGMENT_HEADING = '分段:'
const NARRATIVE_HEADING = '收尾正文（LLM）:'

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

/** Assemble the card. `null` = nothing worth (or nothing safe) to publish. */
export function buildTurnTailCard(delta: TurnDelta, narrativeText?: string): TurnTailCard | null {
  if (delta.hasRichBlocks) return null
  const segments: SegmentOut[] | null = compressSegments(delta)
  if (segments === null) return null
  if (segments.length === 0 && delta.errorLines.length === 0) return null
  const span = cardSpan(delta)
  const head = `${HEAD}。turn ${delta.turn}，区间 seq ${span.start}-${span.end}；原文仍在会话日志里。`
  const errorLines = delta.errorLines.map(entry => `- ${entry.line}`)
  const segmentLines = segments.map(segment => segment.line)
  const redundancy = redundancyLine(delta)
  const narrative = narrativeText?.trim() ?? ''
  const body = [head, ...(errorLines.length === 0 ? [] : [ERROR_HEADING, ...errorLines]),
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
