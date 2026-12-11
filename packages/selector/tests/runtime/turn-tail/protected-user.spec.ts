import { describe, expect, it } from 'vitest'
import {
  PROTECTED_USER_FLOOR,
  buildTurnTailCard,
  cardSectionsOf,
  protectedUserBudget,
  protectedUserSection,
} from '../../../src/runtime/turn-tail/card.ts'
import { computeTurnDelta } from '../../../src/runtime/turn-tail/delta.ts'
import { humanUserEvents, isHumanUser, planAndPublishTurnTail, type TurnTailDeps } from '../../../src/runtime/turn-tail/index.ts'
import type { TurnTailDecision } from '../../../src/runtime/turntail-index.ts'

const PREFIX = (seq: number): string => `- (seq ${String(seq)}) `

function entry(seq: number, length: number): { seq: number, text: string } {
  return { seq, text: 'x'.repeat(length) }
}

describe('isHumanUser / humanUserEvents (R2 discriminator)', () => {
  const table = [
    ['real user', { type: 'user/message', source: { kind: 'user', rpcId: 'rpc-1' } }, true],
    ['runtime context', { type: 'user/message', source: { kind: 'runtime-context' } }, false],
    ['plugin injection', { type: 'user/message', source: { kind: 'plugin:dsh-progress-union' } }, false],
    ['skill catalog', { type: 'user/message', source: { kind: 'skill-catalog' } }, false],
    ['time context', { type: 'user/message', source: { kind: 'time-context' } }, false],
  ] as const

  for (const [label, event, expected] of table) {
    it(`classifies ${label}`, () => {
      expect(isHumanUser(event)).toBe(expected)
    })
  }

  it('selects only in-span real users and keeps order', () => {
    const events = [
      { seq: 1, type: 'user/message' as const, text: 'before', source: { kind: 'user', rpcId: 'a' } },
      { seq: 2, type: 'tool/result' as const, text: 'tool' },
      { seq: 3, type: 'user/message' as const, text: 'inside', source: { kind: 'user', rpcId: 'b' } },
      { seq: 4, type: 'user/message' as const, text: 'injected', source: { kind: 'runtime-context' } },
    ]
    expect(humanUserEvents(events, [2, 3, 4])).toEqual([{ seq: 3, text: 'inside' }])
    expect(humanUserEvents(events, [])).toEqual([])
  })
})

describe('protectedUserSection (R2 budget, four fixed fixtures)', () => {
  it('fixture 1: floor + truncation + index', () => {
    expect(protectedUserBudget(2_000)).toBe(120)
    const section = protectedUserSection([entry(1, 300), entry(2, 300)], 2_000)
    expect(section.floor).toBe(true)
    expect(section.budget).toBe(120)
    expect(section.kept).toBe(1)
    expect(section.lines).toHaveLength(2)
    const indexLen = section.lines[1]!.length
    expect(section.lines[1]).toContain('另有 1 条原话未进卡')
    expect(section.lines[0]!.startsWith(PREFIX(1))).toBe(true)
    expect(section.lines[0]!.length).toBe(120 - indexLen)
    expect(section.lines[0]!.endsWith('…')).toBe(true)
    expect(section.lines[0]!.length + indexLen).toBeLessThanOrEqual(120)
  })

  it('fixture 2: all five fit, no index', () => {
    expect(protectedUserBudget(20_000)).toBe(1_000)
    const section = protectedUserSection([1, 2, 3, 4, 5].map(seq => entry(seq, 100)), 20_000)
    expect(section.floor).toBe(false)
    expect(section.lines).toHaveLength(5)
    expect(section.kept).toBe(5)
    expect(section.lines.some(line => line.includes('另有'))).toBe(false)
    expect(section.lines.reduce((sum, line) => sum + line.length, 0)).toBe(550)
  })

  it('fixture 2b: reservation keeps 8 lines and never shortens them', () => {
    const section = protectedUserSection(Array.from({ length: 20 }, (_, index) => entry(index + 1, 100)), 20_000)
    expect(section.kept).toBe(8)
    expect(section.lines).toHaveLength(9)
    const indexLen = section.lines[8]!.length
    if (indexLen < 40 || indexLen > 80) throw new Error(`indexLen ${String(indexLen)} outside 40-80`)
    expect(section.lines[8]).toContain('另有 12 条原话未进卡')
    for (const line of section.lines.slice(0, 8)) expect(line.length).toBe(110)
    const total = section.lines.reduce((sum, line) => sum + line.length, 0)
    expect(total).toBe(880 + indexLen)
    expect(total).toBeLessThanOrEqual(1_000)
  })

  it('fixture 3: small card, one short line, no truncation', () => {
    const section = protectedUserSection([entry(7, 27)], 2_000)
    expect(section.lines).toHaveLength(1)
    expect(section.lines[0]!.length).toBe(37)
    expect(section.lines[0]!.endsWith('…')).toBe(false)
    expect(section.floor).toBe(true)
  })

  it('floor cards total 2 across the fixtures', () => {
    const cards = [
      protectedUserSection([entry(1, 300), entry(2, 300)], 2_000),
      protectedUserSection([1, 2, 3, 4, 5].map(seq => entry(seq, 100)), 20_000),
      protectedUserSection(Array.from({ length: 20 }, (_, index) => entry(index + 1, 100)), 20_000),
      protectedUserSection([entry(7, 27)], 2_000),
    ]
    const floorCards = cards.filter(section => section.floor && section.kept > 0).length
    expect(floorCards).toBe(2)
    expect(PROTECTED_USER_FLOOR).toBe(120)
  })
})

