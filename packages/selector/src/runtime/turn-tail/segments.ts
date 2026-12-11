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
 * Rich content (image/attachment blocks) is degraded to ONE placeholder line per
 * family (plan cci-absorb-2026-12 R6). The wording is load-bearing: a folded
 * image is an attachment REFERENCE, not pixels, so "可召回" would repeat the
 * BC #7953 failure. Only a local, readable path is allowed to say "可用 read 打开".
 *
 * @module runtime/turn-tail/segments
 */
import type { DeltaSegment, RichBlockFact, SegmentKind, TurnDelta } from './delta.ts'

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

/**
 * Boilerplate a `code` argument starts with (plan cci-segment-denoise task_5b.1).
 * Mirrors `delta.ts`'s classifier: the card must never echo a script header,
 * so a fact that only carries one is dropped instead of printed.
 */
const CODE_BOILERPLATE = /^(?:const|let|var|async|await|import|export|function|class|return|\/\/|\/\*|#!)/

/** The exec label worth showing, or '' when the fact is only boilerplate. */
function execLabel(segment: DeltaSegment): string {
  const first = segment.facts.find(fact => fact.trim() !== '')
  if (first === undefined) return ''
  const line = first.trim()
  if (CODE_BOILERPLATE.test(line)) return ''
  return line
}

/** A stdout section banner (`=== name ===`): pure decoration, never a fact. */
const SECTION_BANNER = /^=+[^=]*=+$/

/** Facts worth showing, boilerplate and section banners removed. */
function usableFacts(segment: DeltaSegment): string[] {
  return segment.facts
    .map(fact => fact.trim())
    .filter(fact => fact !== '')
    .filter(fact => !SECTION_BANNER.test(fact))
    .filter(fact => !CODE_BOILERPLATE.test(fact))
}

function execLine(segment: DeltaSegment): string {
  const facts = usableFacts(segment)
  const label = execLabel(segment)
  // The result line is everything after the label (or everything, without one).
  const result = (label === '' ? facts : facts.slice(1)).join(' ')
  if (label === '') {
    // No usable label: name the tool, never the script header.
    return result === ''
      ? `- 工具 ${segment.toolName ?? 'tool'}`
      : `- 工具 ${segment.toolName ?? 'tool'} → ${result}`
  }
  return result === ''
    ? `- 命令 ${label}`
    : `- 命令 ${label} → ${result}`
}

/**
 * One rich-family placeholder line.
 * @param block - a rich fact from the delta, with its owning seqs.
 * @returns the line; a local readable path is the ONLY recall promise allowed.
 */
function richLine(block: RichBlockFact): string {
  const base = `- [rich block: ${block.type} ×${String(block.count)} · ${seqSpan(block.seqs)} · 本体未折叠，仍在附件服务；本工具不能取回像素]`
  return block.locality === 'local' && block.path !== undefined && block.path !== ''
    ? `${base} 本地路径 ${block.path}（可用 read 打开）`
    : base
}

/**
 * Compress one delta into card lines. A rich block no longer nulls the card:
 * it becomes a placeholder, and only a rich-ONLY turn skips upstream.
 * @param delta - this turn's delta.
 * @returns one line per segment, plus rich placeholders in turn order.
 */
export function compressSegments(delta: TurnDelta): SegmentOut[] {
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
  for (const block of delta.richBlocks ?? []) {
    out.push({ kind: 'rich', line: richLine(block), seqs: block.seqs, tokens: 0 })
  }
  return out
}
