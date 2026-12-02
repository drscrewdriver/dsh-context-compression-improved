/**
 * PTC exclusion gate regression anchor (plan cci-segment-denoise task_P1/P6).
 *
 * The bug this locks: the gate was keyed on `sediment.enabled` while the
 * executor seam had already moved mode selection into `resolveTurnTailMode`,
 * so a session running ONLY tail-trim never activated the blindness probe and
 * aging decisions cut a PTC session in the blind.
 */
import { describe, expect, it } from 'vitest'
import { resolveTurnTailMode, turnTailExecutorActive } from '../../../src/runtime/turn-tail/decide.ts'
import { readStateBlind } from '../../../src/runtime/sediment-guard.ts'

describe('turnTailExecutorActive', () => {
  it('is true for the sediment card executor', () => {
    expect(turnTailExecutorActive({ sediment: { enabled: true } })).toBe(true)
  })

  it('is true for tail-trim alone — the regression this locks', () => {
    expect(turnTailExecutorActive({ sediment: { enabled: false }, tailTrim: { enabled: true } })).toBe(true)
  })

  it('is false when no switch names an executor', () => {
    expect(turnTailExecutorActive(undefined)).toBe(false)
    expect(turnTailExecutorActive({ sediment: { enabled: false }, tailTrim: { enabled: false } })).toBe(false)
  })

  it('agrees with mode selection by construction', () => {
    for (const settings of [
      { sediment: { enabled: true } },
      { tailTrim: { enabled: true } },
      { sediment: { enabled: false }, tailTrim: { enabled: true } },
      { sediment: { enabled: false }, tailTrim: { enabled: false } },
      undefined,
    ]) {
      expect(turnTailExecutorActive(settings)).toBe(resolveTurnTailMode(settings).mode !== 'off')
    }
  })
})

describe('PTC blindness probe reachability', () => {
  it('is reachable under tail-trim-only settings', () => {
    const executor = turnTailExecutorActive({ sediment: { enabled: false }, tailTrim: { enabled: true } })
    // With an executor running and zero write-tool hits over observed calls,
    // the probe must report the blind state (aging must be disabled).
    expect(readStateBlind(true, 0, 12)).toBe(true)
    expect(executor).toBe(true)
  })

  it('stays inert with no executor at all', () => {
    expect(turnTailExecutorActive({ sediment: { enabled: false } })).toBe(false)
  })
})
