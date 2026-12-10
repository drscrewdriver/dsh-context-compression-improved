/**
 * entry-list-yaml compat unit tests: arm selection, the byte-identical legacy
 * render, the never-touch-js-yaml modern arm, and the same-arm `!!js`
 * round-trip invariant (issue #14).
 */
import { describe, expect, it, vi } from 'vitest'
import { dump, load } from 'js-yaml'
import type { EntryOptions } from '@deepseek-ai/cordis-plugin-loader'
import * as realInclude from '@deepseek-ai/cordis-plugin-include'
import { selectEntryListCodec } from '../../src/compat/entry-list-yaml.ts'

// Count js-yaml traffic without changing its behaviour: the modern arm must
// show zero, the legacy arm must show the same calls the pre-adapter code made.
const jsYaml = vi.hoisted(() => ({ load: 0, dump: 0 }))
vi.mock('js-yaml', async (importOriginal) => {
  const actual = await importOriginal<typeof import('js-yaml')>()
  return {
    ...actual,
    load: (...args: Parameters<typeof actual.load>) => {
      jsYaml.load += 1
      return actual.load(...args)
    },
    dump: (...args: Parameters<typeof actual.dump>) => {
      jsYaml.dump += 1
      return actual.dump(...args)
    },
  }
})

const ROWS: EntryOptions[] = [
  { id: 'persona', name: '/opt/preset/persona.js' },
  { id: 'compaction', name: 'cordis:group', group: true, config: [{ id: 'basic', name: '@deepseek-ai/dsh-compaction-basic' }] },
]

/** A 1.2.0-shaped face: two functions, no schema, no js-yaml underneath. */
function modernFace() {
  const calls: { parse: number; stringify: number; lineWidths: Array<number | undefined> } = {
    parse: 0,
    stringify: 0,
    lineWidths: [],
  }
  return {
    calls,
    face: {
      parseEntryYaml: (content: string): unknown => {
        calls.parse += 1
        return JSON.parse(content) as unknown
      },
      stringifyEntryYaml: (value: unknown, options?: { lineWidth?: number }): string => {
        calls.stringify += 1
        calls.lineWidths.push(options?.lineWidth)
        return JSON.stringify(value)
      },
    },
  }
}

describe('selectEntryListCodec arm selection', () => {
  it('picks the modern arm when the namespace exports both 1.2.0 functions', () => {
    const { face, calls } = modernFace()
    const codec = selectEntryListCodec(face)
    expect(calls.parse).toBe(0)
    expect(calls.stringify).toBe(0)
    expect(codec.render(ROWS)).toBe(JSON.stringify(ROWS))
    expect(calls.stringify).toBe(1)
    expect(calls.parse).toBe(0)
  })

  it('passes lineWidth 0 — the yaml package spelling of "never fold"', () => {
    const { face, calls } = modernFace()
    selectEntryListCodec(face).render(ROWS)
    expect(calls.lineWidths).toEqual([0])
  })

  it('never touches js-yaml on the modern arm', () => {
    const { face } = modernFace()
    const codec = selectEntryListCodec(face)
    const before = { ...jsYaml }
    codec.render(ROWS)
    codec.parse(JSON.stringify(ROWS), 'modern.agent.cordis.yml')
    expect({ load: jsYaml.load - before.load, dump: jsYaml.dump - before.dump })
      .toEqual({ load: 0, dump: 0 })
  })

  it('picks the legacy arm for a <=1.1.0 face and renders byte-identically', () => {
    const legacy = { entryListSchema: realInclude.entryListSchema }
    const codec = selectEntryListCodec(legacy)
    const rendered = codec.render(ROWS)
    // The exact pre-adapter call: any drift here is a byte change in every
    // overlay file this package has ever published.
    expect(rendered).toBe(dump(ROWS, {
      schema: realInclude.entryListSchema,
      noRefs: true,
      lineWidth: -1,
      sortKeys: false,
    }))
    expect(load(rendered, { schema: realInclude.entryListSchema })).toEqual(ROWS)
  })

  it('prefers the modern arm when a namespace carries both faces', () => {
    const { face, calls } = modernFace()
    const codec = selectEntryListCodec({ ...face, entryListSchema: realInclude.entryListSchema })
    const before = jsYaml.dump
    codec.render(ROWS)
    expect(calls.stringify).toBe(1)
    expect(jsYaml.dump).toBe(before)
  })

  it('names both faces when the namespace exports neither', () => {
    for (const namespace of [{}, { parseEntryYaml: 'not a function' }, null, undefined]) {
      expect(() => selectEntryListCodec(namespace)).toThrowError(/parseEntryYaml/)
      expect(() => selectEntryListCodec(namespace)).toThrowError(/entryListSchema/)
    }
  })
})

describe('selectEntryListCodec entry-list contract', () => {
  it('rejects a non-array document with the TypeError naming the preset path', () => {
    const { face } = modernFace()
    const codec = selectEntryListCodec(face)
    expect(() => codec.parse(JSON.stringify({ id: 'not-a-list' }), '/tmp/broken.agent.cordis.yml'))
      .toThrowError(TypeError)
    expect(() => codec.parse(JSON.stringify({ id: 'not-a-list' }), '/tmp/broken.agent.cordis.yml'))
      .toThrowError(/\/tmp\/broken\.agent\.cordis\.yml is not a top-level entry list/)
  })

  it('keeps a !!js expression node intact through one arm (legacy dialect)', () => {
    const codec = selectEntryListCodec({ entryListSchema: realInclude.entryListSchema })
    const source = [
      '- id: dynamic',
      "  name: '@deepseek-ai/dsh-tool-x'",
      '  config:',
      '    budget: !!js 1 + 1',
      '',
    ].join('\n')
    const parsed = codec.parse(source, '/tmp/js-expr.agent.cordis.yml')
    const config = parsed[0]?.config as { budget?: unknown } | undefined
    expect(config?.budget).toEqual({ __jsExpr: '1 + 1' })
    const rendered = codec.render(parsed)
    expect(rendered).toContain('!!js 1 + 1')
    const again = codec.parse(rendered, '/tmp/js-expr.agent.cordis.yml')
    expect((again[0]?.config as { budget?: unknown }).budget).toEqual({ __jsExpr: '1 + 1' })
  })

  it('does not transform nodes on the modern arm: render then parse is a fixed point', () => {
    const { face, calls } = modernFace()
    const codec = selectEntryListCodec(face)
    const rows: EntryOptions[] = [{ id: 'dynamic', name: '@deepseek-ai/dsh-tool-x', config: { budget: { __jsExpr: '1 + 1' } } }]
    const rendered = codec.render(rows)
    expect(codec.parse(rendered, '/tmp/js-expr.agent.cordis.yml')).toEqual(rows)
    expect(calls.stringify).toBe(1)
    expect(calls.parse).toBe(1)
  })
})
