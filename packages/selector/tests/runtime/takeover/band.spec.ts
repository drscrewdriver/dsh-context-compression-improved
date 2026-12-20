/**
 * Takeover band (plan cci-breakpoint-hot-compression, task_37 / spec E2).
 *
 * Five window tiers from the spec table, plus the degradation paths: an unknown
 * window never guesses, a budget eaten by the output reservation delegates to
 * the Host, and an unconfirmed 500k band clamps back to 400k instead of
 * pretending it was confirmed.
 */
import { describe, expect, it } from 'vitest'
import { resolveTakeoverBand, TAKEOVER_MIN_WINDOW } from '../../../src/runtime/takeover/band.ts'

const O = 8_192
const B = 20_000

describe('resolveTakeoverBand — spec E2 table', () => {
  it('1M window: absolute band 350k / 400k', () => {
    const band = resolveTakeoverBand({ window: 1_000_000, reservedOutput: O, headroom: B })
    expect(band.mode).toBe('absolute')
    expect(band.trigger).toBe(350_000)
    expect(band.urgent).toBe(400_000)
    expect(band.retain).toBe(20_000)
    expect(band.pressure).toBe(971_808)
  })

  it('512k window: same absolute band, pressure still above it', () => {
    const band = resolveTakeoverBand({ window: 512_000, reservedOutput: O, headroom: B })
    expect(band.mode).toBe('absolute')
    expect(band.trigger).toBe(350_000)
    expect(band.urgent).toBe(400_000)
    expect(band.pressure).toBe(483_808)
  })

  it('400k window: urgent is clamped to the pressure budget, not 400k', () => {
    const band = resolveTakeoverBand({ window: 400_000, reservedOutput: O, headroom: B })
    expect(band.mode).toBe('absolute')
    expect(band.trigger).toBe(350_000)
    expect(band.urgent).toBe(371_808)
    expect(band.pressure).toBe(371_808)
  })

  it('200k window: ratio mode, the Host keeps its 0.8 line', () => {
    const band = resolveTakeoverBand({ window: 200_000, reservedOutput: O, headroom: B })
    expect(band.mode).toBe('ratio')
    expect(band.reason).toBe('window-below-400k')
    expect(band.trigger).toBeUndefined()
    expect(band.urgent).toBeUndefined()
  })

  it('just under the 400k line stays ratio (the boundary is exclusive)', () => {
    const band = resolveTakeoverBand({ window: TAKEOVER_MIN_WINDOW - 1, reservedOutput: O, headroom: B })
    expect(band.mode).toBe('ratio')
  })
})

describe('resolveTakeoverBand — delegation paths', () => {
  it('unknown window delegates instead of guessing', () => {
    expect(resolveTakeoverBand({}).mode).toBe('delegate')
    expect(resolveTakeoverBand({}).reason).toBe('window-unknown')
    expect(resolveTakeoverBand({ window: 0 }).mode).toBe('delegate')
    expect(resolveTakeoverBand({ window: Number.NaN }).mode).toBe('delegate')
  })

  it('a large output reservation eats the budget and delegates', () => {
    // 400k window, 120k reserved output, 20k headroom → pressure 260k < 370k.
    const band = resolveTakeoverBand({ window: 400_000, reservedOutput: 120_000, headroom: B })
    expect(band.mode).toBe('delegate')
    expect(band.reason).toBe('pressure-budget-insufficient')
    expect(band.pressure).toBe(260_000)
  })

  it('a zero reservation is treated as unknown, not as "the model emits nothing"', () => {
    const withZero = resolveTakeoverBand({ window: 1_000_000, reservedOutput: 0, headroom: B })
    expect(withZero.pressure).toBe(980_000)
    expect(withZero.mode).toBe('absolute')
  })

  it('a trigger that collapses into the forced band degrades to ratio', () => {
    // trigger is clamped to its 400k ceiling, the forced band already starts at
    // 400k: there is no room for a pressure band, so the Host keeps the line.
    const band = resolveTakeoverBand({
      window: 1_000_000,
      reservedOutput: O,
      headroom: B,
      triggerTokens: 500_000,
    })
    expect(band.mode).toBe('ratio')
    expect(band.reason).toBe('band-does-not-fit')
  })
})

describe('resolveTakeoverBand — 500k confirmation', () => {
  it('an unconfirmed 500k urgent clamps to 400k', () => {
    const band = resolveTakeoverBand({
      window: 1_000_000,
      reservedOutput: O,
      headroom: B,
      urgentTokens: 500_000,
      upgradeConfirmed: false,
    })
    expect(band.urgent).toBe(400_000)
  })

  it('a confirmed 500k urgent is honoured on a big window', () => {
    const band = resolveTakeoverBand({
      window: 1_000_000,
      reservedOutput: O,
      headroom: B,
      urgentTokens: 500_000,
      upgradeConfirmed: true,
    })
    expect(band.mode).toBe('absolute')
    expect(band.urgent).toBe(500_000)
  })
})
