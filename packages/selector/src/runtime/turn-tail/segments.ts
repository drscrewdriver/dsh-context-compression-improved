/**
 * Segment → card line compression (plan turntail-fix, task_1.3).
 *
 * One line per segment, family-specific (spec A2.2):
 *   read      → `- 读 <path> (<n> 行, seq a-b)` (folded reads carry ×k)
 *   write     → `- 写 <path> (seq a-b)`
 *   exec      → `- 命令 <cmd ≤80 字> → <结果首行>`
 *   assistant → `- 助手：<首句 ≤160 字>`
 *   error     → verbatim lines, never rewritten
 *
 * Rich content (image/attachment blocks) returns `null`: the whole card is
 * skipped rather than silently deleting the block (fail-open).
 *
 * @module runtime/turn-tail/segments
 */
import type { DeltaSegment, SegmentKind, TurnDelta } from './delta.ts'

/** One rendered card line with its provenance. */
export interface SegmentOut {
  readonly kind: SegmentKind
  readonly line: string
  readonly seqs: readonly number[]
  readonly tokens: number
}

function seqSpan(seqs: readonly number[]): string {
  const first = seqs[0]
  const last = seqs[seqs.length - 1]
  if (first === undefined) return ''
  return last === undefined || last === first ? `seq ${first}` : `seq ${first}-${last}`
}

function readLine(segment: DeltaSegment): string {
  const path = segment.path ?? '(未知)'
  const lines = segment.facts[0] ?? ''
  const merged = segment.merged ?? 1
  if (merged > 1) return `- 读 ${path} ×${merged}（已去冗余, ${lines}）`
  return `- 读 ${path} (${lines}, ${seqSpan(segment.seqs)})`
}

function writeLine(segment: DeltaSegment): string {
  const paths = segment.facts.filter(fact => fact !== '')
  const path = paths.length === 0 ? '(未知)' : paths.join(', ')
  return `- 写 ${path} (${seqSpan(segment.seqs)})`
}

function execLine(segment: DeltaSegment): string {
  const facts = segment.facts.filter(fact => fact !== '')
  const command = facts[0]
  const result = facts.slice(1).join(' ')
  if (command === undefined) return `- 工具 ${segment.toolName ?? 'tool'} → ${result}`
  return result === ''
    ? `- 命令 ${command}`
    : `- 命令 ${command} → ${result}`
}

/** Compress one delta into card lines, or `null` when the turn is not cardable. */
export function compressSegments(delta: TurnDelta): SegmentOut[] | null {
  if (delta.hasRichBlocks) return null
  const out: SegmentOut[] = []
  for (const segment of delta.segments) {
    let line: string
    switch (segment.kind) {
      case 'read': line = readLine(segment); break
      case 'write': line = writeLine(segment); break
      case 'assistant': {
        const sentence = segment.facts.length > 0 ? segment.facts[0] ?? '' : ''
        line = `- 助手：${sentence}`
        break
      }
      case 'exec': line = execLine(segment); break
      case 'error': line = `- ${segment.facts.join(' ')}`; break
      default: line = `- ${segment.facts.join(' ')}`
    }
    out.push({ kind: segment.kind, line, seqs: segment.seqs, tokens: segment.textTokens })
  }
  return out
}
