import { describe, expect, it } from 'vitest'
import { buildTurnTailCard, renderTurnTailCard } from '../../../src/runtime/turn-tail/card.ts'
import { computeTurnDelta } from '../../../src/runtime/turn-tail/delta.ts'

describe('buildTurnTailCard', () => {
  it('emits every required section, errors first', () => {
    const delta = computeTurnDelta([
      { seq: 1, type: 'tool/result', text: '[stderr] boom\n' + 'x'.repeat(4_000), toolName: 'exec', argsJson: '{"command":"npm test"}' },
      { seq: 2, type: 'tool/result', text: 'ok'.repeat(2_000), toolName: 'write', argsJson: '{"file_path":"src/a.ts"}' },
      { seq: 3, type: 'assistant/message', text: 'Done.', toolCalls: 0 },
    ], 4)
    const card = buildTurnTailCard(delta)
    expect(card).not.toBeNull()
    const text = renderTurnTailCard(card!)
    expect(text).toContain('CCI turn 尾卡')
    expect(text).toContain('turn 4')
    expect(text).toContain('错误特征（逐字）:')
    expect(text).toContain('- [stderr] boom')
    expect(text).toContain('分段:')
    expect(text).toContain('Retained ≈')
    expect(text).toContain('tok / source ≈')
    expect(text.indexOf('错误特征（逐字）:')).toBeLessThan(text.indexOf('分段:'))
    expect(card!.retainedTokens).toBeLessThan(card!.sourceTokens)
  })

  it('returns null for an empty delta and for a rich-only turn (R6)', () => {
    expect(buildTurnTailCard(computeTurnDelta([], 1))).toBeNull()
    // rich-only: nothing compactable besides the block itself.
    expect(buildTurnTailCard(computeTurnDelta([
      { seq: 1, type: 'assistant/message', text: '', toolCalls: 0, hasRichBlocks: true, richBlocks: [{ type: 'image', count: 1, locality: 'remote' }] },
    ], 1))).toBeNull()
    // mixed: a rich block plus a compressible segment now builds a card with a
    // placeholder line instead of dropping the whole turn (plan cci-absorb R6).
    expect(buildTurnTailCard(computeTurnDelta([
      { seq: 1, type: 'tool/result', text: 'img', toolName: 'read', argsJson: '{}', hasRichBlocks: true, richBlocks: [{ type: 'image', count: 1, locality: 'remote' }] },
    ], 1))).not.toBeNull()
  })

  it('adds the redundancy footnote when reads folded', () => {
    const delta = computeTurnDelta([
      { seq: 1, type: 'tool/result', text: 'a\n', toolName: 'read', argsJson: '{"file_path":"a.ts"}' },
      { seq: 2, type: 'tool/result', text: 'b\n', toolName: 'read', argsJson: '{"file_path":"a.ts"}' },
    ], 1)
    const text = renderTurnTailCard(buildTurnTailCard(delta)!)
    expect(text).toContain('去冗余: 1 个重复读/调用已折叠')
  })

  it('carries the LLM narrative section when supplied', () => {
    const delta = computeTurnDelta([
      { seq: 1, type: 'tool/result', text: 'ok', toolName: 'write', argsJson: '{"file_path":"a.ts"}' },
    ], 1)
    const text = renderTurnTailCard(buildTurnTailCard(delta, '本轮修好了 X。')!)
    expect(text).toContain('收尾正文（LLM）:')
    expect(text).toContain('本轮修好了 X。')
  })
})
