/**
 * History-injection noise keys (plan cci-breakpoint-hot-compression, tasks 28/29).
 *
 * Three ordinary persisted settings: absent inherits the shipped default, a
 * present-but-invalid value throws at the settings boundary naming the key,
 * and the browser mirror carries the same defaults.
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

describe('noise history keys: shipped defaults', () => {
  it('runtime-context folds by default; the board injection stays raw', () => {
    const parsed = parseContextCompressionSettings(baseDoc())
    expect(parsed.sediment?.noiseRuntimeContext).toBe(true)
    expect(parsed.sediment?.noiseKeepRecentRuntimeContext).toBe(1)
    expect(parsed.sediment?.noiseProgressBoard).toBe(false)
  })

  it('the browser mirror carries the same three defaults', () => {
    for (const key of ['noiseRuntimeContext', 'noiseKeepRecentRuntimeContext', 'noiseProgressBoard'] as const) {
      expect(BROWSER_DEFAULTS[key]).toEqual(DEFAULT_SEDIMENT_SETTINGS[key])
    }
  })
})

describe('noise history keys: invalid values name their key', () => {
  const cases: ReadonlyArray<readonly [string, unknown, string]> = [
    ['noiseRuntimeContext', 'yes', 'noiseRuntimeContext'],
    ['noiseProgressBoard', 1, 'noiseProgressBoard'],
    ['noiseKeepRecentRuntimeContext', -1, 'noiseKeepRecentRuntimeContext'],
    ['noiseKeepRecentRuntimeContext', 4, 'noiseKeepRecentRuntimeContext'],
    ['noiseKeepRecentRuntimeContext', 1.5, 'noiseKeepRecentRuntimeContext'],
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

describe('noise history keys: accepted values', () => {
  it('round-trips the bounds (0..3 and both booleans)', () => {
    const parsed = parseContextCompressionSettings(baseDoc({
      sediment: {
        noiseRuntimeContext: false,
        noiseKeepRecentRuntimeContext: 3,
        noiseProgressBoard: true,
      },
    }))
    expect(parsed.sediment?.noiseRuntimeContext).toBe(false)
    expect(parsed.sediment?.noiseKeepRecentRuntimeContext).toBe(3)
    expect(parsed.sediment?.noiseProgressBoard).toBe(true)
    const decoded = decodeSedimentSettings({
      noiseRuntimeContext: false,
      noiseKeepRecentRuntimeContext: 0,
      noiseProgressBoard: true,
    })
    expect(decoded?.noiseRuntimeContext).toBe(false)
    expect(decoded?.noiseKeepRecentRuntimeContext).toBe(0)
    expect(decoded?.noiseProgressBoard).toBe(true)
  })
})