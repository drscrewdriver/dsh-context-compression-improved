/**
 * Append-boundary deferral (0.2.x re-entrancy fix).
 *
 * Reproduces the real failure first: a writer invoked from a `session/event`
 * observer is rejected while the host is publishing that very append. Then it
 * locks the contract that makes the turn-tail card land: the write happens on
 * the next microtask, exactly once per key, and its error is swallowed by the
 * caller's sink (never thrown back into the host's publish loop).
 */
import { afterEach, describe, expect, it } from 'vitest'
import {
  deferOutsideAppend,
  hasDeferredAppend,
  microtaskDeferrer,
  resetAppendDeferrals,
} from '../../src/runtime/append-defer.ts'

afterEach(() => { resetAppendDeferrals() })

/** Stand-in for `Session.append`: publishes synchronously and notifies observers. */
function appendLike(appending: { value: boolean }, publish: () => void, observer: () => void): void {
  if (appending.value) throw new Error('session append cannot reenter while another append is being published')
  appending.value = true
  try {
    publish()
    observer()
  } finally {
    appending.value = false
  }
}

const flush = async (): Promise<void> => { await Promise.resolve() }

describe('deferOutsideAppend', () => {
  it('a synchronous write from an observer is rejected (the bug)', () => {
    const appending = { value: false }
    const key = {}
    let error: unknown
    appendLike(appending, () => undefined, () => {
      try {
        appendLike(appending, () => undefined, () => undefined)
      } catch (caught: unknown) {
        error = caught
      }
    })
    expect(String(error)).toContain('cannot reenter')
    expect(hasDeferredAppend(key)).toBe(false)
  })

  it('deferring the same write lands once the boundary closes', async () => {
    const appending = { value: false }
    const key = {}
    const landed: string[] = []
    appendLike(appending, () => undefined, () => {
      deferOutsideAppend(key, () => {
        appendLike(appending, () => landed.push('manifest'), () => undefined)
      })
    })
    expect(landed).toEqual([])
    await flush()
    expect(landed).toEqual(['manifest'])
    expect(hasDeferredAppend(key)).toBe(false)
  })

  it('stacks at most one task per key', async () => {
    const key = {}
    const ran: number[] = []
    expect(deferOutsideAppend(key, () => ran.push(1))).toBe(true)
    expect(deferOutsideAppend(key, () => ran.push(2))).toBe(false)
    await flush()
    expect(ran).toEqual([1])
  })

  it('routes a throwing task to the error sink instead of the host', async () => {
    const key = {}
    const errors: string[] = []
    deferOutsideAppend(key, () => { throw new Error('boom') }, (error) => {
      errors.push(error instanceof Error ? error.message : String(error))
    })
    await flush()
    expect(errors).toEqual(['boom'])
  })

  it('a caller-supplied deferrer is honoured (ordering is injectable)', () => {
    const key = {}
    const order: string[] = []
    let deferred: (() => void) | undefined
    deferOutsideAppend(key, () => order.push('deferred'), undefined, run => {
      order.push('scheduled')
      deferred = run
    })
    order.push('sync')
    deferred?.()
    expect(order).toEqual(['scheduled', 'sync', 'deferred'])
  })

  it('the default deferrer is a microtask', () => {
    expect(typeof microtaskDeferrer).toBe('function')
  })
})
