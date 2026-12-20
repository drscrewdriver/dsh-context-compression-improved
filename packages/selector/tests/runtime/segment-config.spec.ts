/**
 * Breakpoint segment keys (plan cci-breakpoint-hot-compression, task_21).
 *
 * The nine keys are ordinary persisted settings: absent inherits the shipped
 * defaults, present-but-invalid throws AT THE SETTINGS BOUNDARY and the error
 * NAMES the offending key. A generic "bad sediment section" would leave the
 * user unable to find which of nine knobs is wrong, so every bound is asserted
 * by the key name it must mention.
 */
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_CONTEXT_COMPRESSION_SETTINGS,
  DEFAULT_SEDIMENT_SETTINGS,
  parseContextCompressionSettings,
} from '../../src/runtime/config.ts'
import {
  DEFAULT_SEDIMENT_SETTINGS as BROWSER_DEFAULTS,
  decodeSedimentSettings,
} from '../../src/profiles.ts'

function baseDoc(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    profile: 'balanced',
    custom: structuredClone(DEFAULT_CONTEXT_COMPRESSION_SETTINGS.custom),
    ...extra,
  }
}

describe('segment keys: shipped defaults', () => {
  it('absent inherits the plan defaults', () => {
    const parsed = parseContextCompressionSettings(baseDoc())
    expect(parsed.sediment?.segmentPrecompute).toBe(true)
    expect(parsed.sediment?.segmentApplyAt).toBe('turn-end')
    expect(parsed.sediment?.segmentTtlMs).toBe(1_800_000)
    expect(parsed.sediment?.segmentCacheMax).toBe(8)
    expect(parsed.sediment?.segmentDiskCache).toBe(false)
    expect(parsed.sediment?.segmentMinTokens).toBe(8_000)
    expect(parsed.sediment?.segmentCacheGate).toBe('strict')
    expect(parsed.sediment?.segmentMaxPerTurn).toBe(2)
    expect(parsed.sediment?.segmentAnchorKinds).toEqual(['failure', 'user', 'write', 'stub'])
    expect(DEFAULT_SEDIMENT_SETTINGS.segmentAnchorKinds).toEqual(['failure', 'user', 'write', 'stub'])
  })

  it('the browser mirror carries the same nine defaults', () => {
    for (const key of [
      'segmentPrecompute', 'segmentApplyAt', 'segmentTtlMs', 'segmentCacheMax', 'segmentDiskCache',
      'segmentMinTokens', 'segmentCacheGate', 'segmentMaxPerTurn', 'segmentAnchorKinds',
    ] as const) {
      expect(BROWSER_DEFAULTS[key]).toEqual(DEFAULT_SEDIMENT_SETTINGS[key])
    }
  })
})

describe('segment keys: invalid values name their key', () => {
  const cases: ReadonlyArray<readonly [string, unknown, string]> = [
    ['segmentTtlMs', 59_999, 'segmentTtlMs'],
    ['segmentTtlMs', 21_600_001, 'segmentTtlMs'],
    ['segmentCacheMax', 0, 'segmentCacheMax'],
    ['segmentCacheMax', 65, 'segmentCacheMax'],
    ['segmentMinTokens', 999, 'segmentMinTokens'],
    ['segmentMinTokens', 100_001, 'segmentMinTokens'],
    ['segmentMaxPerTurn', -1, 'segmentMaxPerTurn'],
    ['segmentMaxPerTurn', 9, 'segmentMaxPerTurn'],
    ['segmentPrecompute', 'yes', 'segmentPrecompute'],
    ['segmentDiskCache', 1, 'segmentDiskCache'],
    ['segmentApplyAt', 'turn-start', 'segmentApplyAt'],
    ['segmentCacheGate', 'loose', 'segmentCacheGate'],
    ['segmentAnchorKinds', ['failure', 'board'], 'segmentAnchorKinds'],
    ['segmentAnchorKinds', ['failure', 'failure'], 'segmentAnchorKinds'],
    ['segmentAnchorKinds', 'failure', 'segmentAnchorKinds'],
  ]

  for (const [key, value, named] of cases) {
    it(`${key}=${JSON.stringify(value)} is rejected naming ${named}`, () => {
      expect(() => parseContextCompressionSettings(baseDoc({ sediment: { [key]: value } })))
        .toThrow(new RegExp(named))
    })
  }

  it('the browser decode rejects the same documents', () => {
    for (const [key, value] of cases) {
      expect(decodeSedimentSettings({ [key]: value })).toBeUndefined()
    }
  })
})

describe('segment keys: accepted boundary values', () => {
  it('the inclusive bounds parse and copy the anchor array', () => {
    const kinds = ['failure', 'stub'] as const
    const parsed = parseContextCompressionSettings(baseDoc({
      sediment: {
        segmentTtlMs: 60_000,
        segmentCacheMax: 64,
        segmentMinTokens: 1_000,
        segmentMaxPerTurn: 0,
        segmentPrecompute: false,
        segmentApplyAt: 'off',
        segmentCacheGate: 'off',
        segmentDiskCache: true,
        segmentAnchorKinds: kinds,
      },
    }))
    expect(parsed.sediment?.segmentApplyAt).toBe('off')
    expect(parsed.sediment?.segmentMaxPerTurn).toBe(0)
    expect(parsed.sediment?.segmentAnchorKinds).toEqual(['failure', 'stub'])
    // Copied, never aliased: the settings document must not own a live array.
    expect(parsed.sediment?.segmentAnchorKinds).not.toBe(kinds)
  })

  it('the zero-drift switch parses (`precompute=false` / `applyAt=off`)', () => {
    const parsed = parseContextCompressionSettings(baseDoc({
      sediment: { segmentPrecompute: false, segmentApplyAt: 'off' },
    }))
    expect(parsed.sediment?.segmentPrecompute).toBe(false)
    expect(parsed.sediment?.segmentApplyAt).toBe('off')
    const decoded = decodeSedimentSettings({ segmentPrecompute: false, segmentApplyAt: 'off' })
    expect(decoded?.segmentPrecompute).toBe(false)
    expect(decoded?.segmentApplyAt).toBe('off')
  })
})