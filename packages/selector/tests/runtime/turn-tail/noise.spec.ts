import { describe, expect, it } from 'vitest'
import {
  collectNoise,
  isSupersededRead,
  matchesProgressNotice,
  progressNoticeRule,
  supersededReadRule,
  type NoiseEvent,
  type NoiseRule,
} from '../../../src/runtime/turn-tail/noise.ts'

function notice(seq: number, text = '任务进度上报协议'): NoiseEvent {
  return {
    seq,
    type: 'user/message',
    text,
    source: { kind: 'plugin:dsh-progress-union', form: 'notice', summary: '任务进度上报协议' },
  }
}

const surfaceAll = (events: readonly NoiseEvent[]): number[] => events.map(event => event.seq)

describe('collectNoise', () => {
  it('merges contiguous seqs into one run', () => {
    const events = [notice(1), notice(2), notice(3)]
    const plan = collectNoise({ events, surfaceSeqs: surfaceAll(events) }, 1, [progressNoticeRule(0)])
    expect(plan.hits).toHaveLength(1)
    expect(plan.hits[0]?.seqs).toEqual([1, 2, 3])
    expect(plan.excludedSeqs.size).toBe(3)
    expect(plan.tokens).toBeGreaterThan(0)
  })

  it('keeps the newest N reminders (keepRecent)', () => {
    const events = [notice(5), notice(9), notice(12)]
    const plan = collectNoise({ events, surfaceSeqs: surfaceAll(events) }, 1, [progressNoticeRule(1)])
    const folded = plan.hits.flatMap(hit => hit.seqs)
    expect(folded).toEqual([5, 9])
    expect(plan.excludedSeqs.has(12)).toBe(false)
  })

  it('never selects non-target sources or non-notice forms', () => {
    const events: NoiseEvent[] = [
      { seq: 1, type: 'user/message', text: 'hi', source: { kind: 'user' } },
      { seq: 2, type: 'user/message', text: 'x', source: { kind: 'plugin:dsh-progress-union', form: 'card', summary: '任务进度上报协议' } },
      { seq: 3, type: 'user/message', text: 'y', source: { kind: 'plugin:dsh-progress-union', form: 'notice', summary: 'other' } },
    ]
    const plan = collectNoise({ events, surfaceSeqs: surfaceAll(events) }, 1, [progressNoticeRule(0)])
    expect(plan.hits).toHaveLength(0)
    expect(matchesProgressNotice(events[0] as NoiseEvent)).toBe(false)
  })

  it('only selects events that are still on the surface', () => {
    const events = [notice(1), notice(2), notice(3)]
    const plan = collectNoise({ events, surfaceSeqs: [2, 3] }, 1, [progressNoticeRule(0)])
    expect(plan.hits.map(hit => hit.seqs)).toEqual([[2, 3]])
  })

  it('marks historical reads superseded by a later read of the same path', () => {
    const events: NoiseEvent[] = [
      { seq: 1, type: 'tool/result', text: 'a', toolName: 'read', argsJson: '{"file_path":"a.ts","offset":0,"limit":20}' },
      { seq: 2, type: 'tool/result', text: 'b', toolName: 'read', argsJson: '{"file_path":"b.ts"}' },
      { seq: 3, type: 'tool/result', text: 'c', toolName: 'read', argsJson: '{"file_path":"a.ts"}' },
    ]
    const plan = collectNoise({ events, surfaceSeqs: surfaceAll(events) }, 1, [supersededReadRule()])
    expect(plan.rules).toEqual(['superseded-read'])
    expect(plan.hits.map(hit => hit.seqs)).toEqual([[1]])
    expect(isSupersededRead(
      { path: 'a.ts', range: { offset: 0, limit: 5 } },
      [{ path: 'a.ts' }],
    )).toBe(true)
  })
})

function rulesOf(...rules: NoiseRule[]): readonly NoiseRule[] { return rules }
void rulesOf

describe('replacement kind and merge policy (CCI#15)', () => {
  it('superseded-read replaces in place with tool/result and never merges runs', () => {
    const rule = supersededReadRule()
    expect(rule.replacementKind).toBe('tool-result')
    expect(rule.mergeRuns).toBe(false)
  })

  it('three adjacent superseded tool/results yield three independent hits', () => {
    // An assistant message declaring three calls must stay answered by three
    // results: folding them into ONE replacement drops two results and the
    // adapter serializes N calls / 1 result (INVALID_REQUEST).
    const events: NoiseEvent[] = [
      { seq: 1, type: 'tool/result', text: 'a1', toolName: 'read', argsJson: '{"file_path":"a.ts","offset":0,"limit":10}' },
      { seq: 2, type: 'tool/result', text: 'a2', toolName: 'read', argsJson: '{"file_path":"a.ts","offset":10,"limit":10}' },
      { seq: 3, type: 'tool/result', text: 'a3', toolName: 'read', argsJson: '{"file_path":"a.ts","offset":20,"limit":10}' },
      { seq: 4, type: 'tool/result', text: 'a4', toolName: 'read', argsJson: '{"file_path":"a.ts"}' },
    ]
    const plan = collectNoise({ events, surfaceSeqs: surfaceAll(events) }, 1, [supersededReadRule()])
    expect(plan.hits).toHaveLength(3)
    expect(plan.hits.map(hit => hit.seqs)).toEqual([[1], [2], [3]])
    expect(plan.hits.every(hit => hit.replacementKind === 'tool-result')).toBe(true)
  })

  it('progress-notice keeps replacing with user/message and merging runs', () => {
    expect(progressNoticeRule().replacementKind).toBe('user-message')
    expect(progressNoticeRule().mergeRuns).toBe(true)
  })
})

