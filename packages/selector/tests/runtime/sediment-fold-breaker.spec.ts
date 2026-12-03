/** Fold circuit breaker (task_10): three failures open 10min, half-open probe. */
import { describe, expect, it } from 'vitest'
import { FOLD_BREAKER_OPEN_MS, SedimentFoldBreaker } from '../../src/runtime/sediment-fold-breaker.ts'

describe('SedimentFoldBreaker', () => {
  it('stays closed below the failure limit', () => {
    const breaker = new SedimentFoldBreaker()
    breaker.note('s', false)
    breaker.note('s', false)
    expect(breaker.isOpen('s')).toBe(false)
  })

  it('opens after three consecutive failures', () => {
    const breaker = new SedimentFoldBreaker()
    for (let i = 0; i < 3; i += 1) breaker.note('s', false)
    expect(breaker.isOpen('s')).toBe(true)
  })

  it('admits one half-open probe after the open window and re-opens on failure', () => {
    const breaker = new SedimentFoldBreaker()
    const start = 1_000
    for (let i = 0; i < 3; i += 1) breaker.note('s', false, start)
    expect(breaker.isOpen('s', start + 1)).toBe(true)
    // Window elapsed: exactly one probe is admitted.
    expect(breaker.isOpen('s', start + FOLD_BREAKER_OPEN_MS + 1)).toBe(false)
    breaker.note('s', false, start + FOLD_BREAKER_OPEN_MS + 2)
    expect(breaker.isOpen('s', start + FOLD_BREAKER_OPEN_MS + 3)).toBe(true)
  })

  it('a success resets the streak and closes the circuit', () => {
    const breaker = new SedimentFoldBreaker()
    for (let i = 0; i < 3; i += 1) breaker.note('s', false)
    expect(breaker.isOpen('s')).toBe(true)
    breaker.note('s', true)
    expect(breaker.isOpen('s')).toBe(false)
    expect(breaker.failures('s')).toBe(0)
  })
})
