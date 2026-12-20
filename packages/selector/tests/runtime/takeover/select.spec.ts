/**
 * Self-selected compaction range (plan cci-breakpoint-hot-compression, task_40 /
 * spec E4).
 *
 * The five cases the takeover depends on: never split a call/result pair, snap
 * to a natural boundary while keeping MORE (up to +25%), fall back to keeping
 * LESS (down to −25%) when nothing fits above, give up beyond the band, and keep
 * a `system/message` head out of the range.
 */
import { describe, expect, it } from 'vitest'
import { selectCompactRange, type PricedSurfaceNode } from '../../../src/runtime/takeover/select.ts'

/** `count` nodes of `tokens` each, seqs 1..count. */
function priced(count: number, tokens: number): PricedSurfaceNode[] {
  return Array.from({ length: count }, (_, index) => ({ seq: index + 1, tokens }))
}

const balanced = (): boolean => true

describe('selectCompactRange — Host selection replica', () => {
  it('retains the priced tail and never splits a tool pair', () => {
    const nodes = priced(10, 10_000) // 100k total, retain 20k → cut at index 8
    // The Host position (seq 9) splits a pair; the cut must slide left to seq 7.
    const splitAt = new Set([9])
    const range = selectCompactRange({
      nodes,
      systemHead: false,
      retainTokens: 20_000,
      balancedBefore: seq => !splitAt.has(seq),
      balancedAfter: balanced,
      snap: 'off',
    })
    expect(range).not.toBeNull()
    expect(range!.start).toBe(1)
    expect(range!.end).toBe(7) // seq 7 is the last compacted node after sliding to index 7
    expect(range!.snapped).toBe('none')
    expect(range!.reason).toBe('host-balanced')
  })

  it('returns null when the surface is empty or holds nothing compactable', () => {
    expect(selectCompactRange({
      nodes: [],
      systemHead: false,
      balancedBefore: balanced,
      balancedAfter: balanced,
    })).toBeNull()
    expect(selectCompactRange({
      nodes: priced(2, 1_000),
      systemHead: false,
      retainTokens: 20_000,
      balancedBefore: balanced,
      balancedAfter: balanced,
    })).toBeNull()
  })
})

describe('selectCompactRange — natural snap', () => {
  it('snaps BACKWARDS to a boundary that keeps more (up to +25%)', () => {
    const nodes = priced(20, 5_000) // 100k; retain 20k → index 16 (tail 20k)
    // Candidate at index 15 retains 25k = exactly +25% → the allowed ceiling.
    const range = selectCompactRange({
      nodes,
      systemHead: false,
      retainTokens: 20_000,
      balancedBefore: balanced,
      balancedAfter: balanced,
      snap: 'natural',
      candidates: [16],
    })
    expect(range).not.toBeNull()
    expect(range!.snapped).toBe('more')
    expect(range!.retainTokens).toBe(25_000)
    expect(range!.end).toBe(15)
  })

  it('snaps FORWARDS to a boundary that keeps less (down to −25%) when nothing keeps more', () => {
    const nodes = priced(20, 4_000) // 80k; retain 20k → index 15 (tail 20k)
    // Candidate at index 16 retains 16k, inside [15k, 20k).
    const range = selectCompactRange({
      nodes,
      systemHead: false,
      retainTokens: 20_000,
      balancedBefore: balanced,
      balancedAfter: balanced,
      snap: 'natural',
      candidates: [17],
    })
    expect(range).not.toBeNull()
    expect(range!.snapped).toBe('less')
    expect(range!.retainTokens).toBe(16_000)
  })

  it('falls back to the Host position when every candidate is outside ±25%', () => {
    const nodes = priced(20, 10_000) // 200k; retain 20k → index 18 (tail 20k)
    // index 6 retains 140k (way above 25k) and index 19 retains 10k (below 15k).
    const range = selectCompactRange({
      nodes,
      systemHead: false,
      retainTokens: 20_000,
      balancedBefore: balanced,
      balancedAfter: balanced,
      snap: 'natural',
      candidates: [7, 20],
    })
    expect(range).not.toBeNull()
    expect(range!.snapped).toBe('none')
    expect(range!.retainTokens).toBe(20_000)
    expect(range!.end).toBe(18)
  })

  it('ignores a candidate whose cut would split a pair', () => {
    const nodes = priced(20, 5_000) // retain 20k → index 16 (seq 17)
    const range = selectCompactRange({
      nodes,
      systemHead: false,
      retainTokens: 20_000,
      balancedBefore: seq => seq !== 16,
      balancedAfter: balanced,
      snap: 'natural',
      candidates: [16], // keeps 25k (+25%) but splits the pair at seq 16
    })
    expect(range!.snapped).toBe('none')
    expect(range!.retainTokens).toBe(20_000)
  })
})

describe('selectCompactRange — system head', () => {
  it('never puts surface node 0 inside the range', () => {
    const nodes = priced(10, 10_000)
    const range = selectCompactRange({
      nodes,
      systemHead: true,
      retainTokens: 20_000,
      balancedBefore: balanced,
      balancedAfter: balanced,
      snap: 'off',
    })
    expect(range).not.toBeNull()
    expect(range!.start).toBe(2) // seq 1 is the system head
    expect(range!.end).toBe(8)
  })

  it('returns null when the system head is the entire compactable prefix', () => {
    expect(selectCompactRange({
      nodes: priced(2, 1_000),
      systemHead: true,
      retainTokens: 20_000,
      balancedBefore: balanced,
      balancedAfter: balanced,
    })).toBeNull()
  })
})