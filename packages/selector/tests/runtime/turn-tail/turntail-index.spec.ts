import { describe, expect, it } from 'vitest'
import { appendTurnTailDecision, readTurnTailDecisions, turnTailIndexPath } from '../../../src/runtime/turntail-index.ts'

function decision(sessionId: string, turn: number): Parameters<typeof appendTurnTailDecision>[0] {
  return {
    ts: new Date().toISOString(),
    sessionId,
    turn,
    mode: 'turn-card',
    decision: 'landed',
    reason: 'landed',
    spanSeqs: [turn, turn + 1],
    tokensBefore: 10_000,
    tokensAfter: 500,
    errorLinesCount: 1,
    redundantCount: 0,
  }
}

describe('turntail-index', () => {
  it('appends and reads back most recent first with a limit', () => {
    const sessionId = `session-index-${Date.now()}`
    for (let turn = 1; turn <= 3; turn += 1) appendTurnTailDecision(decision(sessionId, turn))
    const all = readTurnTailDecisions(sessionId)
    expect(all).toHaveLength(3)
    expect(all[0]?.turn).toBe(3)
    expect(readTurnTailDecisions(sessionId, { limit: 1 })[0]?.turn).toBe(3)
  })

  it('returns an empty list for an unknown session', () => {
    expect(readTurnTailDecisions('session-does-not-exist')).toEqual([])
  })

  it('resolves its file under storages/dsh-context-compression', () => {
    expect(turnTailIndexPath('abc')).toContain('dsh-context-compression')
    expect(turnTailIndexPath('abc').endsWith('turntail-abc.jsonl')).toBe(true)
  })
})
