/**
 * Lean prompt-free installation (plan cci-breakpoint-hot-compression, tasks 60
 * and 61 / spec F3, F5).
 *
 * The savings tier pays for its zero-prompt claim in bytes: with `promptFree`
 * both standing sections are absent (0 instead of 2), and `withPtcNote` keeps the
 * 262-character calling-convention note out of every description. With the
 * default (no options), the registration is byte-for-byte what it was before.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import { installContextCompressionRetrieve } from '../../../src/runtime/retrieve.ts'
import { installShallowTools } from '../../../src/runtime/shallow-tools.ts'
import { PTC_BINDING_NOTE, RUNTIME_TOOL_NAMES, withPtcNote } from '../../../src/runtime/tool-names.ts'

const RETRIEVE_SECTION = 'tool:context-compression-retrieve'
const SHALLOW_SECTION = 'tool:context-compression-shallow'
const allTools = [
  RUNTIME_TOOL_NAMES.RETRIEVE,
  RUNTIME_TOOL_NAMES.PROBE,
  RUNTIME_TOOL_NAMES.SHALLOW,
  RUNTIME_TOOL_NAMES.DISCARD,
] as const

const contexts: Context[] = []

async function runtime(): Promise<Context> {
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(SystemPrompt).await()
  await ctx.plugin(ToolRuntime).await()
  return ctx
}

/** Section names this plugin contributes, from a real assembly. */
async function ownSections(ctx: Context): Promise<string[]> {
  const assembly = await ctx.systemPrompt.assemble()
  return assembly.sections
    .map(section => section.name)
    .filter(name => name === RETRIEVE_SECTION || name === SHALLOW_SECTION)
}

/** Descriptions of this plugin's four tools, plus how often the note occurs. */
function descriptions(ctx: Context): { readonly texts: string[], readonly noteCount: number } {
  const texts = allTools
    .map(name => ctx.tools.get(name)?.description ?? '')
    .filter(text => text !== '')
  const noteCount = texts.filter(text => text.includes(PTC_BINDING_NOTE)).length
  return { texts, noteCount }
}

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose?.()
})

describe('leanPromptFree — the two standing sections', () => {
  it('default install registers both sections', async () => {
    const ctx = await runtime()
    installContextCompressionRetrieve(ctx, {})
    installShallowTools(ctx)
    expect(await ownSections(ctx)).toEqual([RETRIEVE_SECTION, SHALLOW_SECTION])
  })

  it('promptFree installs neither section while keeping every tool registered', async () => {
    const ctx = await runtime()
    installContextCompressionRetrieve(ctx, {}, { promptFree: true })
    installShallowTools(ctx, { promptFree: true })
    expect(await ownSections(ctx)).toEqual([])
    // The tools themselves stay callable: only the standing prose is gone.
    for (const name of allTools) expect(ctx.tools.get(name)).toBeDefined()
  })
})

describe('withPtcNote — the calling-convention note', () => {
  it('appends the note by default and drops it when disabled', () => {
    expect(withPtcNote('do a thing')).toBe(`do a thing ${PTC_BINDING_NOTE}`)
    expect(withPtcNote('do a thing', true)).toBe(`do a thing ${PTC_BINDING_NOTE}`)
    expect(withPtcNote('do a thing', false)).toBe('do a thing')
  })

  it('default install keeps the note on all four descriptions', async () => {
    const ctx = await runtime()
    installContextCompressionRetrieve(ctx, {})
    installShallowTools(ctx)
    const { texts, noteCount } = descriptions(ctx)
    expect(texts).toHaveLength(4)
    expect(noteCount).toBe(4)
  })

  it('promptFree install leaves the note in zero descriptions', async () => {
    const ctx = await runtime()
    installContextCompressionRetrieve(ctx, {}, { promptFree: true })
    installShallowTools(ctx, { promptFree: true })
    const { texts, noteCount } = descriptions(ctx)
    expect(texts).toHaveLength(4)
    expect(noteCount).toBe(0)
    for (const text of texts) expect(text).not.toContain('run_code')
  })

  it('ptcNote=false alone drops only the note, keeping both sections verbatim', async () => {
    const ctx = await runtime()
    installContextCompressionRetrieve(ctx, {}, { ptcNote: false })
    installShallowTools(ctx, { ptcNote: false })
    expect(await ownSections(ctx)).toEqual([RETRIEVE_SECTION, SHALLOW_SECTION])
    expect(descriptions(ctx).noteCount).toBe(0)
  })

  it('default text is byte-for-byte the previous description', async () => {
    const ctx = await runtime()
    installContextCompressionRetrieve(ctx, {})
    installShallowTools(ctx)
    const retrieve = ctx.tools.get(RUNTIME_TOOL_NAMES.RETRIEVE)?.description ?? ''
    expect(retrieve).toBe(
      'Recover exact content from one compacted tool result or TailTrim group using its current-session session:// reference; omit ref and pass query to search the current session\'s compacted originals and get back matching refs with short snippets. '
      + PTC_BINDING_NOTE,
    )
  })
})