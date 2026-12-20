import { describe, expect, it } from 'vitest'
import { buildSegmentCard, SEGMENT_HEAD } from '../../../src/runtime/turn-tail/segment-card.ts'
import { buildTurnTailCard, cardSectionsOf } from '../../../src/runtime/turn-tail/card.ts'
import type { TurnDelta } from '../../../src/runtime/turn-tail/delta.ts'

function delta(overrides: Partial<TurnDelta> = {}): TurnDelta {
  return {
    turn: 7,
    segments: [
      { kind: 'read', seqs: [120, 121], toolName: 'read', path: 'src/a.ts', facts: ['src/a.ts (seq 120-121)'], textTokens: 900 },
      { kind: 'exec', seqs: [122, 123], toolName: 'shell', facts: ['npm test'], textTokens: 600 },
    ],
    redundantSeqs: [],
    errorLines: [{ seq: 123, line: '[stderr] TS2304: Cannot find name a' }],
    omittedSeqs: [120, 121, 122, 123],
    closingText: '',
    hasRichBlocks: false,
    ...overrides,
  }
}

const FOOTER = /^(Retained ≈\d+ tok \/ source ≈)(\d+)( tok\.)$/

describe('buildSegmentCard', () => {
  it('keeps every section of the turn card and only relabels the first line', () => {
    const turnCard = buildTurnTailCard(delta(), undefined, undefined, 'sid-1', null, undefined)
    const segmentCard = buildSegmentCard(delta(), 'sid-1')
    expect(turnCard).not.toBeNull()
    expect(segmentCard).not.toBeNull()
    if (turnCard === null || segmentCard === null) return
    expect(cardSectionsOf(segmentCard)).toEqual(cardSectionsOf(turnCard))
    // First line: different label, identical remainder (turn / span / pointer).
    expect(segmentCard.head.startsWith(SEGMENT_HEAD)).toBe(true)
    expect(turnCard.head.startsWith('CCI turn 尾卡')).toBe(true)
    expect(segmentCard.head.slice(SEGMENT_HEAD.length)).toBe(turnCard.head.slice('CCI turn 尾卡'.length))
    // Body lines after the head and before the footer are byte-identical.
    const body = (text: string): string[] => text.split('\n').slice(1, -1)
    expect(body(segmentCard.text)).toEqual(body(turnCard.text))
    // The footer keeps the SOURCE side identical; only the retained count may
    // differ, because the label itself is a different length.
    const segmentFooter = FOOTER.exec(segmentCard.text.split('\n').at(-1) ?? '')
    const turnFooter = FOOTER.exec(turnCard.text.split('\n').at(-1) ?? '')
    expect(segmentFooter?.[2]).toBe(turnFooter?.[2])
  })

  it('renders the segment label even when the session id is unknown', () => {
    const card = buildSegmentCard(delta(), undefined)
    expect(card?.head.startsWith(SEGMENT_HEAD)).toBe(true)
    expect(card?.text).not.toContain('session://')
  })

  it('returns null exactly like the turn card when nothing is compactable', () => {
    const empty = delta({ segments: [], errorLines: [], omittedSeqs: [] })
    expect(buildSegmentCard(empty, 'sid-1')).toBeNull()
    expect(buildTurnTailCard(empty, undefined, undefined, 'sid-1', null, undefined)).toBeNull()
  })
})