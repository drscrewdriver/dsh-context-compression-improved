import { describe, expect, it } from 'vitest'
import { buildTurnTailCard, cardSectionsOf } from '../../../src/runtime/turn-tail/card.ts'
import { computeTurnDelta, richBlockFactsOf } from '../../../src/runtime/turn-tail/delta.ts'
import { planTurnTail, type TurnTailDeps } from '../../../src/runtime/turn-tail/index.ts'
import type { TurnTailDecision } from '../../../src/runtime/turntail-index.ts'

function depsOf(projectedEvents: readonly Record<string, unknown>[], surfaceSeqs: number[]): { deps: TurnTailDeps, decisions: TurnTailDecision[] } {
  const decisions: TurnTailDecision[] = []
  return {
    decisions,
    deps: {
      settings: { sediment: { enabled: true } },
      projectedEvents: projectedEvents as never,
      scan: { events: [], surfaceSeqs },
      compactionProbes: [],
      liveTokens: 500_000,
      baselineTokens: 0,
      contextWindow: 1_000_000,
      noise: { progressNotice: false, supersededRead: false, keepRecent: 1 },
      record: decision => decisions.push(decision),
    },
  }
}

describe('rich-block facts (R6)', () => {
  it('groups by type and classifies locality', () => {
    expect(richBlockFactsOf([{ type: 'image', source: { kind: 'path', path: 'C:/a.png' } }])).toEqual([
      { type: 'image', count: 1, locality: 'local', path: 'C:/a.png' },
    ])
    expect(richBlockFactsOf([{ type: 'image', url: 'https://example.com/a.png' }])).toEqual([
      { type: 'image', count: 1, locality: 'remote' },
    ])
    expect(richBlockFactsOf([{ type: 'text', text: 'x' }, { type: 'reasoning' }])).toEqual([])
    expect(richBlockFactsOf([{ type: 'image' }])).toEqual([{ type: 'image', count: 1, locality: 'unknown' }])
  })
})

describe('mixed turn degrades to a placeholder (R6)', () => {
  const delta = computeTurnDelta([
    { seq: 1, type: 'tool/result', text: 'x'.repeat(2_000), toolName: 'ri' + 'ead', argsJson: '{"file_path":"src/a.ts"}', hasRichBlocks: true, richBlocks: [{ type: 'image', count: 1, locality: 'local', path: 'C:/a.png' }] } as never,
    { seq: 2, type: 'tool/result', text: 'y'.repeat(2_000), toolName: 'write', argsJson: '{"file_path":"src/b.ts"}' },
  ], 1)

  it('keeps the card and names only what is true about the block', () => {
    const card = buildTurnTailCard(delta, undefined, undefined, 's1')
    expect(card).not.toBeNull()
    const text = card!.text
    expect(text).toContain('- [rich block: image ×1 · seq 1 · 本体未折叠，仍在附件服务；本工具不能取回像素]')
    expect(text).toContain('本地路径 C:/a.png（可用 read 打开）')
    expect(text).not.toContain('可召回像素')
    expect(cardSectionsOf(card!)).toContain('segments')
  })

  it('a rich-only turn still skips with reason rich-only', () => {
    const { deps } = depsOf([
      { seq: 1, type: 'assistant/message', text: '', toolCalls: 0, hasRichBlocks: true, richBlocks: [{ type: 'image', count: 1, locality: 'remote' }] },
    ], [1])
    const plan = planTurnTail({ id: 's', append: () => ({ seq: 1 }) }, 1, deps)
    expect(plan.outcome.decision).toBe('skipped')
    expect(plan.outcome.reason).toBe('rich-only')
  })

  it('text-only turns are byte-identical to the pre-R6 card', () => {
    const textOnly = computeTurnDelta([
      { seq: 1, type: 'tool/result', text: 'x'.repeat(2_000), toolName: 'write', argsJson: '{"file_path":"src/a.ts"}' },
    ], 1)
    const card = buildTurnTailCard(textOnly, undefined, undefined, 's1')
    expect(card!.text).not.toContain('rich block')
    expect(textOnly.richBlocks).toEqual([])
  })
})
