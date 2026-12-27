/**
 * Narrowed-promise proof (plan cci-breakpoint-hot-compression, task_66).
 *
 * The original promise was "`digestEnabled=false` ⇒ the row config is byte-for
 * -byte what it was". Adding the lean tier narrows it to "`digestEnabled=false`
 * AND lean not active". This locks both halves:
 *
 *   1. `leanSurface='off'` + digest off ⇒ the EXACT pre-change Host row JSON;
 *   2. Lean active changes the row (so the narrowed sentence in the README and
 *      the CHANGELOG is the honest one).
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  canonicalCompressionRows,
  compressionRowsBySpecifier,
  type CompressionModulePaths,
} from '../../../src/preset-overlay.ts'
import { leanActive } from '../../../src/runtime/lean/active.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')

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

/** The pre-change row config, byte for byte (the promise is about the config). */
const HOST_CONFIG = '{"thresholdRatio":0.75,"retainRatio":0.16}'

describe('lean off + digest off ⇒ byte-identical to git HEAD', () => {
  it('the overlay receives no lean ratio when the tier is off', () => {
    // `off` beats even the savings profile: it is the explicit user override.
    expect(leanActive({ leanSurface: 'off' }, 'savings')).toBe(false)
    expect(leanActive({ leanSurface: 'auto' }, 'balanced')).toBe(false)
  })

  it('canonical seam: lean off keeps the exact Host config and Host module', () => {
    const leanOff = leanActive({ leanSurface: 'off' }, 'savings')
    const row = basicRow(canonicalCompressionRows(modules, 75, false, 20_000, leanOff ? 0.25 : undefined))
    expect(JSON.stringify(row.config)).toBe(HOST_CONFIG)
    expect(row.name).toBe('/abs/dsh-compaction-basic.js')
  })

  it('specifier seam: same byte-for-byte config', () => {
    const leanOff = leanActive({ leanSurface: 'off' }, 'savings')
    const row = basicRow(compressionRowsBySpecifier(75, false, 32_000, leanOff ? 0.25 : undefined))
    expect(JSON.stringify(row.config)).toBe(HOST_CONFIG)
    expect(row.name).toBe('@deepseek-ai/dsh-compaction-basic')
  })

  it('the promise is narrowed in prose: README + CHANGELOG say "and lean not active"', () => {
    const readme = readFileSync(join(ROOT, 'README.md'), 'utf8')
    const changelog = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8')
    for (const text of [readme, changelog]) {
      expect(text).toMatch(/digestEnabled=false/u)
      expect(text).toMatch(/lean (is )?not active|lean not active|lean 未生效/u)
    }
  })

  it('lean ON changes the row (otherwise the narrow promise would be wrong)', () => {
    // The lean shape needs OUR engine on the row: with the engine off there is
    // no ratio to tune, which is exactly why the promise only narrows where the
    // engine is in place.
    const row = basicRow(canonicalCompressionRows(modules, 75, true, 20_000, 0.25))
    expect(JSON.stringify(row.config)).not.toBe(HOST_CONFIG)
    expect(row.config).toEqual({
      thresholdRatio: 0.25,
      retainRatio: 0.2,
      headroomTokens: 20_000,
      maxTokens: 20_000,
      minSummaryTokens: 15_000,
    })
  })
})
