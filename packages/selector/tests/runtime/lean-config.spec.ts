/**
 * Lean tier keys (plan cci-breakpoint-hot-compression, task_56) and activation
 * (task_57).
 *
 * Six keys, two parsers (runtime + browser mirror) and one walk through the
 * three surface modes. Every rejection must NAME its key: a generic "bad
 * sediment section" leaves the user unable to tell which of six knobs is wrong,
 * and the settings card shows the thrown message verbatim.
 */
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_CONTEXT_COMPRESSION_SETTINGS,
  LEAN_DEFAULTS,
  parseContextCompressionSettings,
} from '../../src/runtime/config.ts'
import {
  DEFAULT_SEDIMENT_SETTINGS as BROWSER_DEFAULTS,
  LEAN_FALLBACKS,
  decodeSedimentSettings,
} from '../../src/profiles.ts'
import { leanActive, resolveLeanView } from '../../src/runtime/lean/active.ts'

function baseDoc(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    profile: 'balanced',
    custom: structuredClone(DEFAULT_CONTEXT_COMPRESSION_SETTINGS.custom),
    ...extra,
  }
}

/** One sediment override through the runtime parser. */
function parseSediment(extra: Record<string, unknown>): Record<string, unknown> | undefined {
  const parsed = parseContextCompressionSettings(baseDoc({ sediment: extra }))
  return parsed.sediment as Record<string, unknown> | undefined
}

describe('lean keys: shipped defaults', () => {
  it('absent inherits auto / prompt-free / three-tool deny / 0.25 / not-immediate / no-ptc', () => {
    const sediment = parseSediment({})
    expect(sediment?.leanSurface).toBe('auto')
    expect(sediment?.leanPromptFree).toBe(true)
    expect(sediment?.leanToolDeny).toEqual(['context_compression_probe', 'context_compression_shallow', 'context_compression_discard'])
    expect(sediment?.leanCompactRatio).toBe(0.25)
    expect(sediment?.leanCompactImmediate).toBe(false)
    expect(sediment?.leanNoPtc).toBe(true)
  })

  it('retrieval is never in the default deny list (it is the recall fallback)', () => {
    expect([...LEAN_DEFAULTS.leanToolDeny]).not.toContain('context_compression_retrieve')
  })

  it('the runtime and browser defaults agree field for field', () => {
    expect(LEAN_FALLBACKS).toEqual({
      leanSurface: LEAN_DEFAULTS.leanSurface,
      leanPromptFree: LEAN_DEFAULTS.leanPromptFree,
      leanToolDeny: LEAN_DEFAULTS.leanToolDeny,
      leanCompactRatio: LEAN_DEFAULTS.leanCompactRatio,
      leanCompactImmediate: LEAN_DEFAULTS.leanCompactImmediate,
      leanNoPtc: LEAN_DEFAULTS.leanNoPtc,
    })
    expect(BROWSER_DEFAULTS.leanSurface).toBe('auto')
    expect(BROWSER_DEFAULTS.leanCompactRatio).toBe(0.25)
  })

  it('never hands the frozen default array to a caller', () => {
    const first = parseSediment({})
    const second = parseSediment({})
    ;(first?.leanToolDeny as string[]).push('mutated')
    expect(second?.leanToolDeny).toEqual([...LEAN_DEFAULTS.leanToolDeny])
  })
})

