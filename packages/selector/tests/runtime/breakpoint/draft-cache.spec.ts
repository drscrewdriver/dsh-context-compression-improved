import { describe, expect, it } from 'vitest'
import {
  createDraftCache,
  hashSeqs,
  signatureOf,
  type SegmentCardDraft,
} from '../../../src/runtime/breakpoint/draft-cache.ts'

function draft(overrides: Partial<SegmentCardDraft> = {}): SegmentCardDraft {
  const seqs = [10, 11]
  return {
    sessionId: 'sid-1',
    turn: 3,
    startSeq: 10,
    endSeq: 11,
    shadowedSeqs: seqs,
    seqsHash: hashSeqs(seqs),
    anchorsSignature: signatureOf([{ seq: 1, kind: 'user' }, { seq: 12, kind: 'failure' }]),
    text: 'CCI 分段卡。turn 3',
    sourceTokens: 900,
    retainedTokens: 120,
    saving: 780,
    createdAt: 1000,
    shape: 'plain',
    ...overrides,
  }
}

const query = (overrides: Record<string, unknown> = {}) => ({
  sessionId: 'sid-1',
  startSeq: 10,
  endSeq: 11,
  seqsHash: hashSeqs([10, 11]),
  anchorsSignature: signatureOf([{ seq: 1, kind: 'user' }, { seq: 12, kind: 'failure' }]),
  now: 1000,
  ...overrides,
})

describe('createDraftCache', () => {
  it('hits a draft with matching seqs and anchors', () => {
    const cache = createDraftCache()
    const stored = draft()
    cache.store(stored)
    expect(cache.get(query())).toBe(stored)
    expect(cache.size('sid-1')).toBe(1)
  })

  it('drops the draft when the covered seqs changed', () => {
    const cache = createDraftCache()
    cache.store(draft())
    const laterSeqs = hashSeqs([10, 11, 13])
    expect(cache.get(query({ seqsHash: laterSeqs }))).toBeUndefined()
    expect(cache.size('sid-1')).toBe(0)
  })

  it('drops the draft when the breakpoint set moved', () => {
    const cache = createDraftCache()
    cache.store(draft())
    const moved = signatureOf([{ seq: 1, kind: 'user' }, { seq: 9, kind: 'write' }])
    expect(cache.get(query({ anchorsSignature: moved }))).toBeUndefined()
    expect(cache.size('sid-1')).toBe(0)
  })

  it('expires past the TTL and keeps a draft inside it', () => {
    const cache = createDraftCache({ ttlMs: 500 })
    cache.store(draft())
    expect(cache.get(query({ now: 1500 }))).toBeDefined()
    expect(cache.get(query({ now: 1501 }))).toBeUndefined()
    expect(cache.size('sid-1')).toBe(0)
  })

  it('evicts the least recently used draft past max', () => {
    const cache = createDraftCache({ max: 2 })
    cache.store(draft({ startSeq: 10, endSeq: 11 }))
    cache.store(draft({ startSeq: 20, endSeq: 21, seqsHash: hashSeqs([20, 21]) }))
    // Touch the first so the second becomes the LRU entry.
    expect(cache.get(query())).toBeDefined()
    cache.store(draft({ startSeq: 30, endSeq: 31, seqsHash: hashSeqs([30, 31]) }))
    expect(cache.size('sid-1')).toBe(2)
    const gone = cache.get(query({ startSeq: 20, endSeq: 21, seqsHash: hashSeqs([20, 21]) }))
    expect(gone).toBeUndefined()
    expect(cache.get(query())).toBeDefined()
  })

  it('keeps the cache size hard-bounded under sustained insertion (S5)', () => {
    const cache = createDraftCache({ max: 8 })
    // A long-lived session keeps producing drafts; the size must plateau at
    // `max` instead of growing with the turn count (the one-hour curve).
    for (let index = 0; index < 200; index += 1) {
      const start = 100 + index * 2
      const end = start + 1
      cache.store(draft({ startSeq: start, endSeq: end, seqsHash: hashSeqs([start, end]), createdAt: 1_000 }))
      expect(cache.size('sid-1')).toBeLessThanOrEqual(8)
    }
    expect(cache.size('sid-1')).toBe(8)
  })

  it('keeps sessions apart and clears on demand', () => {
    const cache = createDraftCache()
    cache.store(draft())
    cache.store(draft({ sessionId: 'sid-2' }))
    expect(cache.size('sid-1')).toBe(1)
    expect(cache.size('sid-2')).toBe(1)
    cache.clear('sid-1')
    expect(cache.size('sid-1')).toBe(0)
    expect(cache.size('sid-2')).toBe(1)
    cache.clear()
    expect(cache.size('sid-2')).toBe(0)
  })
})