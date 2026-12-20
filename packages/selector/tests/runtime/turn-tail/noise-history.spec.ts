/**
 * History-injection cleanup (plan cci-breakpoint-hot-compression §三, R3).
 *
 * The `runtime-context` snapshot and the progress-board injection re-land one
 * user/message per turn. These tests lock the two noise families, the shared
 * class judge, the projection that must carry `source`, and the digest-side
 * folding that keeps the two seams from drifting apart.
 */
import { describe, expect, it } from 'vitest'
import {
  collectNoise,
  historyInjectionClass,
  projectNoiseEvents,
  progressBoardRule,
  runtimeContextRule,
  type NoiseEvent,
  type NoiseScan,
} from '../../../src/runtime/turn-tail/noise.ts'
import { noiseRules } from '../../../src/runtime/turn-tail/index.ts'
import { collectTurnMessages, foldHistoryInjections, type DigestEvent } from '../../../src/runtime/digest/ingest.ts'

function snapshot(seq: number, text: string): NoiseEvent {
  return { seq, type: 'user/message', text, source: { kind: 'runtime-context' } }
}

function board(seq: number, text: string): NoiseEvent {
  return { seq, type: 'user/message', text, source: { kind: 'plugin:dsh-progress-union', form: 'board', summary: '任务板' } }
}

function notice(seq: number): NoiseEvent {
  return {
    seq,
    type: 'user/message',
    text: '协议提醒',
    source: { kind: 'plugin:dsh-progress-union', form: 'notice', summary: '任务进度上报协议' },
  }
}

function scanOf(events: readonly NoiseEvent[]): NoiseScan {
  return { events, surfaceSeqs: events.map(event => event.seq) }
}

describe('historyInjectionClass — the ONE judge shared by both seams', () => {
  it('maps the two accumulating channels and nothing else', () => {
    expect(historyInjectionClass({ kind: 'runtime-context' })).toBe('runtime-context')
    expect(historyInjectionClass({ kind: 'plugin:dsh-progress-union', form: 'board' })).toBe('progress-board')
    expect(historyInjectionClass({ kind: 'plugin:dsh-progress-union', form: 'notice' })).toBeUndefined()
    expect(historyInjectionClass({ kind: 'user' })).toBeUndefined()
    expect(historyInjectionClass(undefined)).toBeUndefined()
  })
})

describe('runtimeContextRule', () => {
  it('folds every older snapshot and keeps the newest verbatim', () => {
    const events = [snapshot(1, 'snapshot A'), snapshot(2, 'snapshot B'), snapshot(3, 'snapshot C')]
    const plan = collectNoise(scanOf(events), 0, [runtimeContextRule(1)])
    expect(plan.excludedSeqs).toEqual(new Set([1, 2]))
    expect(plan.hits).toHaveLength(1)
    expect(plan.hits[0]?.rule).toBe('runtime-context')
    expect(plan.hits[0]?.seqs).toEqual([1, 2])
    expect(plan.tokens).toBeGreaterThan(0)
  })

  it('keepRecent=0 folds all of them', () => {
    const events = [snapshot(1, 'A'), snapshot(2, 'B')]
    const plan = collectNoise(scanOf(events), 0, [runtimeContextRule(0)])
    expect([...plan.excludedSeqs]).toEqual([1, 2])
  })

  it('never selects a real user message or a tool result', () => {
    const events: NoiseEvent[] = [
      { seq: 1, type: 'user/message', text: '真人说话', source: { kind: 'user' } },
      { seq: 2, type: 'tool/result', text: 'body', toolName: 'read' },
    ]
    expect(collectNoise(scanOf(events), 0, [runtimeContextRule(1)]).hits).toEqual([])
  })
})

describe('progressBoardRule', () => {
  it('folds board injections but leaves the protocol notice to its own rule', () => {
    const events = [board(1, 'board A'), notice(2), board(3, 'board B')]
    const plan = collectNoise(scanOf(events), 0, [progressBoardRule(1)])
    expect([...plan.excludedSeqs]).toEqual([1])
  })
})

