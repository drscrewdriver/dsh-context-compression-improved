import { describe, expect, it } from 'vitest'
import {
  latestContextWindow,
  lastKnownWindow,
  rememberWindow,
  resetWindowCache,
} from '../../src/runtime/window-source.ts'

describe('window-source (R1)', () => {
  it('remembers a route and reads it back', () => {
    resetWindowCache()
    expect(lastKnownWindow('p', 'm')).toBeUndefined()
    rememberWindow('p', 'm', 1_000_000)
    expect(lastKnownWindow('p', 'm')).toBe(1_000_000)
  })

  it('never bleeds between routes', () => {
    resetWindowCache()
    rememberWindow('p', 'm1', 200_000)
    expect(lastKnownWindow('p', 'm2')).toBeUndefined()
    expect(lastKnownWindow('q', 'm1')).toBeUndefined()
  })

  it('ignores non-positive windows', () => {
    resetWindowCache()
    rememberWindow('p', 'm', 0)
    rememberWindow('p', 'm', -1)
    expect(lastKnownWindow('p', 'm')).toBeUndefined()
  })

  describe('latestContextWindow', () => {
    const events = [
      { type: 'request/context', data: { provider: 'p', model: 'm', contextWindow: 100 } },
      { type: 'request/context', data: { provider: 'other', model: 'm', contextWindow: 999 } },
      { type: 'request/context', data: { provider: 'p', model: 'm', contextWindow: 200 } },
      { type: 'turn/end', data: { turn: 1 } },
    ]

    it('finds the newest match in reverse order', () => {
      expect(latestContextWindow(events, 'p', 'm')).toBe(200)
    })

    it('stops at the first match from the tail', () => {
      expect(latestContextWindow([{ type: 'request/context', data: { provider: 'p', model: 'm', contextWindow: 5 } }, ...events], 'p', 'm')).toBe(200)
      expect(latestContextWindow(events.slice(3), 'p', 'm')).toBeUndefined()
    })

    it('returns undefined for another route', () => {
      expect(latestContextWindow(events, 'p', 'x')).toBeUndefined()
    })
  })
})
