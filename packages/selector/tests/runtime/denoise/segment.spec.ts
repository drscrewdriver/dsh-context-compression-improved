/**
 * Segment builder contract (plan cci-segment-denoise Phase 1 / Phase 8).
 *
 * The two properties that matter: literal material never reaches the model, and
 * a tool call is never separated from its result.
 */
import { describe, expect, it } from 'vitest'
import { atomicUnits } from '../../../src/runtime/digest/chunk.ts'
import type { DigestMessage } from '../../../src/runtime/digest/types.ts'
import {
  buildSegments,
  ruleLineForSegment,
  segmentKey,
  splitLiteral,
  splitOversizeUnit,
} from '../../../src/runtime/denoise/segment.ts'

function message(overrides: Partial<DigestMessage> & { id: string, seq: number }): DigestMessage {
  return {
    role: 'tool',
    text: '',
    ...overrides,
  }
}

describe('splitLiteral', () => {
  it('lifts error lines and paths out of the body', () => {
    const text = [
      'readFileSync at 573 failed',
      '[exit code: 1] ENOENT',
      'the file E:/test/a/b.ts was missing',
      'plain narrative line',
    ].join('\n')
    const { literal, body } = splitLiteral(text)
    expect(literal.some(token => token.includes('readFileSync at 573'))).toBe(true)
    expect(literal.some(token => token.includes('[exit code: 1]'))).toBe(true)
    expect(literal.some(token => token.includes('E:/test/a/b.ts'))).toBe(true)
    expect(body).not.toContain('[exit code: 1]')
    expect(body).not.toContain('readFileSync at 573')
    expect(body).toContain('plain narrative line')
  })

  it('keeps the session seq pointer literal and out of the body', () => {
    const { literal, body } = splitLiteral('see session://s-1/event/42 for the原文')
    expect(literal).toContain('session://s-1/event/42')
    expect(body).not.toContain('session://s-1/event/42')
  })
})

describe('buildSegments', () => {
  it('never splits a tool call from its result', () => {
    const messages: DigestMessage[] = [
      message({ id: 'a1', seq: 1, role: 'assistant', text: 'calling read', toolCallIds: ['c1'] }),
      message({ id: 't1', seq: 2, role: 'tool', text: 'file body', toolCallId: 'c1', toolName: 'read' }),
      message({ id: 'a2', seq: 3, role: 'assistant', text: 'done' }),
    ]
    const units = atomicUnits(messages)
    expect(units).toHaveLength(2)
    const segments = buildSegments(messages, 7)
    expect(segments).toHaveLength(2)
    expect(segments[0]?.messageIds).toEqual(['a1', 't1'])
  })

  it('carries the turn, unit index and seq span', () => {
    const messages: DigestMessage[] = [message({ id: 'a1', seq: 11, role: 'assistant', text: 'hi' })]
    const [segment] = buildSegments(messages, 3)
    expect(segment?.turn).toBe(3)
    expect(segment?.unitIndex).toBe(0)
    expect(segment?.startSeq).toBe(11)
    expect(segment?.endSeq).toBe(11)
  })

  it('caps the segment count at the configured ceiling', () => {
    const messages: DigestMessage[] = Array.from({ length: 20 }, (_, index) =>
      message({ id: `a${String(index)}`, seq: index, role: 'assistant', text: `line ${String(index)}` }))
    expect(buildSegments(messages, 1, { maxSegments: 3 })).toHaveLength(3)
  })

  it('marks an all-literal unit as degraded', () => {
    const messages: DigestMessage[] = [
      message({ id: 't1', seq: 1, role: 'tool', text: '[exit code: 1] boom' }),
    ]
    expect(buildSegments(messages, 1)[0]?.degraded).toBe(true)
  })
})

describe('splitOversizeUnit', () => {
  it('cuts by line without overlap and without changing the line count', () => {
    const lines = Array.from({ length: 40 }, (_, index) => `line ${String(index)} ${'x'.repeat(200)}`)
    const unit = {
      messages: [message({ id: 't1', seq: 1, role: 'tool', text: lines.join('\n') })],
      tokens: 40 * 60,
    }
    const pieces = splitOversizeUnit(unit, 600)
    expect(pieces).not.toBeNull()
    const rejoined = (pieces ?? []).flatMap(piece => piece.messages[0]?.text.split('\n') ?? [])
    expect(rejoined).toHaveLength(lines.length)
    expect(rejoined).toEqual(lines)
  })

  it('refuses to cut through a JSON object', () => {
    const json = ['{', '  "a": 1,', '  "b": 2,', '  "c": 3,', '}'].join('\n')
    const unit = {
      messages: [message({ id: 't1', seq: 1, role: 'tool', text: json })],
      tokens: 10_000,
    }
    // Depth never returns to 0 inside the object, so there is no legal cut.
    expect(splitOversizeUnit(unit, 1)).toBeNull()
  })

  it('never cuts a multi-message unit', () => {
    const unit = {
      messages: [
        message({ id: 'a1', seq: 1, role: 'assistant', text: 'call' }),
        message({ id: 't1', seq: 2, role: 'tool', text: 'x'.repeat(5_000) }),
      ],
      tokens: 10_000,
    }
    expect(splitOversizeUnit(unit, 100)).toBeNull()
  })
})

describe('segmentKey', () => {
  it('is order-independent over the literal set and version-scoped', () => {
    expect(segmentKey(['a'], ['p1', 'p2'])).toBe(segmentKey(['a'], ['p2', 'p1']))
    expect(segmentKey(['a'], ['p1'])).not.toBe(segmentKey(['a'], ['p1', 'p2']))
    expect(segmentKey(['a'], [], 1)).not.toBe(segmentKey(['a'], [], 2))
  })
})

describe('ruleLineForSegment', () => {
  it('keeps the literal tokens when the model never answered', () => {
    const [segment] = buildSegments([
      message({ id: 't1', seq: 1, role: 'tool', text: '[exit code: 2] E:/a/b.ts broke' }),
    ], 1)
    const line = ruleLineForSegment(segment!)
    expect(line).toContain('[exit code: 2]')
  })
})