describe('noiseRules — settings gate', () => {
  it('adds no history rule when the switches are off (zero fold)', () => {
    const rules = noiseRules({ progressNotice: false, supersededRead: false, keepRecent: 1, runtimeContext: false, progressBoard: false })
    expect(rules).toEqual([])
    const plan = collectNoise(scanOf([snapshot(1, 'A'), snapshot(2, 'B')]), 0, rules)
    expect(plan.hits).toEqual([])
    expect(plan.tokens).toBe(0)
  })

  it('runtime-context is on by default and the board stays off', () => {
    const ids = noiseRules({ progressNotice: false, supersededRead: false, keepRecent: 1, runtimeContext: true }).map(rule => rule.id)
    expect(ids).toEqual(['runtime-context'])
    const boardIds = noiseRules({ progressNotice: false, supersededRead: false, keepRecent: 1, runtimeContext: true, progressBoard: true }).map(rule => rule.id)
    expect(boardIds).toEqual(['runtime-context', 'progress-board'])
  })
})

describe('projectNoiseEvents — the source triple survives projection (task_27)', () => {
  it('keeps kind/form/summary readable so the new rules can match', () => {
    const projected = projectNoiseEvents(
      [
        { seq: 1, type: 'user/message', data: { source: { kind: 'runtime-context', form: 'snapshot', summary: 'ctx' } } },
        { seq: 2, type: 'user/message', data: { source: { kind: 'plugin:dsh-progress-union', form: 'board', summary: '任务板' } } },
        { seq: 3, type: 'user/message', data: { source: { kind: 'user' } } },
      ],
      { textOf: () => 'body', callInfo: () => undefined },
    )
    expect(projected[0]?.source?.kind).toBe('runtime-context')
    expect(projected[0]?.source?.form).toBe('snapshot')
    expect(projected[0]?.source?.summary).toBe('ctx')
    expect(projected[1]?.source?.form).toBe('board')
    expect(projected[2]?.source?.kind).toBe('user')
  })

  it('drops events without a numeric seq and keeps user/assistant/tool only', () => {
    const projected = projectNoiseEvents(
      [
        { type: 'user/message', data: {} },
        { seq: 2, type: 'turn/end', data: {} },
        { seq: 3, type: 'assistant/message', data: {} },
      ],
      { textOf: () => '', callInfo: () => undefined },
    )
    expect(projected.map(event => event.seq)).toEqual([3])
  })
})

function ctxEvent(seq: number, id: string, text: string): DigestEvent {
  return { seq, type: 'user/message', data: { id, role: 'user', content: [{ type: 'text', text }], source: { kind: 'runtime-context' } } }
}

describe('digest ingest — history injection folding (task_30)', () => {
  function fixture(): DigestEvent[] {
    return [
      { seq: 0, type: 'turn/start', data: { turn: 2 } },
      { seq: 1, type: 'user/message', data: { id: 'u1', role: 'user', content: [{ type: 'text', text: '干活' }], source: { kind: 'user' } } },
      ctxEvent(2, 'c1', 'snapshot 1'),
      ctxEvent(3, 'c2', 'snapshot 2'),
      ctxEvent(4, 'c3', 'snapshot 3'),
      { seq: 5, type: 'turn/end', data: { turn: 2, reason: 'submit' } },
    ]
  }

  it('keeps the newest snapshot and folds the older run into one locator line', () => {
    const messages = collectTurnMessages(fixture(), 2)
    expect(messages.map(message => message.id)).toEqual(['u1', 'c1', 'c2', 'c3'])
    expect(messages[0]?.text).toBe('干活')
    expect(messages[1]?.text).toBe('[noise: runtime-context seq 2-3]')
    expect(messages[2]?.text).toBe('[noise: runtime-context seq 2-3]')
    expect(messages[3]?.text).toBe('snapshot 3')
  })

  it('a single snapshot is never folded', () => {
    const messages = collectTurnMessages([
      { seq: 0, type: 'turn/start', data: { turn: 2 } },
      ctxEvent(1, 'c1', 'only snapshot'),
      { seq: 2, type: 'turn/end', data: { turn: 2, reason: 'submit' } },
    ], 2)
    expect(messages[0]?.text).toBe('only snapshot')
  })

  it('foldHistoryInjections matches the class judge rather than the role', () => {
    const folded = foldHistoryInjections(
      [
        { id: 'a', role: 'user', text: 'snap A', seq: 1 },
        { id: 'b', role: 'user', text: 'snap B', seq: 2 },
        { id: 'c', role: 'assistant', text: 'answer', seq: 3 },
      ],
      [1, 2, 3],
      ['runtime-context', 'runtime-context', undefined],
    )
    expect(folded.map(message => message.text)).toEqual(['[noise: runtime-context seq 1-1]', 'snap B', 'answer'])
    expect(folded.map(message => message.id)).toEqual(['a', 'b', 'c'])
  })
})