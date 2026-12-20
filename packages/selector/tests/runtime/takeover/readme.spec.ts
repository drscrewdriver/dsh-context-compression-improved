/**
 * Ten-language README contract for the global compaction takeover
 * (plan cci-breakpoint-hot-compression task_46 / spec E5).
 *
 * The section is documentation, so it can rot silently. This asserts the four
 * things a reader needs: its own heading in every language, the window-example
 * table (including the clamped 400k row), the 20k retain + snap statement, and
 * the explicit "not a sidecar" negation.
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')

interface LanguageCase {
  readonly file: string
  readonly heading: string
  readonly negation: string
}

const LANGUAGES: readonly LanguageCase[] = [
  { file: 'README.md', heading: '## Global compaction takeover: entry / band / retained boundary / rollback', negation: 'sidecar' },
  { file: 'README.zh.md', heading: '## 全量压缩接管：入口 / 触发带 / 保留边界 / 回退', negation: '边车' },
  { file: 'README.ja.md', heading: '## 全量コンパクションの引き継ぎ：入口 / トリガ帯 / 保持境界 / ロールバック', negation: 'サイドカー' },
  { file: 'README.ko.md', heading: '## 전역 압축 인수: 진입점 / 트리거 대역 / 보존 경계 / 롤백', negation: '사이드카' },
  { file: 'README.fr.md', heading: '## Reprise de la compaction globale : entrée / bande / frontière de rétention / retour arrière', negation: 'sidecar' },
  { file: 'README.de.md', heading: '## Übernahme der globalen Kompaktierung: Einstieg / Band / Rückhaltegrenze / Rückfall', negation: 'Sidecar' },
  { file: 'README.it.md', heading: '## Rilevamento della compressione globale: ingresso / banda / confine di conservazione / ripristino', negation: 'sidecar' },
  { file: 'README.ru.md', heading: '## Перехват глобальной компакции: вход / полоса / граница удержания / откат', negation: 'сайдкар' },
  { file: 'README.es.md', heading: '## Toma de control de la compactación global: entrada / banda / límite de retención / reversión', negation: 'sidecar' },
  { file: 'README.pt.md', heading: '## Assumir a compactação global: entrada / faixa / limite de retenção / reversão', negation: 'sidecar' },
]

const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8')

describe('README takeover section — ten languages', () => {
  it.each(LANGUAGES.map(language => [language.file, language] as const))('%s carries its section', (_file, language) => {
    const text = read(language.file)
    expect(text).toContain(language.heading)
    // The three entry points and the retain knob, by name.
    expect(text).toContain('compactTakeover')
    expect(text).toContain('compactRetainTokens')
    expect(text).toContain('digestEnabled')
  })

  it.each(LANGUAGES.map(language => [language.file, language] as const))('%s states it is not a sidecar', (_file, language) => {
    expect(read(language.file)).toContain(language.negation)
  })

  it.each(LANGUAGES.map(language => [language.file, language] as const))('%s carries the window example table', (_file, language) => {
    const text = read(language.file)
    expect(text).toContain('| 1,000,000 | 971,808 |')
    // The 400k row is the one that proves urgent is clamped to the budget.
    expect(text).toContain('| 400,000 | 371,808 |')
    expect(text).toContain('| 200,000 | 171,808 |')
  })

  it.each(LANGUAGES.map(language => [language.file, language] as const))('%s documents the 20k retain + natural-boundary snap', (_file, language) => {
    const text = read(language.file)
    expect(text).toContain('20000')
    // Band marker only: the percent sign spacing differs by language.
    expect(text).toContain('±25')
  })
})