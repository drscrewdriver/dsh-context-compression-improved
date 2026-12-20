/**
 * Lean tool-surface trimming (plan cci-breakpoint-hot-compression, task_59 /
 * spec F4).
 *
 * The fake below mirrors the Host's own contract, because that contract is the
 * whole point: `get(name)` sees the global layer only, `restrict` throws for a
 * name it cannot mask (unknown, or registered in the agent's own scope), and
 * every accepted restriction returns its own disposer.
 *
 * Behaviours covered: a real inherited tool is trimmed, an unknown name is
 * skipped instead of throwing, an untrimmable name is reported rather than
 * claimed, a repeated install never stacks a second restriction, and release
 * restores the surface.
 */
import { describe, expect, it, vi } from 'vitest'
import {
  installLeanSurface,
  leanSurfaceFor,
  releaseLeanSurface,
  type LeanToolFace,
} from '../../../src/runtime/lean/surface.ts'

interface FakeFace extends LeanToolFace {
  readonly restricts: string[][]
  /** Names the fake refuses to mask (agent-plane / reserved), mimicking the Host. */
  untrimmable: Set<string>
  /** Names currently visible in the inherited layer. */
  readonly inherited: Set<string>
  readonly globalNames: Set<string>
}

/** A tools face with a global layer whose restriction behaves like the Host. */
function fakeTools(globalNames: readonly string[], untrimmable: readonly string[] = []): FakeFace {
  const inherited = new Set(globalNames)
  const global = new Set(globalNames)
  const refuses = new Set(untrimmable)
  const restricts: string[][] = []
  return {
    inherited,
    globalNames: global,
    untrimmable: refuses,
    restricts,
    get(name: string) {
      return global.has(name) ? { name } : undefined
    },
    restrict(filter) {
      const [name] = filter.deny
      if (name === undefined) throw new Error('empty filter')
      // The Host refuses anything outside the restrictable (inherited) layer.
      if (!global.has(name) || refuses.has(name)) throw new Error(`unknown global tool "${name}"`)
      restricts.push([...filter.deny])
      inherited.delete(name)
      let lifted = false
      return () => {
        if (lifted) return
        lifted = true
        inherited.add(name)
      }
    },
  }
}

describe('installLeanSurface', () => {
  it('trims inherited tools one by one and reports exactly what it trimmed', () => {
    const tools = fakeTools(['a', 'b', 'c'])
    const session = {}
    const handle = installLeanSurface({ session, tools, deny: ['a', 'b'] })
    expect(handle.trimmed).toEqual(['a', 'b'])
    expect(handle.skipped).toEqual([])
    expect(handle.blocked).toEqual([])
    expect(tools.restricts).toEqual([['a'], ['b']])
    expect([...tools.inherited]).toEqual(['c'])
    releaseLeanSurface(session)
  })

  it('skips an unknown name with a warn instead of letting restrict reject it', () => {
    const tools = fakeTools(['a'])
    const warn = vi.fn()
    const handle = installLeanSurface({ session: {}, tools, deny: ['a', 'nope'], warn })
    expect(handle.trimmed).toEqual(['a'])
    expect(handle.skipped).toEqual(['nope'])
    expect(tools.restricts).toEqual([['a']])
    expect(warn.mock.calls.some(call => String(call[0]).includes('nope'))).toBe(true)
  })

  it('reports an untrimmable name as blocked, never as trimmed', () => {
    const tools = fakeTools(['a', 'b'], ['b'])
    const warn = vi.fn()
    const handle = installLeanSurface({ session: {}, tools, deny: ['a', 'b'], warn })
    expect(handle.trimmed).toEqual(['a'])
    expect(handle.blocked).toEqual(['b'])
    expect(tools.restricts).toEqual([['a']])
    expect(warn.mock.calls.some(call => String(call[0]).includes('cannot be trimmed'))).toBe(true)
  })

  it('is idempotent for the same list and replaces the masking for a new one', () => {
    const tools = fakeTools(['a', 'b'])
    const session = {}
    const first = installLeanSurface({ session, tools, deny: ['a'] })
    const second = installLeanSurface({ session, tools, deny: ['a'] })
    expect(second).toBe(first)
    expect(tools.restricts).toHaveLength(1)

    const third = installLeanSurface({ session, tools, deny: ['a', 'b'] })
    expect(third).not.toBe(first)
    expect(first.disposed).toBe(true)
    expect(third.trimmed).toEqual(['a', 'b'])
    expect(tools.restricts).toHaveLength(3) // a again (re-installed) + b
    releaseLeanSurface(session)
  })

  it('restores the surface on release and forgets the session handle', () => {
    const tools = fakeTools(['a', 'b'])
    const session = {}
    const handle = installLeanSurface({ session, tools, deny: ['a', 'b'] })
    expect([...tools.inherited]).toEqual([])
    expect(releaseLeanSurface(session)).toBe(true)
    expect(handle.disposed).toBe(true)
    expect([...tools.inherited].sort()).toEqual(['a', 'b'])
    expect(leanSurfaceFor(session)).toBeUndefined()
    expect(releaseLeanSurface(session)).toBe(false)
  })

  it('keeps the good names when one restriction throws unexpectedly', () => {
    const tools = fakeTools(['a'])
    tools.restrict = (filter) => {
      if (filter.deny[0] === 'a') throw new Error('reserved transport name')
      return () => {}
    }
    const warn = vi.fn()
    const handle = installLeanSurface({ session: {}, tools, deny: ['a'], warn })
    expect(handle.trimmed).toEqual([])
    expect(handle.blocked).toEqual(['a'])
    expect(warn.mock.calls.some(call => String(call[0]).includes('reserved transport name'))).toBe(true)
  })
})