// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { apply } from '../src/client/index.ts'
import { createBridgeScope } from '../src/client/bridge-scope.ts'
import { applyPathOps } from '../src/client/path-ops.ts'
import type { CompressionSelectorInjected } from '../src/client/CompressionProfileSelector.tsx'
import type { ContextCompressionSettings } from '../src/profiles.ts'
import type { SedimentSettings } from '../src/runtime/types.ts'

/**
 * Red tests for the reported bug「模式选 LLM 优先，点完弹回机械」.
 *
 * Both settings arms used to carry a `mutate` that only understood the
 * `presetOptions` head and returned `false` for anything else. Because the
 * sediment switches write by path (so that saving one knob cannot erase its
 * siblings), `['sediment','mode']` and `['sediment','enabled']` were dropped on
 * the floor on EVERY supported host generation — the revision never moved,
 * `writeAndConfirm` threw, and the control reverted to the stored value.
 */

const DEFAULT_CUSTOM = {
  version: 1,
  unit: 'tokens',
  fresh: { enabled: true, trigger: 4_096, target: 2_048 },
  aggregate: { enabled: true, trigger: 16_384, target: 8_192 },
  history: { enabled: true, trigger: 16_384, keepRecentTurns: 2, keepRecent: 16_384, minReclaim: 8_192 },
  prefixPolicy: 'pressure-break',
} as const satisfies ContextCompressionSettings['custom']

const SEED_SEDIMENT = {
  enabled: true,
  mode: 'mechanical',
  foldMode: 'host',
  tailRoundsKept: 2,
  floorFraction: 0.8,
} as const

function seedDoc(): ContextCompressionSettings {
  return {
    profile: 'balanced',
    custom: structuredClone(DEFAULT_CUSTOM),
    autoCompact: { thresholdPercent: 80 },
    codeSkeleton: { enabled: false },
    sediment: structuredClone(SEED_SEDIMENT) as unknown as SedimentSettings,
    presetOptions: { estimatorMode: 'host', estimatorProvider: 'local-35' },
  }
}

interface FormStub {
  form: Record<string, unknown>
  readonly commits: Record<string, unknown>[]
  readonly snapshot: () => Record<string, unknown>
}

function createFormStub(initial: ContextCompressionSettings, commit = true): FormStub {
  let revision = 1
  let value: Record<string, unknown> = { settings: structuredClone(initial) as unknown as Record<string, unknown> }
  const commits: Record<string, unknown>[] = []
  const listeners = new Set<() => void>()
  return {
    commits,
    snapshot: () => structuredClone(value.settings as Record<string, unknown>),
    form: {
      getSnapshot: () => ({
        status: 'ready' as const, value, revision, writable: true,
        base: undefined, user: undefined, mode: 'host' as const,
      }),
      subscribe: (listener: () => void) => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
      set: (_field: string, doc: unknown) => {
        if (!commit) return Promise.resolve(false)
        value = { settings: structuredClone(doc) as unknown as Record<string, unknown> }
        revision += 1
        commits.push(structuredClone(doc) as Record<string, unknown>)
        for (const listener of listeners) listener()
        return Promise.resolve(true)
      },
      unset: () => Promise.resolve(false),
    },
  } as FormStub & { form: Record<string, unknown> }
}

function bindInjected(commit = true): { injected: CompressionSelectorInjected; stub: FormStub } {
  const stub = createFormStub(seedDoc(), commit)
  let options: Record<string, unknown> | undefined
  const ctx = {
    slots: {
      inject: (_slot: string, factory: () => (() => void) | Generator<() => void>) => {
        const result = factory()
        return typeof result === 'function' ? result : () => {}
      },
      register: (registerOptions: Record<string, unknown>) => {
        if (registerOptions.name === 'settings.section') options = registerOptions
        return () => {}
      },
    },
    locale: {
      bind: () => (key: string) => key,
      register: () => {},
      addLanguage: () => {},
    },
    configForms: { get: () => (stub.form as unknown as { getSnapshot(): unknown }) },
    inject: (services: string[], cb: (service: unknown) => void) => {
      if (services.includes('configForms')) cb(ctx.configForms)
    },
  }
  apply(ctx as never)
  if (options === undefined) throw new Error('the settings card never registered')
  return { injected: (options['inject'] as () => CompressionSelectorInjected)(), stub }
}

const sedimentOf = (doc: Record<string, unknown>): Record<string, unknown> =>
  doc['sediment'] as Record<string, unknown>

