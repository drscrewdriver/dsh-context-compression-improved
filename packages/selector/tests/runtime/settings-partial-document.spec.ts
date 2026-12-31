/**
 * Regression: 0.1.7+ configForms stores the compression settings as the raw
 * entry-config user layer. The field schema is `z.any()`, so the host does NOT
 * merge defaults into a partial user document. A real machine carried
 *
 *   settings: { profile: tokenpilot-inspired }
 *
 * and `parseContextCompressionSettings` rejected it as "missing its complete
 * shape" → the pruner's activeSettings() fell back to profile:'off' (lossless
 * but silently zero compression). Absent sections must inherit defaults; a
 * present-but-invalid section must still fail closed.
 */
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_CONTEXT_COMPRESSION_SETTINGS,
  parseContextCompressionSettings,
} from '../../src/runtime/config.ts'

describe('parseContextCompressionSettings — partial stored document', () => {
  it('inherits the shipped defaults for sections that are absent', () => {
    const parsed = parseContextCompressionSettings({ profile: 'tokenpilot-inspired' })
    expect(parsed.profile).toBe('tokenpilot-inspired')
    expect(parsed.custom).toEqual(DEFAULT_CONTEXT_COMPRESSION_SETTINGS.custom)
    expect(parsed.ptcCustom).toEqual(DEFAULT_CONTEXT_COMPRESSION_SETTINGS.ptcCustom)
    expect(parsed.autoCompact).toEqual({ thresholdPercent: 80 })
    expect(parsed.codeSkeleton).toEqual({ enabled: true })
    expect(parsed.monitorPanel).toEqual({ enabled: false })
    expect(parsed.sediment).toEqual(DEFAULT_CONTEXT_COMPRESSION_SETTINGS.sediment)
  })

  it('keeps explicit sections byte-for-byte', () => {
    const parsed = parseContextCompressionSettings({
      profile: 'custom',
      custom: structuredClone(DEFAULT_CONTEXT_COMPRESSION_SETTINGS.custom),
      autoCompact: { thresholdPercent: 73 },
      codeSkeleton: { enabled: false },
      sediment: { enabled: true, mode: 'llm-first' },
    })
    expect(parsed.profile).toBe('custom')
    expect(parsed.autoCompact).toEqual({ thresholdPercent: 73 })
    expect(parsed.codeSkeleton).toEqual({ enabled: false })
    expect(parsed.sediment?.enabled).toBe(true)
    expect(parsed.sediment?.mode).toBe('llm-first')
    expect(parsed.monitorPanel).toEqual({ enabled: false })
  })

  it('still fails closed for present-but-invalid sections, unknown keys and a missing profile', () => {
    expect(() => parseContextCompressionSettings({})).toThrow(/complete shape/)
    expect(() => parseContextCompressionSettings({ custom: DEFAULT_CONTEXT_COMPRESSION_SETTINGS.custom })).toThrow(/complete shape/)
    expect(() => parseContextCompressionSettings({ profile: 'balanced', custom: null })).toThrow()
    expect(() => parseContextCompressionSettings({ profile: 'balanced', custom: undefined })).toThrow()
    expect(() => parseContextCompressionSettings({ profile: 'balanced', ptcCustom: undefined })).toThrow()
    expect(() => parseContextCompressionSettings({ profile: 'balanced', custom: { version: 1 } })).toThrow()
    expect(() => parseContextCompressionSettings({ profile: 'balanced', unexpected: true })).toThrow(/unknown key/)
    expect(() => parseContextCompressionSettings({ profile: 'not-a-profile' })).toThrow()
  })
})
