/**
 * Segment trace persistence (plan cci-forward-task-reference Phase 5).
 *
 * `DSH_HOME` is pinned to a temp dir by vitest.config.ts, so these writes never
 * touch the real `~/.dsh`.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  appendSegmentTrace,
  MAX_SEGMENT_LINES_PER_SESSION,
  readSegmentTraces,
  segmentTracePath,
  type SegmentTrace,
} from '../../../src/runtime/denoise/segment-trace.ts'

function traceOf(sessionId: string, turn: number, overrides: Partial<SegmentTrace> = {}): SegmentTrace {
  return {
    ts: new Date().toISOString(),
    sessionId,
    turn,
    key: `k-${String(turn)}`,
    unitIndex: 0,
    verdict: 'accepted',
    reason: 'accepted',
    ms: 420,
    upcomingUsed: true,
    promptChars: 1_800,
    upcomingChars: 180,
    factsLines: 5,
    conclusionsLines: 2,
    literalCount: 3,
    retried: false,
    startSeq: 10,
    endSeq: 14,
    ...overrides,
  }
}

describe('segment-trace', () => {
  it('writes under storages/dsh-context-compression as segments-<sid>.jsonl', () => {
    const path = segmentTracePath('abc')
    expect(path).toContain('dsh-context-compression')
    expect(path.endsWith('segments-abc.jsonl')).toBe(true)
  })

  it('appends and reads back newest first, with a limit and a turn filter', () => {
    const sessionId = `session-seg-${String(Date.now())}`
    appendSegmentTrace(traceOf(sessionId, 1, { key: 'k1' }))
    appendSegmentTrace(traceOf(sessionId, 2, { key: 'k2', reason: 'timeout', verdict: 'mechanical' }))
    appendSegmentTrace(traceOf(sessionId, 2, { key: 'k3', reason: 'foreign-echo', verdict: 'mechanical' }))
    const all = readSegmentTraces(sessionId)
    expect(all).toHaveLength(3)
    expect(all[0]?.key).toBe('k3')
    expect(readSegmentTraces(sessionId, { limit: 1 })[0]?.key).toBe('k3')
    expect(readSegmentTraces(sessionId, { turn: 1 }).map(line => line.key)).toEqual(['k1'])
    expect(readSegmentTraces(sessionId).every(line => line.ms >= 0)).toBe(true)
  })

  it('returns nothing for an unknown session and skips malformed lines', () => {
    expect(readSegmentTraces('session-no-such-file-xyz')).toEqual([])
    const sessionId = `session-seg-bad-${String(Date.now())}`
    appendSegmentTrace(traceOf(sessionId, 1))
    const path = segmentTracePath(sessionId)
    writeFileSync(path, readFileSync(path, 'utf8') + '{not json\n', 'utf8')
    expect(readSegmentTraces(sessionId)).toHaveLength(1)
  })

  it('is content-free: the line carries no summary text', () => {
    const sessionId = `session-seg-privacy-${String(Date.now())}`
    appendSegmentTrace(traceOf(sessionId, 4))
    const raw = readFileSync(segmentTracePath(sessionId), 'utf8')
    expect(raw.includes('【事实】')).toBe(false)
    expect(raw.includes('Pending:')).toBe(false)
    const parsed = JSON.parse(raw.trim()) as Record<string, unknown>
    expect(Object.values(parsed).some(value => typeof value === 'string' && value.length > 60)).toBe(false)
  })

  it('enforces the line cap by keeping the newest half', () => {
    const sessionId = `session-seg-cap-${String(Date.now())}`
    const path = segmentTracePath(sessionId)
    const seed = Array.from(
      { length: MAX_SEGMENT_LINES_PER_SESSION + 5 },
      (_, index) => JSON.stringify(traceOf(sessionId, index)),
    ).join('\n') + '\n'
    writeFileSync(path, seed, 'utf8')
    appendSegmentTrace(traceOf(sessionId, 9_999))
    const kept = readSegmentTraces(sessionId, { limit: 0 })
    expect(kept.length).toBeLessThanOrEqual(MAX_SEGMENT_LINES_PER_SESSION)
    expect(kept.length).toBeGreaterThan(Math.floor(MAX_SEGMENT_LINES_PER_SESSION / 2))
    expect(kept[0]?.turn).toBe(9_999)
  })

  it('never throws when the target is unwritable', () => {
    // DSH_HOME points at a plain FILE, so the storage dir can never be created.
    // An absolute blocker matters here: a malformed relative value would make
    // the writer create directories inside the repository instead.
    const original = process.env.DSH_HOME
    const blocker = join(tmpdir(), `cci-seg-unwritable-${String(Date.now())}.txt`)
    writeFileSync(blocker, 'blocker', 'utf8')
    process.env.DSH_HOME = blocker
    try {
      expect(() => appendSegmentTrace(traceOf('session-seg-unwritable', 1))).not.toThrow()
    } finally {
      if (original === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = original
      rmSync(blocker, { force: true })
    }
  })
})
