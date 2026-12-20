/**
 * Group G locale completeness (plan cci-breakpoint-hot-compression, task_63).
 *
 * The ten shipped dictionaries must each carry every lean key with non-empty
 * copy, and the surface tri-state must be translated rather than shown as the
 * raw enum literals — a raw key in the settings panel reads as a broken feature.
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

const LEAN_KEYS = Object.keys(zh).filter(key => key === 'group.lean' || key.startsWith('lean.'))

describe('lean locale coverage', () => {
  it('the G group ships the group label and the full lean key set', () => {
    expect(LEAN_KEYS).toContain('group.lean')
    // 1 group title + 23 copy keys: a shrink means a control lost its label.
    expect(LEAN_KEYS.length).toBe(24)
  })

  it('all ten dictionaries define every lean key with non-empty copy', () => {
    for (const [locale, dictionary] of Object.entries(DICTIONARIES)) {
      for (const key of LEAN_KEYS) {
        const value = dictionary[key as ContextCompressionLocaleKey]
        expect(typeof value, `${locale}.${key}`).toBe('string')
        expect(value.trim().length, `${locale}.${key}`).toBeGreaterThan(0)
      }
    }
  })

  it('the surface tri-state is translated, never the enum literals', () => {
    for (const [locale, dictionary] of Object.entries(DICTIONARIES)) {
      for (const surface of ['auto', 'on', 'off'] as const) {
        const key = `lean.surface.${surface}` as ContextCompressionLocaleKey
        const value = dictionary[key]
        expect(value.trim().length, `${locale}.${key}`).toBeGreaterThan(0)
        expect(value, `${locale}.${key} must not be the raw enum`).not.toBe(surface)
      }
    }
  })

  it('every dictionary documents both timing paths and the not-a-sidecar claim', () => {
    for (const [locale, dictionary] of Object.entries(DICTIONARIES)) {
      expect(dictionary['lean.restartHint'].trim().length, locale).toBeGreaterThan(0)
      expect(dictionary['lean.notSidecar'].trim().length, locale).toBeGreaterThan(0)
    }
  })
})