describe('sediment writes on the configForms arm (0.1.7+)', () => {
  it('saves the narrative mode and keeps every sibling knob', async () => {
    const { injected, stub } = bindInjected()
    await injected.saveSedimentMode('llm-first')
    expect(stub.commits.length).toBe(1)
    const sediment = sedimentOf(stub.snapshot())
    expect(sediment['mode']).toBe('llm-first')
    expect(sediment['foldMode']).toBe('host')
    expect(sediment['tailRoundsKept']).toBe(2)
    expect(sediment['floorFraction']).toBe(0.8)
    expect(sediment['enabled']).toBe(true)
  })

  it('saves the switch and keeps the stored mode', async () => {
    const { injected, stub } = bindInjected()
    await injected.saveSedimentMode('llm-first')
    await injected.saveSediment(false)
    const sediment = sedimentOf(stub.snapshot())
    expect(sediment['enabled']).toBe(false)
    expect(sediment['mode']).toBe('llm-first')
    expect(sediment['foldMode']).toBe('host')
    expect(stub.commits.length).toBe(2)
  })

  it('saves the forward switch without erasing its siblings', async () => {
    const { injected, stub } = bindInjected()
    await injected.saveForward(false)
    expect(stub.commits.length).toBe(1)
    const sediment = sedimentOf(stub.snapshot())
    expect(sediment['forwardEnabled']).toBe(false)
    expect(sediment['mode']).toBe('mechanical')
    expect(sediment['foldMode']).toBe('host')
    expect(sediment['tailRoundsKept']).toBe(2)
    expect(sediment['floorFraction']).toBe(0.8)
    expect(sediment['enabled']).toBe(true)
  })

  it('leaves the presetOptions head exactly as capable as before', async () => {    const { injected, stub } = bindInjected()
    await injected.savePresetOptions({ estimatorModel: 'Qwen3.6-35B-A3B' })
    const preset = stub.snapshot()['presetOptions'] as Record<string, unknown>
    expect(preset['estimatorModel']).toBe('Qwen3.6-35B-A3B')
    expect(preset['estimatorMode']).toBe('host')
    expect(preset['estimatorProvider']).toBe('local-35')
    // The other head is untouched by a presetOptions write.
    expect(sedimentOf(stub.snapshot())['mode']).toBe('mechanical')
  })

  it('still reports a save the Host refused to commit', async () => {
    const { injected } = bindInjected(false)
    await expect(injected.saveSedimentMode('llm-first')).rejects.toThrow(/were not saved/)
  })
})

describe('sediment writes on the legacy bridge arm', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  function stubBridge(initial: ContextCompressionSettings): { posts: Record<string, unknown>[] } {
    let revision = 1
    let doc = structuredClone(initial) as unknown as Record<string, unknown>
    const posts: Record<string, unknown>[] = []
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: { method?: string, body?: string }) => {
      if (String(init?.method ?? 'GET').toUpperCase() === 'POST') {
        const payload = JSON.parse(String(init?.['body'])) as { doc: Record<string, unknown> }
        doc = payload.doc
        posts.push(doc)
        revision += 1
        return new Response(JSON.stringify({ ok: true, doc }), { status: 200 })
      }
      return new Response(JSON.stringify({ doc, revision }), { status: 200 })
    }))
    return { posts }
  }

  it('writes the sediment path into the posted document', async () => {
    const { posts } = stubBridge(seedDoc())
    const scope = createBridgeScope()
    const unsubscribe = scope.subscribe(() => {})
    await vi.waitFor(() => { expect(scope.getSnapshot().status).toBe('ready') })
    await expect(scope.mutate!([{ path: ['sediment', 'mode'], op: 'set', value: 'llm-first' }]))
      .resolves.toBe(true)
    expect(posts.length).toBe(1)
    const sediment = sedimentOf(posts[0]!)
    expect(sediment['mode']).toBe('llm-first')
    expect(sediment['foldMode']).toBe('host')
    expect(sediment['tailRoundsKept']).toBe(2)
    unsubscribe()
  })

  it('still refuses an op that would overwrite a scalar with an object', async () => {
    const { posts } = stubBridge(seedDoc())
    const scope = createBridgeScope()
    const unsubscribe = scope.subscribe(() => {})
    await vi.waitFor(() => { expect(scope.getSnapshot().status).toBe('ready') })
    await expect(scope.mutate!([{ path: ['autoCompact', 'thresholdPercent', 'nested'], op: 'set', value: 1 }]))
      .resolves.toBe(false)
    expect(posts.length).toBe(0)
    unsubscribe()
  })
})

describe('applyPathOps (shared by both arms)', () => {
  it('creates missing intermediate sections instead of dropping the write', () => {
    const doc = { profile: 'balanced' }
    const next = applyPathOps(doc, [{ path: ['sediment', 'mode'], op: 'set', value: 'llm-first' }])
    expect(next).toEqual({ profile: 'balanced', sediment: { mode: 'llm-first' } })
    expect(doc).toEqual({ profile: 'balanced' })
  })

  it('reaches deeper than two segments', () => {
    const next = applyPathOps({ a: { b: { c: 1, d: 2 } } }, [{ path: ['a', 'b', 'c'], op: 'set', value: 9 }])
    expect(next).toEqual({ a: { b: { c: 9, d: 2 } } })
  })

  it('unsets one leaf and keeps its siblings', () => {
    const next = applyPathOps({ presetOptions: { estimatorMode: 'host', estimatorApiKey: 'sk' } },
      [{ path: ['presetOptions', 'estimatorApiKey'], op: 'unset' }])
    expect(next).toEqual({ presetOptions: { estimatorMode: 'host' } })
  })

  it('fails closed on malformed paths and unknown ops', () => {
    expect(applyPathOps({}, [{ path: [], op: 'set', value: 1 }])).toBeUndefined()
    expect(applyPathOps({}, [{ path: ['a', ''], op: 'set', value: 1 }])).toBeUndefined()
    expect(applyPathOps({}, [{ path: ['a'], op: 'merge', value: 1 }])).toBeUndefined()
    expect(applyPathOps({ a: 1 }, [{ path: ['a', 'b'], op: 'set', value: 1 }])).toBeUndefined()
  })

  it('applies every op of a batch or none of it', () => {
    const doc = { a: 1, b: { c: 2 } }
    expect(applyPathOps(doc, [
      { path: ['a'], op: 'set', value: 5 },
      { path: ['b', 'c', 'd'], op: 'set', value: 6 },
    ])).toBeUndefined()
    expect(doc).toEqual({ a: 1, b: { c: 2 } })
  })
})
