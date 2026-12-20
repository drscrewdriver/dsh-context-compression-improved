/**
 * Opt-in disk mirror of the segment draft cache (plan
 * cci-breakpoint-hot-compression, task_22).
 *
 * Three properties matter, and only these: a written draft reads back, a
 * corrupt line is skipped instead of poisoning the file, and an expired row is
 * never handed to the apply seam.
 */
import { mkdtempSync, rmSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  appendDraftToDisk,
  readDraftsFromDisk,
  segmentStorePath,
} from '../../../src/runtime/breakpoint/disk-cache.ts'
import type { SegmentCardDraft } from '../../../src/runtime/breakpoint/draft-cache.ts'

let home = ''

function draft(overrides: Partial<SegmentCardDraft> = {}): SegmentCardDraft {
  return {
    sessionId: 's1',
    turn: 2,
    startSeq: 10,
    endSeq: 20,
    shadowedSeqs: [10, 11, 12],
    seqsHash: 'hash-a',
    anchorsSignature: 'anchors-a',
    text: 'CCI 分段卡。turn 2，区间 seq 10-20',
    sourceTokens: 20_000,
    retainedTokens: 400,
    saving: 19_600,
    createdAt: 1_000,
    shape: 'plain',
    ...overrides,
  }
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'cci-segments-'))
})

afterEach(() => {
  rmSync(home, { recursive: true, force: true })
})

describe('segment disk mirror', () => {
  it('writes one JSONL row per draft and reads it back', () => {
    appendDraftToDisk(draft(), home)
    appendDraftToDisk(draft({ startSeq: 30, endSeq: 40 }), home)
    const path = segmentStorePath('s1', home)
    expect(path.endsWith('segments-s1.jsonl')).toBe(true)
    const read = readDraftsFromDisk('s1', 1_500, 60_000, home)
    expect(read.map(entry => `${String(entry.startSeq)}-${String(entry.endSeq)}`)).toEqual(['10-20', '30-40'])
    expect(read[0]?.text).toBe('CCI 分段卡。turn 2，区间 seq 10-20')
  })

  it('skips a corrupt line instead of dropping the whole mirror', () => {
    appendDraftToDisk(draft(), home)
    const path = segmentStorePath('s1', home)
    appendFileSync(path, '{not json\n', 'utf8')
    appendFileSync(path, '{"sessionId":"s1"}\n', 'utf8')
    const read = readDraftsFromDisk('s1', 1_500, 60_000, home)
    expect(read).toHaveLength(1)
  })

  it('returns nothing for an expired row or an unknown session', () => {
    appendDraftToDisk(draft(), home)
    expect(readDraftsFromDisk('s1', 1_000 + 60_001, 60_000, home)).toEqual([])
    expect(readDraftsFromDisk('s-other', 1_500, 60_000, home)).toEqual([])
    expect(readDraftsFromDisk('s1', 1_500, 60_000, join(home, 'missing'))).toEqual([])
  })

  it('keeps the newest row per range and never another session\'s draft', () => {
    appendDraftToDisk(draft({ text: 'old', createdAt: 1_000 }), home)
    appendDraftToDisk(draft({ text: 'new', createdAt: 1_200 }), home)
    appendDraftToDisk(draft({ sessionId: 's2', text: 'other' }), home)
    const read = readDraftsFromDisk('s1', 1_500, 60_000, home)
    expect(read).toHaveLength(1)
    expect(read[0]?.text).toBe('new')
  })

  it('survives a directory that cannot be created (append is best-effort)', () => {
    // A file where the storage directory should be: mkdir fails, append swallows.
    const blocker = join(home, 'blocker')
    writeFileSync(blocker, 'x', 'utf8')
    expect(() => appendDraftToDisk(draft(), join(blocker, 'nested'))).not.toThrow()
  })

  it('the path never escapes the storage directory', () => {
    const path = segmentStorePath('../../etc/passwd', home)
    expect(path).toContain(join('storages', 'dsh-context-compression'))
    expect(path.endsWith('segments-_.._etc_passwd.jsonl') || path.includes('segments-')).toBe(true)
    expect(path.includes('..')).toBe(false)
    mkdirSync(join(home, 'storages', 'dsh-context-compression'), { recursive: true })
  })
})