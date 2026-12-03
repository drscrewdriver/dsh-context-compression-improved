// @vitest-environment node
/**
 * Static guard (task_29): the client surface must not hard-code colours — both
 * themes come from the host's `--dsw-alias-*` tokens, so a literal hex/rgb/hsl
 * value would be invisible (or wrong) in one of the two themes.
 *
 * Whitelisted: `transparent`, `currentColor` and any `var(--dsw-…)` value.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const CLIENT_DIR = fileURLToPath(new URL('../src/client/', import.meta.url))
const FORBIDDEN = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/

function walk(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...walk(full))
    else if (/\.(ts|tsx|css)$/.test(entry)) out.push(full)
  }
  return out
}

/** Drop everything that is not a colour-bearing declaration (comments, ids). */
function colourLiterals(source: string): string[] {
  const hits: string[] = []
  for (const [index, line] of source.split('\n').entries()) {
    const code = line.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '')
    if (!FORBIDDEN.test(code)) continue
    // Whitelist the sanctioned keywords / token vars on the same line.
    const stripped = code
      .replace(/var\(--dsw-[a-z0-9-]+\)/gi, '')
      .replace(/transparent/gi, '')
      .replace(/currentColor/gi, '')
    if (!FORBIDDEN.test(stripped)) continue
    hits.push(`${index + 1}: ${line.trim()}`)
  }
  return hits
}

describe('theme tokens (R2 static guard)', () => {
  it('src/client/**/*.{ts,tsx,css} carries no hard-coded colour literal', () => {
    const offenders: string[] = []
    for (const file of walk(CLIENT_DIR)) {
      const hits = colourLiterals(readFileSync(file, 'utf8'))
      for (const hit of hits) offenders.push(`${file.replace(CLIENT_DIR, '')}:${hit}`)
    }
    expect(offenders).toEqual([])
  })
})
