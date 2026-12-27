/**
 * Row-config takeover shape, both overlay seams (plan cci-breakpoint-hot-
 * compression, task_33, findings D1/D2).
 *
 * D1: with the digest switch on the `compaction-basic` row carries the ratio,
 *     the headroom, and explicit summary bounds
 *     (`maxTokens` + `minSummaryTokens`, required by DSH 0.4.0-alpha.2
 *     `resolveCompactSpec`); `retainRatio` / `retainTokens` stay
 *     ABSENT because the takeover keeps its own cut interval (a 0.16 ratio
 *     beside a 20k headroom would push a 1M window's retain to ~160k).
 * D2: with the switch off the row is byte-identical to the Host row, whatever
 *     headroom value the seam happens to read.
 */
import { describe, expect, it } from 'vitest'
import {
  canonicalCompressionRows,
  compressionRowsBySpecifier,
  type CompressionModulePaths,
} from '../../src/preset-overlay.ts'

const modules = {
  compactionBasic: '/abs/dsh-compaction-basic.js',
  commandCompact: '/abs/dsh-command-compact.js',
  toolResultPruner: '/abs/dsh-tool-result-pruner.js',
} satisfies CompressionModulePaths

function basicRow(rows: ReturnType<typeof compressionRowsBySpecifier>): Record<string, unknown> {
  const group = rows.find(row => row.id === 'compaction') as { config: Array<Record<string, unknown>> }
  const row = group.config.find(entry => entry.id === 'compaction-basic')
  if (row === undefined) throw new Error('compaction-basic row missing')
  return row
}

describe('canonical rows (absolute module paths)', () => {
  it('D1: digest on writes ratio + headroom + explicit maxTokens/minSummaryTokens', () => {
    const row = basicRow(canonicalCompressionRows(modules, 75, true, 20_000))
    expect(row.config).toEqual({
      thresholdRatio: 0.75,
      headroomTokens: 20_000,
      maxTokens: 20_000,
      minSummaryTokens: 15_000,
    })
    expect(row.config).not.toHaveProperty('retainRatio')
    expect(row.config).not.toHaveProperty('retainTokens')
    expect(row.name).toBe('dsh-context-compression-improved/compaction')
  })

  it('D1: digest on without a slider value still fills the shipped headroom', () => {
    const row = basicRow(canonicalCompressionRows(modules, undefined, true))
    expect(row.config).toEqual({ headroomTokens: 20_000, maxTokens: 20_000, minSummaryTokens: 15_000 })
  })

  it('D2: digest off is byte-identical to the Host row', () => {
    const withSlider = basicRow(canonicalCompressionRows(modules, 75, false))
    expect(withSlider.config).toEqual({ thresholdRatio: 0.75, retainRatio: 0.16 })
    expect(withSlider.name).toBe('/abs/dsh-compaction-basic.js')

    // A headroom read that happens to be available must not leak into the off
    // branch — the off branch's config depends on the slider alone.
    const ignored = basicRow(canonicalCompressionRows(modules, 75, false, 32_000))
    expect(ignored.config).toEqual({ thresholdRatio: 0.75, retainRatio: 0.16 })
    expect(JSON.stringify(ignored)).not.toContain('headroomTokens')
  })

  it('D2: digest off without a slider keeps the row config-less (Host default)', () => {
    const row = basicRow(canonicalCompressionRows(modules, undefined, false))
    expect(row.config).toBeUndefined()
  })
})

describe('specifier rows (bare specifiers)', () => {
  it('D1: digest on writes ratio + headroom + explicit maxTokens/minSummaryTokens', () => {
    const row = basicRow(compressionRowsBySpecifier(75, true, 20_000))
    expect(row.config).toEqual({
      thresholdRatio: 0.75,
      headroomTokens: 20_000,
      maxTokens: 20_000,
      minSummaryTokens: 15_000,
    })
    expect(row.config).not.toHaveProperty('retainRatio')
    expect(row.name).toBe('dsh-context-compression-improved/compaction')
  })

  it('D2: digest off is byte-identical to the Host row', () => {
    const row = basicRow(compressionRowsBySpecifier(75, false, 32_000))
    expect(row.config).toEqual({ thresholdRatio: 0.75, retainRatio: 0.16 })
    expect(row.name).toBe('@deepseek-ai/dsh-compaction-basic')
    expect(basicRow(compressionRowsBySpecifier(undefined, false)).config).toBeUndefined()
  })
})
/**
 * Lean row shape (plan cci-breakpoint-hot-compression phase 6, task_58).
 *
 * Lean ON: the row carries `thresholdRatio: leanCompactRatio` + the shipped
 * headroom + `retainRatio: 0.2`. It must NOT carry `retainTokens` — the probe
 * (task_55b) proved `resolveCompactSpec` throws when `retainTokens >=
 * thresholdTokens`, which a fixed 20k tail would do on every window below 80k.
 * Lean OFF: byte-identical to the pre-change takeover/Host row.
 */
