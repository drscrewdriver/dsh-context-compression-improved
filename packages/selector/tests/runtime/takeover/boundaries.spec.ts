/**
 * Candidate compact boundaries + snapping (plan cci-breakpoint-hot-compression,
 * task_39 / spec E4 step 2).
 */
import { describe, expect, it } from 'vitest'
import {
  collectCompactBoundaries,
  nearestBoundary,
} from '../../../src/runtime/takeover/boundaries.ts'

describe('collectCompactBoundaries', () => {
  it('merges unit starts, turn starts and landed card seqs in ascending order', () => {
    const boundaries = collectCompactBoundaries({
      units: [{ startSeq: 40 }, { startSeq: 12 }],
      turnStarts: [8, 90],
      landedSeqs: [61, 12],
    })
    expect(boundaries).toEqual([8, 12, 40, 61, 90])
  })

  it('drops duplicates and keeps the numeric (not lexicographic) order', () => {
    const boundaries = collectCompactBoundaries({
      units: [{ startSeq: 100 }, { startSeq: 99 }, { startSeq: 9 }],
      turnStarts: [9],
    })
    expect(boundaries).toEqual([9, 99, 100])
  })

  it('returns an empty list when nothing is known', () => {
    expect(collectCompactBoundaries({})).toEqual([])
    expect(collectCompactBoundaries({ units: [], turnStarts: [], landedSeqs: [] })).toEqual([])
  })

  it('honours the optional span bounds', () => {
    const boundaries = collectCompactBoundaries({
      units: [{ startSeq: 5 }, { startSeq: 15 }, { startSeq: 25 }],
      from: 10,
      to: 20,
    })
    expect(boundaries).toEqual([15])
  })

  it('ignores non-integer or negative seqs instead of poisoning the sort', () => {
    const boundaries = collectCompactBoundaries({
      units: [{ startSeq: 7 }, { startSeq: -1 }, { startSeq: 3.5 }],
      turnStarts: [Number.NaN],
    })
    expect(boundaries).toEqual([7])
  })
})

describe('nearestBoundary', () => {
  const candidates = [10, 20, 30, 40]

  it('returns the closest candidate inside the band', () => {
    expect(nearestBoundary(candidates, 27, 0, 100)).toBe(30)
    expect(nearestBoundary(candidates, 21, 0, 100)).toBe(20)
  })

  it('ties go to the later boundary (keep a little more context)', () => {
    expect(nearestBoundary(candidates, 25, 0, 100)).toBe(30)
  })

  it('returns undefined when the band holds no candidate', () => {
    expect(nearestBoundary(candidates, 55, 60, 100)).toBeUndefined()
  })

  it('accepts a reversed band (min > max) by normalising it', () => {
    expect(nearestBoundary(candidates, 27, 100, 0)).toBe(30)
  })

  it('bands are inclusive at both ends', () => {
    expect(nearestBoundary(candidates, 10, 10, 10)).toBe(10)
  })
})