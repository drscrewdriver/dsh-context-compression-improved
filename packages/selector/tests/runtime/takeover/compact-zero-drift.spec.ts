/**
 * Zero drift when the takeover is off (plan cci-breakpoint-hot-compression,
 * task_43).
 *
 * The promise the setting makes is narrow and testable: with `compactTakeover`
 * off, `compactIfNeeded` reaches the Host implementation exactly once, with the
 * very same arguments, after doing no pricing and no bookkeeping. The instance
 * is built on the real prototype with a fake `ctx`, so the assertion exercises
 * the shipped method rather than a copy.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import ImprovedCompactionEngine from '../../../src/compaction.ts'
import {
  DEFAULT_TAKEOVER_CONFIG,
  lastCompactionFor,
  resetDigestRuntime,
  setGlobalTakeoverConfig,
  takeoverConfigFromSettings,
} from '../../../src/runtime/digest/runtime.ts'

afterEach(() => {
  resetDigestRuntime()
})

function fakeEngine(options: { readonly measure?: () => { totalTokens: number, nodes: { seq: number, tokens: number }[] } } = {}) {
  const logger = { info: vi.fn(), warn: vi.fn(), debug: vi.fn() }
  const measure = vi.fn(options.measure ?? (() => ({ totalTokens: 0, nodes: [] })))
  const ctx = {
    logger,
    tokenMeter: { measure },
    llm: { resolveModelInfo: vi.fn(async () => ({ context: { contextWindow: 1_000_000 } })) },
    get: vi.fn(() => undefined),
  }
  const engine = Object.create(ImprovedCompactionEngine.prototype) as {
    ctx: typeof ctx
    compactIfNeeded: (agent: unknown, trigger: unknown, signal: unknown) => Promise<unknown>
    delegateToHost: (agent: unknown, trigger: unknown, signal: unknown) => Promise<unknown>
  }
  engine.ctx = ctx
  const delegateToHost = vi.fn(async (_agent: unknown, _trigger: unknown, _signal: unknown) => ({ compactionId: 'from-host' }))
  engine.delegateToHost = delegateToHost
  return { engine, delegateToHost, measure, logger }
}

function fakeAgent(_overrides: { readonly totalTokens?: number } = {}) {
  const session = {
    id: 'sess-drift',
    snapshotEvents: () => [],
    requestHeader: () => ({ config: { provider: 'p', model: 'm', maxTokens: 1_024 } }),
  }
  return { session, options: {} }
}

describe('compactIfNeeded — takeover off is byte-identical to today', () => {
  it('delegates exactly once with the identical arguments', async () => {
    setGlobalTakeoverConfig(takeoverConfigFromSettings(undefined))
    const { engine, delegateToHost, measure } = fakeEngine()
    const agent = fakeAgent()
    const signal = new AbortController().signal
    const result = await engine.compactIfNeeded(agent, 'pressure', signal)
    expect(delegateToHost).toHaveBeenCalledTimes(1)
    expect(delegateToHost.mock.calls[0]).toEqual([agent, 'pressure', signal])
    expect(result).toEqual({ compactionId: 'from-host' })
    // No pricing, no route record: the off switch costs nothing.
    expect(measure).not.toHaveBeenCalled()
    expect(lastCompactionFor('sess-drift')).toBeUndefined()
  })

  it('delegates context overflow even when the takeover is on', async () => {
    setGlobalTakeoverConfig({ ...DEFAULT_TAKEOVER_CONFIG, enabled: true })
    const { engine, delegateToHost } = fakeEngine()
    const signal = new AbortController().signal
    await engine.compactIfNeeded(fakeAgent(), 'context-overflow', signal)
    expect(delegateToHost).toHaveBeenCalledTimes(1)
    expect(delegateToHost.mock.calls[0]?.[1]).toBe('context-overflow')
  })
})

describe('compactIfNeeded — takeover on below the band', () => {
  it('returns null without calling the Host and records why', async () => {
    setGlobalTakeoverConfig({ ...DEFAULT_TAKEOVER_CONFIG, enabled: true })
    const { engine, delegateToHost, measure } = fakeEngine({
      measure: () => ({ totalTokens: 100_000, nodes: [{ seq: 1, tokens: 100_000 }] }),
    })
    const result = await engine.compactIfNeeded(fakeAgent(), 'pressure', new AbortController().signal)
    expect(result).toBeNull()
    expect(delegateToHost).not.toHaveBeenCalled()
    expect(measure).toHaveBeenCalledTimes(1)
    expect(lastCompactionFor('sess-drift')?.route).toBe('takeover-deferred')
    expect(lastCompactionFor('sess-drift')?.reason).toBe('below-trigger')
  })

  it('delegates instead of guessing when the window is unknown', async () => {
    setGlobalTakeoverConfig({ ...DEFAULT_TAKEOVER_CONFIG, enabled: true })
    const { engine, delegateToHost } = fakeEngine()
    const agent = { session: { id: 'sess-drift', snapshotEvents: () => [], requestHeader: () => undefined }, options: {} }
    await engine.compactIfNeeded(agent, 'pressure', new AbortController().signal)
    expect(delegateToHost).toHaveBeenCalledTimes(1)
  })
})