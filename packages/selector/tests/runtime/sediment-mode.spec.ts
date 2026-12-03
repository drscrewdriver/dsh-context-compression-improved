/**
 * R4/D1/D2 matrix (task_6 / task_15): the mode's decode defaults and the five
 * narrative-tier cells, including "mechanical never calls the fold channel".
 */
import { describe, expect, it, vi } from 'vitest'
import { decodeSedimentSettings } from '../../src/profiles.ts'
import { decideNarrativeTier } from '../../src/runtime/sediment-card.ts'
import { resolveTurnTailMode } from '../../src/runtime/turn-tail/decide.ts'
import { SedimentOrchestrator } from '../../src/runtime/sediment.ts'

describe('sediment.mode decoding (D2)', () => {
  it('an explicit value wins', () => {
    expect(decodeSedimentSettings({ enabled: true, mode: 'mechanical', foldMode: 'direct' })?.mode).toBe('mechanical')
  })
  it('a configured fold route and no mode decodes to llm-first (never silently downgrade)', () => {
    expect(decodeSedimentSettings({ enabled: true, foldMode: 'direct' })?.mode).toBe('llm-first')
  })
  it('neither mode nor route decodes to mechanical', () => {
    expect(decodeSedimentSettings({ enabled: true })?.mode).toBe('mechanical')
  })
  it('rejects an unknown mode (never coerced)', () => {
    expect(decodeSedimentSettings({ enabled: true, mode: 'always' })).toBeUndefined()
  })
})

describe('narrative tier matrix (five cells)', () => {
  const long = '总结：'.repeat(2) + 'x'.repeat(600)
  it('llm-first + fold text -> fold', () => {
    expect(decideNarrativeTier({ closingText: 'done', foldText: 'folded' }, 0)).toBe('fold')
  })
  it('llm-first + failed fold + qualifying closing -> closing', () => {
    expect(decideNarrativeTier({ closingText: long }, 0)).toBe('closing')
  })
  it('llm-first + failed fold + coverage -> mechanical-only', () => {
    expect(decideNarrativeTier({ closingText: 'done' }, 0.6)).toBe('mechanical-only')
  })
  it('llm-first + failed fold + no coverage -> skip', () => {
    expect(decideNarrativeTier({ closingText: 'done' }, 0.1)).toBe('skip')
  })
  it('mechanical never enables the fold channel', () => {
    expect(resolveTurnTailMode({ sediment: { enabled: true, mode: 'mechanical', foldMode: 'direct' } }))
      .toMatchObject({ mode: 'turn-card', useFold: false })
    expect(resolveTurnTailMode({ sediment: { enabled: true, mode: 'llm-first', foldMode: 'direct' } }))
      .toMatchObject({ mode: 'turn-card', useFold: true })
  })
})

describe('mechanical mode spends zero fold calls', () => {
  it('a configured channel is never called when mode=mechanical', async () => {
    const run = vi.fn(async () => 'never')
    const orchestrator = new SedimentOrchestrator({
      settingsFor: () => ({
        enabled: true, mode: 'mechanical', foldMode: 'direct', granularity: 'turn',
        minClosingTokens: 40, rewriteGuardRatio: 3, maxTurnSpanTokens: 32_000,
      }),
      eventsFor: () => [
        { seq: 1, type: 'user/message', data: { content: [{ type: 'text', text: 'go' }] } },
        { seq: 2, type: 'assistant/message', data: { message: { content: [{ type: 'tool-call', id: 'c1' }] } } },
        { seq: 3, type: 'tool/result', data: { message: { toolCallId: 'c1', content: [{ type: 'text', text: 'x'.repeat(4000) }] } } },
        { seq: 4, type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'done' }] } } },
        { seq: 5, type: 'turn/end', data: { reason: { kind: 'completed' } } },
      ],
      callInfoFor: () => () => ({ name: 'read', argsJson: '{}' }),
      tailTokensFor: () => 10,
      fold: { run },
    })
    await orchestrator.handleTurnEnd(
      { id: 's-mech', append: () => ({ seq: 1 }) } as never,
      1,
      { lastEventType: 'turn/end', inFlightRequest: false, compactionOpen: false, officialCheckpointSeq: undefined, resumeFirstBatch: false },
    )
    expect(run).not.toHaveBeenCalled()
  })
})
