/**
 * Global-compaction takeover keys (plan cci-breakpoint-hot-compression,
 * tasks 32 + 34, spec B7).
 *
 * Eleven persisted settings under the `sediment` section: absent inherits the
 * shipped default, a present-but-invalid value throws at the settings boundary
 * naming the key, and the browser mirror decodes the same document to the same
 * values (an invalid one invalidates the whole section instead of throwing).
 */
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_CONTEXT_COMPRESSION_SETTINGS,
  DEFAULT_SEDIMENT_SETTINGS,
  TAKEOVER_DEFAULTS,
  parseContextCompressionSettings,
} from '../../src/runtime/config.ts'
import {
  DEFAULT_SEDIMENT_SETTINGS as BROWSER_DEFAULTS,
  decodeSedimentSettings,
} from '../../src/profiles.ts'
import {
  DEFAULT_TAKEOVER_CONFIG,
  noteSessionTakeoverConfig,
  releaseSessionTakeoverConfig,
  resetDigestRuntime,
  setGlobalTakeoverConfig,
  takeoverConfigFor,
  takeoverConfigFromSettings,
} from '../../src/runtime/digest/runtime.ts'

function baseDoc(sediment: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    profile: 'balanced',
    custom: structuredClone(DEFAULT_CONTEXT_COMPRESSION_SETTINGS.custom),
    sediment,
  }
}

function parseSediment(sediment: Record<string, unknown>) {
  return parseContextCompressionSettings(baseDoc(sediment)).sediment
}

describe('takeover keys: shipped defaults', () => {
  it('the engine delegates to the Host until compactTakeover is turned on', () => {
    const parsed = parseSediment({})
    expect(parsed?.compactTakeover).toBe(false)
    expect(parsed?.compactTriggerTokens).toBe(350_000)
    expect(parsed?.compactUrgentTokens).toBe(400_000)
    expect(parsed?.compactUpgradeConfirmed).toBe(false)
    expect(parsed?.compactRetainTokens).toBe(20_000)
    expect(parsed?.compactHeadroomTokens).toBe(20_000)
    expect(parsed?.compactThresholdPercent).toBeNull()
    expect(parsed?.compactBoundarySnap).toBe('natural')
    expect(parsed?.compactEarlyRequiresCoverage).toBe(true)
    expect(parsed?.takeoverThrottleMs).toBe(15_000)
    expect(parsed?.takeoverMaxPerTurn).toBe(2)
  })

  it('runtime defaults, the exported defaults, and the browser mirror agree', () => {
    for (const [key, value] of Object.entries(TAKEOVER_DEFAULTS)) {
      expect((DEFAULT_SEDIMENT_SETTINGS as unknown as Record<string, unknown>)[key]).toEqual(value)
      expect((BROWSER_DEFAULTS as unknown as Record<string, unknown>)[key]).toEqual(value)
    }
    expect(decodeSedimentSettings({})).toEqual(BROWSER_DEFAULTS)
  })
})

describe('takeover keys: bounds name the key', () => {
  const rejected: Array<[string, Record<string, unknown>, string]> = [
    ['headroom above the ceiling', { compactHeadroomTokens: 200_001 }, 'compactHeadroomTokens'],
    ['retain below the floor', { compactRetainTokens: 1_999 }, 'compactRetainTokens'],
    ['trigger below the floor', { compactTriggerTokens: 299_999 }, 'compactTriggerTokens'],
    ['urgent above the unconfirmed ceiling', { compactUrgentTokens: 500_001 }, 'compactUrgentTokens'],
    ['throttle below the floor', { takeoverThrottleMs: 4_999 }, 'takeoverThrottleMs'],
    ['per-turn above the ceiling', { takeoverMaxPerTurn: 5 }, 'takeoverMaxPerTurn'],
    ['ratio percent below the floor', { compactThresholdPercent: 19 }, 'compactThresholdPercent'],
    ['ratio percent above the ceiling', { compactThresholdPercent: 91 }, 'compactThresholdPercent'],
    ['snap outside the enum', { compactBoundarySnap: 'loose' }, 'compactBoundarySnap'],
    ['non-boolean switch', { compactTakeover: 'yes' }, 'compactTakeover'],
    ['fractional retain', { compactRetainTokens: 20_000.5 }, 'compactRetainTokens'],
  ]
  for (const [label, sediment, key] of rejected) {
    it(`rejects ${label} and names ${key}`, () => {
      expect(() => parseSediment(sediment)).toThrow(new RegExp(`sediment\\.${key}\\b`))
      // The browser mirror never throws: the whole section is dropped instead.
      expect(decodeSedimentSettings(sediment)).toBeUndefined()
    })
  }

  it('accepts 0 as the headroom lower bound (no reservation is a real choice)', () => {
    expect(parseSediment({ compactHeadroomTokens: 0 })?.compactHeadroomTokens).toBe(0)
    expect(decodeSedimentSettings({ compactHeadroomTokens: 0 })?.compactHeadroomTokens).toBe(0)
  })

  it('accepts explicit null for the ratio percent (follow the slider)', () => {
    expect(parseSediment({ compactThresholdPercent: null })?.compactThresholdPercent).toBeNull()
    expect(decodeSedimentSettings({ compactThresholdPercent: null })?.compactThresholdPercent).toBeNull()
    // An explicit value survives the round trip untouched.
    expect(parseSediment({ compactThresholdPercent: 25 })?.compactThresholdPercent).toBe(25)
    expect(decodeSedimentSettings({ compactThresholdPercent: 25 })?.compactThresholdPercent).toBe(25)
  })
})

