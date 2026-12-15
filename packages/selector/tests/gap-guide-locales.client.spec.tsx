// @vitest-environment jsdom
/**
 * Cluster-G gaps: the shared guide kit and the eight non-en locale tables.
 *
 * The guide is a generated copy of _tools/guide-kit/guide.tsx, but it still
 * carries six contracts of its own: a skip button that is always visible, a
 * step-body fallback chain (this language → en → zh → any), a restart entry
 * that clears the skipped flag, and shell copy in ten languages. The locale
 * tables must stay key-identical to zh or a missing translation silently
 * renders a raw key in the settings page.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  GUIDE_COPY,
  GUIDE_LOCALES,
  GuidePanel,
  GuideRestartButton,
  currentGuideLocale,
  guideSteps,
  isGuideSkipped,
  normalizeGuideLocale,
  resetGuide,
  skipGuide,
  type GuideStep,
} from '../src/client/guide.tsx'
import { CCI_GUIDE_STEPS } from '../src/client/guide-steps.ts'
import { zh, en } from '../src/client/locales.ts'
import { de } from '../src/client/locales/de.ts'
import { es } from '../src/client/locales/es.ts'
import { fr } from '../src/client/locales/fr.ts'
import { it as itLocale } from '../src/client/locales/it.ts'
import { ja } from '../src/client/locales/ja.ts'
import { ko } from '../src/client/locales/ko.ts'
import { pt } from '../src/client/locales/pt.ts'
import { ru } from '../src/client/locales/ru.ts'

const NS = 'cci-gap-test'
const STEPS: readonly GuideStep[] = [
  { title: 'first-title', body: 'first-body' },
  { title: 'second-title', body: 'second-body' },
]

afterEach(cleanup)
beforeEach(() => {
  try { localStorage.clear() } catch { /* jsdom always has one */ }
  document.documentElement.lang = ''
})

describe('guide shell copy: ten locales, no blank field', () => {
  it('ships every locale with all six labels and a non-empty step counter', () => {
    expect([...GUIDE_LOCALES]).toEqual(['zh', 'en', 'ja', 'ko', 'fr', 'de', 'it', 'ru', 'es', 'pt'])
    for (const locale of GUIDE_LOCALES) {
      const labels = GUIDE_COPY[locale]
      for (const field of ['title', 'skip', 'next', 'prev', 'done', 'restart'] as const) {
        expect(labels[field].trim().length, locale + '.' + field).toBeGreaterThan(0)
      }
      expect(labels.stepOf(2, 3)).toContain('2')
      expect(labels.stepOf(2, 3)).toContain('3')
    }
  })

  it('normalizes language tags by primary subtag and falls back to en for unknown ones', () => {
    expect(normalizeGuideLocale('pt-BR')).toBe('pt')
    expect(normalizeGuideLocale('ZH-hans')).toBe('zh')
    expect(normalizeGuideLocale(' de_DE ')).toBe('de')
    expect(normalizeGuideLocale('xx')).toBeNull()
    expect(normalizeGuideLocale('')).toBeNull()
    document.documentElement.lang = 'fr'
    expect(currentGuideLocale()).toBe('fr')
    document.documentElement.lang = 'zz'
    expect(currentGuideLocale()).toBe('en')
  })

  it('walks the body fallback chain and never returns a blank guide', () => {
    const map = { zh: [{ title: '中', body: '中' }], en: [{ title: 'en', body: 'en' }] }
    document.documentElement.lang = 'de'
    expect(guideSteps(map)[0]!.title).toBe('en')
    document.documentElement.lang = 'zh-CN'
    expect(guideSteps(map)[0]!.title).toBe('中')
    expect(guideSteps(undefined)).toEqual([])
    expect(guideSteps({ de: [] })).toEqual([])
  })
})