describe('lean keys: rejections name the key', () => {
  it('ratio out of range names leanCompactRatio', () => {
    expect(() => parseSediment({ leanCompactRatio: 0.1 }))
      .toThrow(/leanCompactRatio/)
    expect(() => parseSediment({ leanCompactRatio: 0.41 }))
      .toThrow(/leanCompactRatio/)
    expect(() => parseSediment({ leanCompactRatio: Number.NaN }))
      .toThrow(/leanCompactRatio/)
  })

  it('a deny list over 16 entries names leanToolDeny', () => {
    const tooMany = Array.from({ length: 17 }, (_, index) => `tool-${index}`)
    expect(() => parseSediment({ leanToolDeny: tooMany })).toThrow(/leanToolDeny/)
  })

  it('an illegal surface mode or a non-boolean switch names its own key', () => {
    expect(() => parseSediment({ leanSurface: 'yes' })).toThrow(/leanSurface/)
    expect(() => parseSediment({ leanPromptFree: 'true' })).toThrow(/leanPromptFree/)
    expect(() => parseSediment({ leanCompactImmediate: 1 })).toThrow(/leanCompactImmediate/)
    expect(() => parseSediment({ leanNoPtc: 'off' })).toThrow(/leanNoPtc/)
    expect(() => parseSediment({ leanToolDeny: [''] })).toThrow(/leanToolDeny/)
  })

  it('the browser mirror rejects the same values instead of coercing them', () => {
    expect(decodeSedimentSettings({ leanSurface: 'yes' })).toBeUndefined()
    expect(decodeSedimentSettings({ leanCompactRatio: 0.05 })).toBeUndefined()
    expect(decodeSedimentSettings({ leanToolDeny: Array.from({ length: 17 }, (_, i) => `t${i}`) })).toBeUndefined()
    expect(decodeSedimentSettings({ leanPromptFree: 'x' })).toBeUndefined()
  })

  it('accepts a full lean document and round-trips every field', () => {
    const doc = {
      leanSurface: 'on',
      leanPromptFree: false,
      leanToolDeny: ['alpha', 'beta'],
      leanCompactRatio: 0.35,
      leanCompactImmediate: true,
      leanNoPtc: false,
    }
    const sediment = parseSediment(doc)
    for (const [key, value] of Object.entries(doc)) expect(sediment?.[key]).toEqual(value)
    const mirrored = decodeSedimentSettings(doc)
    expect(mirrored?.leanSurface).toBe('on')
    expect(mirrored?.leanToolDeny).toEqual(['alpha', 'beta'])
    expect(mirrored?.leanCompactImmediate).toBe(true)
  })
})

describe('leanActive / resolveLeanView', () => {
  it('auto follows the savings profile only', () => {
    expect(leanActive({ leanSurface: 'auto' }, 'savings')).toBe(true)
    expect(leanActive({ leanSurface: 'auto' }, 'balanced')).toBe(false)
    expect(leanActive({ leanSurface: 'auto' }, undefined)).toBe(false)
    expect(leanActive(undefined, 'savings')).toBe(true)
  })

  it('an explicit on/off overrides the profile in both directions', () => {
    expect(leanActive({ leanSurface: 'on' }, 'balanced')).toBe(true)
    expect(leanActive({ leanSurface: 'off' }, 'savings')).toBe(false)
  })

  it('auto plus explicit on/off takes the explicit value', () => {
    expect(resolveLeanView({ leanSurface: 'on' }, 'balanced').reason).toBe('surface-on')
    expect(resolveLeanView({ leanSurface: 'off' }, 'savings').reason).toBe('surface-off')
    expect(resolveLeanView({}, 'savings').reason).toBe('profile-savings')
    expect(resolveLeanView({}, 'balanced').reason).toBe('profile-other')
  })

  it('an inactive tier reports no deny list but still reports the configured knobs', () => {
    const view = resolveLeanView({ leanSurface: 'off', leanToolDeny: ['x'] }, 'savings')
    expect(view.active).toBe(false)
    expect(view.deny).toEqual([])
    expect(view.promptFree).toBe(false)
    expect(view.ratio).toBe(0.25)
    expect(view.surface).toBe('off')
  })

  it('clamps a ratio written by an older version', () => {
    expect(resolveLeanView({ leanCompactRatio: 0.9 }, 'savings').ratio).toBe(0.4)
    expect(resolveLeanView({ leanCompactRatio: 0.01 }, 'savings').ratio).toBe(0.15)
  })
})