describe('takeover keys: cross-field bands', () => {
  it('rejects urgent <= trigger and names compactUrgentTokens', () => {
    expect(() => parseSediment({ compactTriggerTokens: 380_000, compactUrgentTokens: 380_000 }))
      .toThrow(/compactUrgentTokens/)
    expect(() => parseSediment({ compactTriggerTokens: 390_000, compactUrgentTokens: 370_000 }))
      .toThrow(/compactUrgentTokens/)
    expect(decodeSedimentSettings({ compactTriggerTokens: 380_000, compactUrgentTokens: 380_000 })).toBeUndefined()
  })

  it('rejects an urgent band above 400000 without the confirmation bit', () => {
    expect(() => parseSediment({ compactUrgentTokens: 450_000 }))
      .toThrow(/compactUrgentTokens/)
    expect(decodeSedimentSettings({ compactUrgentTokens: 450_000 })).toBeUndefined()
  })

  it('accepts an urgent band above 400000 once it is confirmed', () => {
    const parsed = parseSediment({ compactUrgentTokens: 450_000, compactUpgradeConfirmed: true })
    expect(parsed?.compactUrgentTokens).toBe(450_000)
    expect(parsed?.compactUpgradeConfirmed).toBe(true)
    const decoded = decodeSedimentSettings({ compactUrgentTokens: 450_000, compactUpgradeConfirmed: true })
    expect(decoded?.compactUrgentTokens).toBe(450_000)
  })
})

describe('takeover keys: document round trip', () => {
  it('carries every key through the runtime parser and the browser mirror', () => {
    const doc = {
      compactTakeover: true,
      compactTriggerTokens: 320_000,
      compactUrgentTokens: 420_000,
      compactUpgradeConfirmed: true,
      compactRetainTokens: 24_000,
      compactHeadroomTokens: 8_000,
      compactThresholdPercent: 30,
      compactBoundarySnap: 'round',
      compactEarlyRequiresCoverage: false,
      takeoverThrottleMs: 30_000,
      takeoverMaxPerTurn: 3,
    }
    const parsed = parseSediment(doc)
    const decoded = decodeSedimentSettings(doc)
    for (const [key, value] of Object.entries(doc)) {
      expect((parsed as unknown as Record<string, unknown>)[key]).toEqual(value)
      expect((decoded as unknown as Record<string, unknown>)[key]).toEqual(value)
    }
  })
})

describe('takeover registry (the engine runs outside the pruner)', () => {
  it('projects the sediment section onto the policy, OFF by default', () => {
    expect(takeoverConfigFromSettings(undefined)).toEqual(DEFAULT_TAKEOVER_CONFIG)
    expect(takeoverConfigFromSettings(DEFAULT_SEDIMENT_SETTINGS).enabled).toBe(false)
    const projected = takeoverConfigFromSettings({
      ...DEFAULT_SEDIMENT_SETTINGS,
      compactTakeover: true,
      compactTriggerTokens: 320_000,
      compactUrgentTokens: 420_000,
      compactUpgradeConfirmed: true,
      compactRetainTokens: 24_000,
      compactHeadroomTokens: 12_000,
      compactThresholdPercent: 30,
      compactBoundarySnap: 'round',
      compactEarlyRequiresCoverage: false,
      takeoverThrottleMs: 30_000,
      takeoverMaxPerTurn: 3,
    })
    expect(projected).toEqual({
      enabled: true,
      triggerTokens: 320_000,
      urgentTokens: 420_000,
      upgradeConfirmed: true,
      retainTokens: 24_000,
      headroomTokens: 12_000,
      thresholdPercent: 30,
      boundarySnap: 'round',
      earlyRequiresCoverage: false,
      throttleMs: 30_000,
      maxPerTurn: 3,
    })
  })

  it('keeps a session override isolated and falls back after release', () => {
    resetDigestRuntime()
    setGlobalTakeoverConfig({ ...DEFAULT_TAKEOVER_CONFIG, enabled: true })
    noteSessionTakeoverConfig('s-1', { ...DEFAULT_TAKEOVER_CONFIG, enabled: false, maxPerTurn: 4 })
    expect(takeoverConfigFor('s-1').enabled).toBe(false)
    expect(takeoverConfigFor('s-1').maxPerTurn).toBe(4)
    // Another session keeps the global policy.
    expect(takeoverConfigFor('s-2').enabled).toBe(true)
    expect(takeoverConfigFor('s-2').maxPerTurn).toBe(2)
    releaseSessionTakeoverConfig('s-1')
    expect(takeoverConfigFor('s-1').enabled).toBe(true)
    resetDigestRuntime()
    expect(takeoverConfigFor(undefined)).toEqual(DEFAULT_TAKEOVER_CONFIG)
  })
})
