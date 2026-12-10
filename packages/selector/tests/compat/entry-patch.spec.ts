/**
 * entry-patch compat unit tests plus the wiring guards for
 * `preset-overlay.ts` (issue #14): the 1.2.0 `{ data, index }` envelope must
 * never reach a preset's `plugins`.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { EntryOptions } from '@deepseek-ai/cordis-plugin-loader'
import { patchedRows } from '../../src/compat/entry-patch.ts'

const ROWS: EntryOptions[] = [
  { id: 'persona', name: '/opt/preset/persona.js' },
  { id: 'compaction', name: 'cordis:group', group: true, config: [] },
]

const OVERLAY_SOURCE = readFileSync(new URL('../../src/preset-overlay.ts', import.meta.url), 'utf8')

describe('patchedRows (applyEntryPatches return shape)', () => {
  it('passes a <=1.1.0 entry list straight through', () => {
    expect(patchedRows(ROWS)).toBe(ROWS)
  })

  it('unwraps the 1.2.0 { data, index } envelope', () => {
    const data = [...ROWS]
    const index = { owners: new Map(), keys: new Map() }
    expect(patchedRows({ data, index })).toBe(data)
  })

  it('rejects every other shape instead of writing it into a preset', () => {
    for (const shape of [null, undefined, 'rows', 42, { data: 'not a list' }, { index: {} }]) {
      expect(() => patchedRows(shape)).toThrowError(TypeError)
      expect(() => patchedRows(shape)).toThrowError(/neither an entry list nor a \{ data \} envelope/)
    }
  })
})

describe('preset-overlay wiring (the adapter cannot be dropped silently)', () => {
  it('wraps every applyEntryPatches call in patchedRows', () => {
    const calls = OVERLAY_SOURCE.match(/\bapplyEntryPatches\s*\(/g) ?? []
    const wrapped = OVERLAY_SOURCE.match(/\bpatchedRows\(includeNamespace\.applyEntryPatches\s*\(/g) ?? []
    expect(calls).toHaveLength(2)
    expect(wrapped).toHaveLength(calls.length)
  })

  it('imports include as a namespace, never as named members', () => {
    const namespaceImports = OVERLAY_SOURCE.match(/import \* as \w+ from '@deepseek-ai\/cordis-plugin-include'/g) ?? []
    expect(namespaceImports).toHaveLength(1)
    expect(OVERLAY_SOURCE).not.toMatch(/import \{[^}]*\} from '@deepseek-ai\/cordis-plugin-include'/)
  })

  it('leaves the dialect entirely to the codec (no entryListSchema, no js-yaml)', () => {
    expect(OVERLAY_SOURCE).not.toContain('entryListSchema')
    expect(OVERLAY_SOURCE).not.toMatch(/from 'js-yaml'/)
  })
})
