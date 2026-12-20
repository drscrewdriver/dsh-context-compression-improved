/**
 * Ten-language README contract for the lean tier
 * (plan cci-breakpoint-hot-compression task_65 / spec F6).
 *
 * Documentation rots silently, so the four things a reader needs are asserted:
 * its own heading per language, the lean-v3 comparison table, the threshold
 * table (including the 64k retain-yield row), and the narrowed promise sentence.
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')

interface LanguageCase {
  readonly file: string
  readonly heading: string
}

const LANGUAGES: readonly LanguageCase[] = [
  { file: 'README.md', heading: '## lean equivalent tier: why no prompt, why no forced PTC' },
  { file: 'README.zh.md', heading: '## lean 等效层：为什么没有提示词、为什么不强制 PTC' },
  { file: 'README.ja.md', heading: '## lean 相当層：なぜプロンプトを足さず、なぜ PTC を強制しないのか' },
  { file: 'README.ko.md', heading: '## lean 등가 계층: 프롬프트를 더하지 않는 이유, PTC를 강제하지 않는 이유' },
  { file: 'README.fr.md', heading: '## Niveau lean : pourquoi aucun prompt, pourquoi aucun PTC forcé' },
  { file: 'README.de.md', heading: '## lean-Stufe: warum kein Prompt, warum kein erzwungenes PTC' },
  { file: 'README.it.md', heading: '## Livello lean: perché nessun prompt, perché nessun PTC forzato' },
  { file: 'README.es.md', heading: '## Nivel lean: por qué ningún prompt, por qué ningún PTC forzado' },
  { file: 'README.pt.md', heading: '## Camada lean: por que nenhum prompt, por que nenhum PTC forçado' },
  { file: 'README.ru.md', heading: '## Уровень lean: почему без промпта и без принудительного PTC' },
]

const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8')

describe('README lean section — ten languages', () => {
  it.each(LANGUAGES.map(language => [language.file, language] as const))('%s carries its section heading', (_file, language) => {
    expect(read(language.file)).toContain(language.heading)
  })

  it.each(LANGUAGES.map(language => [language.file, language] as const))('%s names lean-v3 and its knobs', (_file, language) => {
    const text = read(language.file)
    expect(text).toContain('lean-v3')
    expect(text).toContain('leanSurface')
    expect(text).toContain('leanPromptFree')
    expect(text).toContain('leanToolDeny')
  })

  it.each(LANGUAGES.map(language => [language.file, language] as const))('%s carries the threshold table', (_file, language) => {
    const text = read(language.file)
    expect(text).toContain('| 1,000,000 | 250,000 | 20,000 |')
    // The 64k row is the one that proves retain yields to 8,192.
    expect(text).toContain('| 64,000 | 16,000 | 8,192 |')
  })

  it.each(LANGUAGES.map(language => [language.file, language] as const))('%s documents the narrowed promise and rollback', (_file, language) => {
    const text = read(language.file)
    expect(text).toMatch(/digestEnabled=false/u)
    expect(text).toMatch(/leanSurface='off'/u)
  })
})
