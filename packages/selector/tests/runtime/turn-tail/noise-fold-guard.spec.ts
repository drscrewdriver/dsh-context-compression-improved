import { describe, expect, it } from 'vitest'
import { planAndPublishTurnTail, type TurnTailDeps } from '../../../src/runtime/turn-tail/index.ts'
import type { NoiseEvent } from '../../../src/runtime/turn-tail/noise.ts'

interface FakeAppend {
  readonly type: string
  readonly data: unknown
  readonly options?: Record<string, unknown>
}

function fakeSession(events: unknown[]): {
  appends: FakeAppend[]
  id: string
  events: unknown[]
  snapshotEvents: () => readonly unknown[]
  append: (type: never, data: never, options?: never) => { seq: number }
} {
  const appends: FakeAppend[] = []
  const log = [...events]
  let seq = 100
  return {
    appends,
    id: 'session-noise-guard',
    events: log,
    snapshotEvents: () => log,
    append: (type: never, data: never, options?: never) => {
      seq += 1
      appends.push({ type: String(type), data, ...(options === undefined ? {} : { options: options as Record<string, unknown> }) })
      log.push({ seq, type: String(type), data })
      return { seq }
    },
  }
}

function readResult(seq: number, text: string): NoiseEvent {
  return { seq, type: 'tool/result', text, toolName: 'read', argsJson: '{"file_path":"src/a.ts"}' }
}

function progressNotice(seq: number): NoiseEvent {
  return {
    seq,
    type: 'user/message',
    text: '任务进度上报协议'.repeat(40),
    source: { kind: 'plugin:dsh-progress-union', form: 'notice', summary: '任务进度上报协议' },
  }
}

describe('turn/end noise fold guard (#16/#17)', () => {
  it('refuses the superseded-read stub as a user/message card at a closed turn, keeps progress-notice fold', () => {
    // Whole log: turn/start(0) → notice(1) → read1(2) → read2(3) → turn/end(4)
    const log = [
      { seq: 0, type: 'turn/start', data: { turn: 1 } },
      { seq: 1, type: 'user/message', data: { content: [{ type: 'text', text: '任务进度上报协议'.repeat(40) }], source: { kind: 'plugin:dsh-progress-union', form: 'notice', summary: '任务进度上报协议' } } },
      { seq: 2, type: 'tool/result', data: { message: { role: 'tool', toolCallId: 'c-old', content: [{ type: 'text', text: 'old read '.repeat(500) }] } } },
      { seq: 3, type: 'tool/result', data: { message: { role: 'tool', toolCallId: 'c-new', content: [{ type: 'text', text: 'new read '.repeat(500) }] } } },
      { seq: 4, type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ]
    const session = fakeSession(log)
    const deps: TurnTailDeps = {
      settings: { sediment: { enabled: false } },
      projectedEvents: [],
      scan: { events: [progressNotice(1), readResult(2, 'old read '.repeat(500)), readResult(3, 'new read '.repeat(500))], surfaceSeqs: [1, 2, 3] },
      compactionProbes: [],
      liveTokens: 5_000,
      baselineTokens: 0,
      contextWindow: 1_000_000,
      noise: { progressNotice: true, supersededRead: true, keepRecent: 0 },
    }
    const outcome = planAndPublishTurnTail(session, 1, deps)
    expect(outcome.decision).toBe('skipped')
    expect(outcome.reason).toBe('mode-off')
    // Only the progress-notice fold landed: one manifest + one user/message.
    expect(session.appends.map(entry => entry.type)).toEqual(['compaction/prune', 'user/message'])
    const replacement = session.appends[1]
    const options = replacement?.options as { surfaceOp?: unknown; sourceEventSeqs?: number[] }
    expect(options.surfaceOp).toEqual({ op: 'replace', startSeq: 1, endSeq: 1 })
    expect(options.sourceEventSeqs).toEqual([101, 1])
    for (const entry of session.appends) {
      const seqs = (entry.options as { sourceEventSeqs?: number[] } | undefined)?.sourceEventSeqs ?? []
      expect(seqs).not.toContain(2)
      expect(seqs).not.toContain(3)
    }
    // The refused hit is not counted as folded.
    expect(outcome.noise.hits).toBe(1)
  })
})