describe('lean row shape — both seams', () => {
  it('D-lean-ON canonical: ratio + headroom + retainRatio 0.2, never retainTokens', () => {
    const row = basicRow(canonicalCompressionRows(modules, 75, true, 20_000, 0.25))
    expect(row.config).toEqual({
      thresholdRatio: 0.25,
      headroomTokens: 20_000,
      maxTokens: 20_000,
      minSummaryTokens: 15_000,
      retainRatio: 0.2,
    })
    expect(row.config).not.toHaveProperty('retainTokens')
  })

  it('D-lean-ON specifier: same shape, and the lean ratio replaces the slider value', () => {
    const row = basicRow(compressionRowsBySpecifier(75, true, 20_000, 0.3))
    expect(row.config).toEqual({
      thresholdRatio: 0.3,
      headroomTokens: 20_000,
      maxTokens: 20_000,
      minSummaryTokens: 15_000,
      retainRatio: 0.2,
    })
    expect(row.config).not.toHaveProperty('retainTokens')
  })

  it('D-lean-ON wins over the Auto Compact slider instead of splitting the two', () => {
    const row = basicRow(compressionRowsBySpecifier(80, true, 20_000, 0.25))
    expect((row.config as { thresholdRatio?: number }).thresholdRatio).toBe(0.25)
  })

  it('D-lean-OFF: byte-identical to the takeover row (no retainRatio)', () => {
    const leanOff = basicRow(canonicalCompressionRows(modules, 75, true, 20_000, undefined))
    const before = basicRow(canonicalCompressionRows(modules, 75, true, 20_000))
    expect(JSON.stringify(leanOff)).toBe(JSON.stringify(before))
    expect(leanOff.config).toEqual({
      thresholdRatio: 0.75,
      headroomTokens: 20_000,
      maxTokens: 20_000,
      minSummaryTokens: 15_000,
    })
  })

  it('D-lean-OFF with digest off: byte-identical to the Host row', () => {
    const row = basicRow(compressionRowsBySpecifier(75, false, 20_000, undefined))
    expect(row.config).toEqual({ thresholdRatio: 0.75, retainRatio: 0.16 })
  })
})

/** DSH 0.4.0-alpha.2+ compaction-basic validation, copied from output-cap.ts: fittedOutputCap + resolveCompactSpec. */
function expectRc1Admissible(row: Record<string, unknown>): void {
  const config = row.config as {
    thresholdRatio?: number
    headroomTokens: number
    maxTokens: number
    minSummaryTokens: number
  }
  expect(Number.isInteger(config.maxTokens) && config.maxTokens > 0).toBe(true)
  expect(Number.isInteger(config.minSummaryTokens) && config.minSummaryTokens > 0).toBe(true)
  expect(config.minSummaryTokens).toBeLessThanOrEqual(config.maxTokens)
  const ratio = config.thresholdRatio ?? 0.9
  for (const W of [32_768, 65_536, 105_000, 110_000, 131_072, 1_048_576]) {
    const pressureBudget = W - config.headroomTokens
    expect(pressureBudget).toBeGreaterThan(0)
    const threshold = Math.floor(Math.min(W * ratio, pressureBudget))
    const room = W - threshold
    const fitted = Math.min(config.maxTokens, Math.floor(room - Math.min(32_768, room / 4)))
    expect(fitted, `W=${W}`).toBeGreaterThanOrEqual(config.minSummaryTokens)
  }
}

describe('DSH 0.4.0-rc.1 compaction budget admissibility', () => {
  it('default and slider-less takeover rows survive 32k through 1M windows', () => {
    expectRc1Admissible(basicRow(canonicalCompressionRows(modules, 80, true)))
    expectRc1Admissible(basicRow(compressionRowsBySpecifier(80, true, 20_000)))
    expectRc1Admissible(basicRow(compressionRowsBySpecifier(undefined, true)))
  })

  it('custom headroom and lean rows keep explicit bounds derived from maxTokens', () => {
    expectRc1Admissible(basicRow(canonicalCompressionRows(modules, 70, true, 32_000)))
    expectRc1Admissible(basicRow(canonicalCompressionRows(modules, 80, true, 4_096)))
    expectRc1Admissible(basicRow(compressionRowsBySpecifier(75, true, 20_000, 0.25)))
    expectRc1Admissible(basicRow(compressionRowsBySpecifier(80, true, 20_000, 0.4)))
  })

  it('zero/tiny user headroom still emits positive integer bounds', () => {
    for (const headroom of [0, 1, 3]) {
      const config = basicRow(canonicalCompressionRows(modules, 80, true, headroom)).config as Record<string, number>
      expect(config.headroomTokens).toBe(headroom)
      expect(config.maxTokens).toBe(1_024)
      expect(config.minSummaryTokens).toBe(768)
      expectRc1Admissible(basicRow(canonicalCompressionRows(modules, 80, true, headroom)))
    }
  })
})
