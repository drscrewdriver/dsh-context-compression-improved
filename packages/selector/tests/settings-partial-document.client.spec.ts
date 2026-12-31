// @vitest-environment jsdom
/**
 * Regression: a stored settings document that only carries `profile` (the
 * shape shipping 0.27.3 left behind on real machines) used to fail closed all
 * the way through the settings save path:
 *
 *   - the configForms snapshot value was the raw user layer;
 *   - decodeSettings() required `custom` → value stayed undefined;
 *   - after a write the revision moved but `after.value` was still undefined,
 *     so writeAndConfirm threw "Context compression settings were not saved."
 *
 * Absent sections must inherit the shipped defaults (exactly like an absent
 * schema field); present-but-invalid sections must still be rejected.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apply } from '../src/client/index.ts'
import { decodeSettings } from '../src/client/decode.ts'
import { createBridgeScope } from '../src/client/bridge-scope.ts'
import {
  DEFAULT_CUSTOM_COMPRESSION_POLICY,
  DEFAULT_PTC_COMPRESSION_POLICY,
  DEFAULT_SEDIMENT_SETTINGS,
} from '../src/profiles.ts'
import type { CompressionSelectorInjected } from '../src/client/CompressionProfileSelector.tsx'

const PARTIAL = { profile: 'tokenpilot-inspired' } as const

interface FormStub {
  readonly commits: Record<string, unknown>[]
  readonly snapshot: () => Record<string, unknown>
  readonly form: Record<string, unknown>
}

function createPartialFormStub(): FormStub {
  let revision = 1
  let value: Record<string, unknown> = { settings: structuredClone(PARTIAL) as unknown as Record<string, unknown> }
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
        value = { settings: structuredClone(doc) as unknown as Record<string, unknown> }
        revision += 1
        commits.push(structuredClone(doc) as Record<string, unknown>)
        for (const listener of listeners) listener()
        return Promise.resolve(true)
      },
      unset: () => Promise.resolve(false),
    },
  }
}

function bindPartial(): { injected: CompressionSelectorInjected; stub: FormStub } {
  const stub = createPartialFormStub()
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
      addLanguage: () => {},
      register: () => {},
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

afterEach(() => { vi.unstubAllGlobals() })

describe('decodeSettings tolerates a partial stored document', () => {
  it('inherits the default custom/ptcCustom/sediment sections when only profile is stored', () => {
    const decoded = decodeSettings(PARTIAL)
    expect(decoded).toBeDefined()
    expect(decoded!.profile).toBe('tokenpilot-inspired')
    expect(decoded!.custom).toEqual(DEFAULT_CUSTOM_COMPRESSION_POLICY)
    expect(decoded!.ptcCustom).toEqual(DEFAULT_PTC_COMPRESSION_POLICY)
    expect(decoded!.autoCompact).toEqual({ thresholdPercent: 80 })
    expect(decoded!.codeSkeleton).toEqual({ enabled: true })
    expect(decoded!.sediment).toEqual(DEFAULT_SEDIMENT_SETTINGS)
  })

  it('still rejects an invalid profile, invalid present custom and unknown keys', () => {
    expect(decodeSettings({})).toBeUndefined()
    expect(decodeSettings({ profile: 'not-a-profile' })).toBeUndefined()
    expect(decodeSettings({ profile: 'balanced', custom: null })).toBeUndefined()
    // A PRESENT undefined is invalid (own property); only a truly absent
    // section inherits the default — same Object.hasOwn rule as the runtime.
    expect(decodeSettings({ profile: 'balanced', custom: undefined })).toBeUndefined()
    expect(decodeSettings({ profile: 'balanced', ptcCustom: undefined })).toBeUndefined()
    expect(decodeSettings({ profile: 'balanced', custom: { version: 1 }, autoCompact: { thresholdPercent: 91 } })).toBeUndefined()
    expect(decodeSettings({ profile: 'balanced', unexpected: true })).toBeUndefined()
  })
})

describe('settings save on the configForms arm with a partial stored document', () => {
  it('exposes the stored profile and writes a complete document', async () => {
    const { injected, stub } = bindPartial()
    const before = injected.hooks.compression.getSnapshot()
    expect(before.status).toBe('ready')
    expect(before.value?.profile).toBe('tokenpilot-inspired')
    expect(before.value?.custom).toEqual(DEFAULT_CUSTOM_COMPRESSION_POLICY)

    await expect(injected.select('balanced')).resolves.toBeUndefined()
    expect(stub.commits.length).toBe(1)
    const written = stub.commits[0]!
    expect(written['profile']).toBe('balanced')
    expect(written['custom']).toBeDefined()
    expect(written['ptcCustom']).toBeDefined()
    expect(written['autoCompact']).toEqual({ thresholdPercent: 80 })
    expect(written['sediment']).toBeDefined()
    expect(injected.hooks.compression.getSnapshot().value?.profile).toBe('balanced')
  })
})

describe('legacy bridge arm with a partial stored document', () => {
  it('decodes the bridge document and posts a completed document', async () => {
    let revision = 1
    let doc: Record<string, unknown> = { ...PARTIAL }
    const posts: Record<string, unknown>[] = []
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: { method?: string; body?: string }) => {
      if (String(init?.method ?? 'GET').toUpperCase() === 'POST') {
        const payload = JSON.parse(String(init?.['body'])) as { doc: Record<string, unknown> }
        doc = payload.doc
        posts.push(doc)
        revision += 1
        return new Response(JSON.stringify({ ok: true, doc }), { status: 200 })
      }
      return new Response(JSON.stringify({ doc, revision }), { status: 200 })
    }))
    const scope = createBridgeScope()
    const unsubscribe = scope.subscribe(() => {})
    await vi.waitFor(() => { expect(scope.getSnapshot().status).toBe('ready') })
    expect(scope.getSnapshot().value?.profile).toBe('tokenpilot-inspired')
    await expect(scope.set('profile', 'balanced')).resolves.toBe(true)
    expect(posts.length).toBe(1)
    expect(posts[0]!['profile']).toBe('balanced')
    expect(posts[0]!['custom']).toBeDefined()
    unsubscribe()
  })
})
