/**
 * Card assembly with the semantic section (plan cci-segment-denoise Phase 5).
 *
 * The tier is purely additive: with `semantics` absent the text must equal the
 * mechanical card byte for byte, and errors always stay first and verbatim.
 */
import { describe, expect, it } from 'vitest'
import { buildTurnTailCard, SEMANTIC_HEADING } from '../../../src/runtime/turn-tail/card.ts'
import type { TurnDelta } from '../../../src/runtime/turn-tail/delta.ts'
import { estimateTokens } from '../../../src/runtime/sediment-card.ts'

function delta(overrides: Partial<TurnDelta> = {}): TurnDelta {
  return {
    turn: 4,
    segments: [{
      kind: 'read',
      seqs: [10],
      toolName: 'read',
      path: 'src/a.ts',
      facts: ['12 行'],
      textTokens: 400,
    }],
    redundantSeqs: [],
    errorLines: [{ seq: 11, line: '[exit code: 1] boom' }],
    omittedSeqs: [10, 11],
    closingText: '',
    hasRichBlocks: false,
    ...overrides,
  }
}

describe('buildTurnTailCard', () => {
  it('omits the semantic section when no semantics are supplied', () => {
    const card = buildTurnTailCard(delta())
    expect(card).not.toBeNull()
    expect(card?.text).not.toContain(SEMANTIC_HEADING)
    expect(card?.semanticLines).toEqual([])
  })

  it('omits the semantic section for an empty string too', () => {
    expect(buildTurnTailCard(delta(), undefined, '')?.text).not.toContain(SEMANTIC_HEADING)
  })

  it('places the semantic section after the verbatim errors', () => {
    const card = buildTurnTailCard(delta(), undefined, '- E:/a/b.ts 缺文件\n- [exit code: 1] boom')
    expect(card).not.toBeNull()
    const text = card?.text ?? ''
    expect(text).toContain(SEMANTIC_HEADING)
    expect(text.indexOf('错误特征（逐字）:')).toBeLessThan(text.indexOf(SEMANTIC_HEADING))
    expect(text.indexOf(SEMANTIC_HEADING)).toBeLessThan(text.indexOf('分段:'))
    expect(text).toContain('- [exit code: 1] boom')
  })

  it('drops the model section headings from the bullets', () => {
    const card = buildTurnTailCard(delta(), undefined, '【事实】\n- a\n【结论】\n- b')
    expect(card?.semanticLines).toEqual(['- a', '- b'])
  })

  it('emits a retrievable session pointer when the session id is known', () => {
    const card = buildTurnTailCard(delta(), undefined, undefined, 'sess-42')
    expect(card?.text).toContain('session://sess-42/event/10')
  })

  it('omits the pointer when no session id is supplied', () => {
    expect(buildTurnTailCard(delta())?.text).not.toContain('session://')
  })

  it('meters retained tokens with the shared estimator', () => {
    const card = buildTurnTailCard(delta(), undefined, '- 一条要点')
    expect(card?.retainedTokens).toBe(estimateTokens(card?.text.split('\n').slice(0, -1).join('\n') ?? ''))
  })
})
