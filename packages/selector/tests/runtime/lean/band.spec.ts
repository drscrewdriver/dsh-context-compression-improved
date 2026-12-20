/**
 * Lean band (plan cci-breakpoint-hot-compression, task_55 / spec §五 F2).
 *
 * The five window tiers of the F2 table, then the three delegation gates —
 * an unknown window, a watermark at or above the pressure budget, and a span
 * too thin to be worth compacting (the 64k row, where the tail gives way to
 * 8,192 but the span still falls under the slack).
 */
import { describe, expect, it } from 'vitest'
import { LEAN_MIN_RETAIN, resolveLeanBand } from '../../../src/runtime/lean/band.ts'

const O = 8_192
const B = 20_000

describe('resolveLeanBand — F2 table (ratio 0.25, O 8192, B 20000)', () => {
  it('1M window: trigger 250k, retain 20k', () => {
    const band = resolveLeanBand({ window: 1_000_000, reservedOutput: O, headroom: B })
    expect(band.mode).toBe('lean')
    expect(band.trigger).toBe(250_000)
    expect(band.retain).toBe(20_000)
    expect(band.pressure).toBe(971_808)
  })

  it('512k window: trigger 128k, retain 20k', () => {
    const band = resolveLeanBand({ window: 512_000, reservedOutput: O, headroom: B })
    expect(band.mode).toBe('lean')
    expect(band.trigger).toBe(128_000)
    expect(band.retain).toBe(20_000)
  })

  it('200k window: trigger 50k covers the Host 0.8 line (160k)', () => {
    const band = resolveLeanBand({ window: 200_000, reservedOutput: O, headroom: B })
    expect(band.mode).toBe('lean')
    expect(band.trigger).toBe(50_000)
    expect(band.retain).toBe(20_000)
    expect(band.trigger!).toBeLessThan(Math.floor(200_000 * 0.8))
  })

  it('128k window: trigger 32k, retain still 20k', () => {
    const band = resolveLeanBand({ window: 128_000, reservedOutput: O, headroom: B })
    expect(band.mode).toBe('lean')
    expect(band.trigger).toBe(32_000)
    expect(band.retain).toBe(20_000)
  })

  it('64k window: the tail gives way to 8,192 (never a deadlock, no negative span)', () => {
    const band = resolveLeanBand({ window: 64_000, reservedOutput: O, headroom: B })
    expect(band.trigger).toBe(16_000)
    expect(band.retain).toBe(LEAN_MIN_RETAIN)
    // 16,000 − 8,192 = 7,808 compactable tokens < 8,192 slack: delegate, never crash.
    expect(band.mode).toBe('delegate')
    expect(band.reason).toBe('span-below-slack')
  })
})

describe('resolveLeanBand — the three delegation gates', () => {
  it('delegates when the window is unknown', () => {
    const band = resolveLeanBand({ reservedOutput: O, headroom: B })
    expect(band.mode).toBe('delegate')
    expect(band.reason).toBe('window-unknown')
    expect(band.trigger).toBeUndefined()
  })

  it('delegates when the watermark is at or above the pressure budget', () => {
    // W=30k: pressure 1,808; 0.25×W = 7,500 is already past it.
    const band = resolveLeanBand({ window: 30_000, reservedOutput: O, headroom: B })
    expect(band.mode).toBe('delegate')
    expect(band.reason).toBe('watermark-above-pressure')
    expect(band.trigger).toBe(7_500)
  })

  it('delegates when the span falls below the slack at a wider ratio', () => {
    // W=64k at ratio 0.40: trigger 25,600, retain 17,408, slack boundary hit exactly.
    const band = resolveLeanBand({ window: 64_000, reservedOutput: O, headroom: B, ratio: 0.4 })
    expect(band.mode).toBe('delegate')
    expect(band.reason).toBe('span-below-slack')
    expect(band.trigger).toBe(25_600)
    expect(band.retain).toBe(17_408)
  })
})

describe('resolveLeanBand — clamping', () => {
  it('clamps the ratio into 0.15..0.40 instead of trusting a bad value', () => {
    const low = resolveLeanBand({ window: 1_000_000, ratio: 0.01, reservedOutput: O, headroom: B })
    expect(low.trigger).toBe(150_000)
    const high = resolveLeanBand({ window: 1_000_000, ratio: 0.9, reservedOutput: O, headroom: B })
    expect(high.trigger).toBe(400_000)
  })

  it('treats a non-integer window or reservation as unknown/zero', () => {
    expect(resolveLeanBand({ window: Number.NaN }).reason).toBe('window-unknown')
    const band = resolveLeanBand({ window: 1_000_000, reservedOutput: Number.NaN, headroom: 0 })
    expect(band.pressure).toBe(1_000_000)
    expect(band.mode).toBe('lean')
  })
})