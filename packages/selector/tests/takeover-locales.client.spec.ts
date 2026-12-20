/**
 * Group F locale completeness (plan cci-breakpoint-hot-compression, task_36/D5).
 *
 * The ten shipped dictionaries must each carry every takeover key with
 * non-empty copy: a missing translation would surface as a raw key in the
 * settings panel, which reads as a broken feature rather than a missing string.
 */
import { describe, expect, it } from 'vitest'
import { en, zh, type ContextCompressionLocaleKey } from '../src/client/locales.ts'
import { de } from '../src/client/locales/de.ts'
import { es } from '../src/client/locales/es.ts'
import { fr } from '../src/client/locales/fr.ts'
import { it as itLocale } from '../src/client/locales/it.ts'
import { ja } from '../src/client/locales/ja.ts'
import { ko } from '../src/client/locales/ko.ts'
import { pt } from '../src/client/locales/pt.ts'
import { ru } from '../src/client/locales/ru.ts'

const DICTIONARIES: Record<string, Record<ContextCompressionLocaleKey, string>> = {
  zh, en, de, es, fr, it: itLocale, ja, ko, pt, ru,
}

const TAKEOVER_KEYS = Object.keys(zh).filter(key => key === 'group.takeover' || key.startsWith('takeover.'))

describe('takeover locale coverage', () => {
  it('the F group ships one group label and the full takeover key set', () => {
    expect(TAKEOVER_KEYS).toContain('group.takeover')
    // 1 group title + 27 copy keys: a shrink means a control lost its label.
    expect(TAKEOVER_KEYS.length).toBe(28)
  })

  it('all ten dictionaries define every takeover key with non-empty copy', () => {
    for (const [locale, dictionary] of Object.entries(DICTIONARIES)) {
      for (const key of TAKEOVER_KEYS) {
        const value = dictionary[key as ContextCompressionLocaleKey]
        expect(typeof value, `${locale}.${key}`).toBe('string')
        expect(value.trim().length, `${locale}.${key}`).toBeGreaterThan(0)
      }
    }
  })

  it('the snapshot fallback options are translated, never the enum literals', () => {
    for (const [locale, dictionary] of Object.entries(DICTIONARIES)) {
      for (const snap of ['natural', 'round', 'off'] as const) {
        const value = dictionary[`takeover.snap.${snap}` as ContextCompressionLocaleKey]
        expect(value.trim().length, `${locale}.takeover.snap.${snap}`).toBeGreaterThan(0)
        expect(value, `${locale}.takeover.snap.${snap} must not be the raw enum`).not.toBe(snap)
      }
    }
  })

  it('every dictionary states that the takeover is not a sidecar', () => {
    for (const [locale, dictionary] of Object.entries(DICTIONARIES)) {
      const value = dictionary['takeover.notSidecar']
      expect(value.trim().length, locale).toBeGreaterThan(0)
    }
  })
})
