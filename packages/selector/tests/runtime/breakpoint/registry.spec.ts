import { describe, expect, it } from 'vitest'
import { createSegmentRegistry } from '../../../src/runtime/breakpoint/registry.ts'

describe('createSegmentRegistry', () => {
  it('registers and reads back per session', () => {
    const registry = createSegmentRegistry()
    registry.register('a', [10, 11])
    registry.register('b', [20])
    expect(registry.has('a', 10)).toBe(true)
    expect(registry.has('a', 12)).toBe(false)
    expect(registry.has('b', 10)).toBe(false)
    expect(registry.size('a')).toBe(2)
    expect(registry.lastSeqOf('a')).toBe(11)
    expect(registry.lastSeqOf('missing')).toBeUndefined()
  })

  it('keeps one session out of another on clear', () => {
    const registry = createSegmentRegistry()
    registry.register('a', [1])
    registry.register('b', [2])
    registry.clear('a')
    expect(registry.size('a')).toBe(0)
    expect(registry.has('b', 2)).toBe(true)
    registry.clear()
    expect(registry.size('b')).toBe(0)
  })
})