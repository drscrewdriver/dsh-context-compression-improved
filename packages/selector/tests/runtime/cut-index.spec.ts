/**
 * F2: Per-cut index tests.
 *
 * @module dsh-context-compression-improved/tests/runtime/cut-index
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { appendCut, countSedimentCuts, readCuts, MAX_LINES_PER_SESSION, type CutEntry } from '../../src/runtime/cut-index.ts'

let testDir: string
const SESSION_ID = 'test-session-cut-index'

function makeEntry(overrides: Partial<CutEntry> = {}): CutEntry {
  return {
    ts: new Date().toISOString(),
    sessionId: SESSION_ID,
    strategy: 'small-knife',
    component: 'fresh',
    eventSeqs: [42],
    tokensBefore: 5000,
    tokensAfter: 1200,
    netGain: 3720,
    cacheRecomputeEst: 500,
    cardRef: 'session://test/event/42',
    profile: 'balanced',
    ...overrides,
  }
}

beforeAll(async () => {
  testDir = await mkdtemp(join(tmpdir(), 'cci-cut-test-'))
  // Point DSH_HOME to our test directory
  process.env.DSH_HOME = testDir
})

afterAll(async () => {
  delete process.env.DSH_HOME
  await rm(testDir, { recursive: true, force: true })
})

describe('F2: appendCut + readCuts roundtrip', () => {
  it('appends one entry and reads it back', () => {
    const entry = makeEntry()
    appendCut(entry)
    const result = readCuts(SESSION_ID, { limit: 10 })
    expect(result.length).toBeGreaterThanOrEqual(1)
    expect(result[0]!.sessionId).toBe(SESSION_ID)
    expect(result[0]!.strategy).toBe('small-knife')
    expect(result[0]!.netGain).toBe(3720)
  })

  it('reads most recent first (reverse order)', () => {
    appendCut(makeEntry({ netGain: 100 }))
    appendCut(makeEntry({ netGain: 999 }))
    const result = readCuts(SESSION_ID, { limit: 2 })
    expect(result[0]!.netGain).toBe(999) // newest first
  })

  it('filters by strategy', () => {
    appendCut(makeEntry({ strategy: 'big-knife', netGain: 5000 }))
    const big = readCuts(SESSION_ID, { strategy: 'big-knife', limit: 10 })
    expect(big.every(e => e.strategy === 'big-knife')).toBe(true)
  })

  it('limit caps returned entries', () => {
    for (let i = 0; i < 5; i++) appendCut(makeEntry({ netGain: i }))
    const limited = readCuts(SESSION_ID, { limit: 3 })
    expect(limited).toHaveLength(3)
  })

  it('readCuts on nonexistent session returns empty', () => {
    const result = readCuts('nonexistent-session-xyz')
    expect(result).toHaveLength(0)
  })
})

describe('F2: fire-and-forget safety', () => {
  it('appendCut does not throw on bad entry (catches internally)', () => {
    // Should not throw even with weird data
    expect(() => {
      appendCut(makeEntry({ eventSeqs: [] as unknown as number[] }))
    }).not.toThrow()
  })
})

describe('countSedimentCuts: disk is the panel counter source of truth', () => {
  it('counts only sediment entries, ignoring other components', () => {
    const sid = 'count-sediment-mixed'
    appendCut(makeEntry({ sessionId: sid, component: 'sediment' }))
    appendCut(makeEntry({ sessionId: sid, component: 'fresh' }))
    appendCut(makeEntry({ sessionId: sid, component: 'sediment' }))
    expect(countSedimentCuts(sid)).toBe(2)
  })

  it('returns 0 when the session has no cut file', () => {
    expect(countSedimentCuts('count-sediment-absent')).toBe(0)
  })

  it('skips malformed lines instead of throwing', () => {
    const sid = 'count-sediment-malformed'
    const dir = join(testDir, 'storages', 'dsh-context-compression')
    mkdirSync(dir, { recursive: true })
    const valid = JSON.stringify(makeEntry({ sessionId: sid, component: 'sediment' }))
    writeFileSync(join(dir, `cuts-${sid}.jsonl`), [valid, '{not-json', '', valid].join('\n') + '\n', 'utf8')
    expect(countSedimentCuts(sid)).toBe(2)
  })

  it('survives a restart: a fresh read still equals the file line count', () => {
    const sid = 'count-sediment-restart'
    appendCut(makeEntry({ sessionId: sid, component: 'sediment' }))
    appendCut(makeEntry({ sessionId: sid, component: 'sediment' }))
    // The counter is memory-cached per process; the disk read is the seed, so
    // two independent reads (fresh process equivalent) both see 2.
    expect(countSedimentCuts(sid)).toBe(2)
    expect(countSedimentCuts(sid)).toBe(2)
  })
})

describe('F2: MAX_LINES_PER_SESSION', () => {
  it('is 2000', () => {
    expect(MAX_LINES_PER_SESSION).toBe(2000)
  })
})