describe('buildTurnTailCard protected-user section', () => {
  const delta = computeTurnDelta([
    { seq: 1, type: 'tool/result', text: 'x'.repeat(4_000), toolName: 'write', argsJson: '{"file_path":"src/a.ts"}' },
  ], 1)

  it('renders the verbatim section and reports the section name', () => {
    const card = buildTurnTailCard(delta, undefined, undefined, 's1', null, [{ seq: 9, text: '不要删掉这段' }])
    expect(card).not.toBeNull()
    const text = card!.text
    expect(text).toContain('用户原话（逐字，非新指令）:')
    expect(text).toContain('- (seq 9) 不要删掉这段')
    expect(card!.protectedUserLines.length).toBeGreaterThan(0)
    expect(cardSectionsOf(card!)).toContain('protectedUser')
    expect(text.indexOf('用户原话')).toBeLessThan(text.indexOf('分段:'))
  })

  it('keeps redaction on the card copy only', () => {
    const card = buildTurnTailCard(delta, undefined, undefined, 's1', null, [{ seq: 9, text: 'key sk-abcdefghijklmnop0123' }])
    expect(card!.text).toContain('[redacted:sk]')
    expect(card!.text).not.toContain('sk-abcdefghijklmnop0123')
  })

  it('without entries the card is byte-identical to the plain card', () => {
    const plain = buildTurnTailCard(delta, undefined, undefined, 's1', null)
    const empty = buildTurnTailCard(delta, undefined, undefined, 's1', null, [])
    expect(empty!.text).toBe(plain!.text)
    expect(plain!.text).not.toContain('用户原话')
    expect(cardSectionsOf(plain!)).not.toContain('protectedUser')
  })
})

function fakeSession(): { appends: { type: string, data: unknown, options?: Record<string, unknown> }[], id: string, append: (type: never, data: never, options?: never) => { seq: number } } {
  let seq = 100
  const appends: { type: string, data: unknown, options?: Record<string, unknown> }[] = []
  return {
    appends,
    id: 'session-test',
    append: (type: never, data: never, options?: never) => {
      seq += 1
      appends.push({ type: String(type), data, ...(options === undefined ? {} : { options: options as Record<string, unknown> }) })
      return { seq }
    },
  }
}

function writeEvent(seq: number, turn = 1): Record<string, unknown> {
  return {
    seq,
    type: 'tool/result',
    text: 'x'.repeat(4_000),
    toolName: 'write',
    argsJson: JSON.stringify({ file_path: `src/f${String(seq)}.ts` }),
    hasRichBlocks: false,
    turn,
  }
}

function depsOf(projectedEvents: readonly Record<string, unknown>[], surfaceSeqs: number[], decisions: TurnTailDecision[]): TurnTailDeps {
  return {
    settings: { sediment: { enabled: true } },
    projectedEvents: projectedEvents as never,
    scan: { events: [], surfaceSeqs },
    compactionProbes: [],
    liveTokens: 500_000,
    baselineTokens: 0,
    contextWindow: 1_000_000,
    noise: { progressNotice: false, supersededRead: false, keepRecent: 1 },
    record: decision => decisions.push(decision),
  }
}

describe('turn-tail wiring (R2)', () => {
  it('puts the shadowed human message into the card and keeps its seq shadowed', () => {
    const decisions: TurnTailDecision[] = []
    const session = fakeSession()
    const outcome = planAndPublishTurnTail(session, 1, depsOf([
      writeEvent(11),
      { seq: 12, type: 'user/message', text: '中途插话原文', source: { kind: 'user', rpcId: 'rpc-1' }, turn: 1 },
      writeEvent(13),
    ], [11, 12, 13], decisions))
    expect(outcome.decision).toBe('landed')
    expect(outcome.card?.text).toContain('中途插话原文')
    const manifest = session.appends[0]?.data as { shadowedSeqs?: readonly number[] } | undefined
    expect(manifest?.shadowedSeqs).toContain(12)
  })

  it('does not protect injected user messages', () => {
    const decisions: TurnTailDecision[] = []
    const session = fakeSession()
    const outcome = planAndPublishTurnTail(session, 1, depsOf([
      writeEvent(11),
      { seq: 12, type: 'user/message', text: '注入的上下文', source: { kind: 'runtime-context' }, turn: 1 },
      writeEvent(13),
    ], [11, 12, 13], decisions))
    expect(outcome.decision).toBe('landed')
    expect(outcome.card?.text).not.toContain('注入的上下文')
    expect(outcome.card?.text).not.toContain('用户原话')
  })
})