describe('guide steps: the plugin body opens with the endpoint advice', () => {
  it('ships four zh and four en steps, both starting at the usage endpoint', () => {
    expect(CCI_GUIDE_STEPS.zh?.length).toBe(4)
    expect(CCI_GUIDE_STEPS.en?.length).toBe(4)
    for (const locale of ['zh', 'en'] as const) {
      const steps = CCI_GUIDE_STEPS[locale]!
      for (const step of steps) {
        expect(step.title.trim().length).toBeGreaterThan(0)
        expect(step.body.trim().length).toBeGreaterThan(0)
      }
    }
    // 排序契约：费用/端点提示永远第一条。
    expect(CCI_GUIDE_STEPS.zh![0]!.title).toContain('端点')
    expect(CCI_GUIDE_STEPS.en![0]!.title.toLowerCase()).toContain('endpoint')
  })
})

describe('GuidePanel: skip always visible, next/prev/done, skipped flag on finish', () => {
  it('advances steps, exposes skip at every step, and marks the guide skipped on done', () => {
    const onClose = vi.fn()
    render(<GuidePanel ns={NS} steps={STEPS} onClose={onClose} />)
    expect(screen.getByText('first-title')).not.toBeNull()
    expect(screen.getByRole('button', { name: GUIDE_COPY.en.skip })).not.toBeNull()
    expect(screen.queryByRole('button', { name: GUIDE_COPY.en.prev })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: GUIDE_COPY.en.next }))
    expect(screen.getByText('second-title')).not.toBeNull()
    expect(isGuideSkipped(NS)).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: GUIDE_COPY.en.done }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(isGuideSkipped(NS)).toBe(true)
  })

  it('skips from the first step, and renders nothing for an empty step list', () => {
    const onClose = vi.fn()
    render(<GuidePanel ns={NS} steps={STEPS} onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: GUIDE_COPY.en.skip }))
    expect(onClose).toHaveBeenCalledTimes(1)
    cleanup()
    render(<GuidePanel ns={NS} steps={[]} onClose={onClose} />)
    expect(document.querySelector('.sgGuide')).toBeNull()
  })

  it('the restart button clears the skip flag before reopening', () => {
    skipGuide(NS)
    const onOpen = vi.fn()
    render(<GuideRestartButton ns={NS} onOpen={onOpen} />)
    fireEvent.click(screen.getByRole('button', { name: GUIDE_COPY.en.restart }))
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(isGuideSkipped(NS)).toBe(false)
    skipGuide(NS)
    resetGuide(NS)
    expect(isGuideSkipped(NS)).toBe(false)
  })
})

describe('locale tables: eight translations stay key-identical to zh', () => {
  const baseKeys = Object.keys(zh).sort()
  const tables: ReadonlyArray<[string, Record<string, string>]> = [
    ['de', de as unknown as Record<string, string>],
    ['es', es as unknown as Record<string, string>],
    ['fr', fr as unknown as Record<string, string>],
    ['it', itLocale as unknown as Record<string, string>],
    ['ja', ja as unknown as Record<string, string>],
    ['ko', ko as unknown as Record<string, string>],
    ['pt', pt as unknown as Record<string, string>],
    ['ru', ru as unknown as Record<string, string>],
  ]

  it('en mirrors zh key for key, with no duplicate or empty copy', () => {
    expect(Object.keys(en).sort()).toEqual(baseKeys)
    expect(new Set(baseKeys).size).toBe(baseKeys.length)
    for (const key of baseKeys) expect(String((en as never)[key]).trim().length, key).toBeGreaterThan(0)
  })

  it('every translation carries the same keys and non-empty values', () => {
    for (const [code, table] of tables) {
      expect(Object.keys(table).sort(), code).toEqual(baseKeys)
      for (const key of baseKeys) {
        expect(typeof table[key], code + '.' + key).toBe('string')
        expect(table[key]!.trim().length, code + '.' + key).toBeGreaterThan(0)
      }
    }
  })

  it('does not silently copy the English table into a translation', () => {
    for (const [code, table] of tables) {
      const identical = baseKeys.filter(key => table[key] === (en as unknown as Record<string, string>)[key])
      // A handful of identical strings (model names, units) is fine; a table
      // that is mostly English means the translation never landed.
      expect(identical.length, code).toBeLessThan(Math.floor(baseKeys.length * 0.5))
    }
  })
})
