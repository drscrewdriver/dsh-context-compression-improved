/**
 * Forced takeover path wiring (plan cci-breakpoint-hot-compression, task_42).
 *
 * One `≥ urgent` call must: prune the surface, re-measure, self-select the range
 * (never the Host's own 16% tail), land it through `compactRegion`, and book the
 * route plus the per-turn counter. The instance is built on the real prototype
 * with a fake `ctx`; only `compactRegion` and the pairing predicates are stubbed
 * because they need a full Host session.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import ImprovedCompactionEngine from '../../../src/compaction.ts'
import {
  DEFAULT_TAKEOVER_CONFIG,
  lastCompactionFor,
  resetDigestRuntime,
  setGlobalTakeoverConfig,
  takeoverRunState,
} from '../../../src/runtime/digest/runtime.ts'

afterEach(() => {
  resetDigestRuntime()
})

/** 16 nodes of 25k = 400k, seqs 1..16 (retain 20k cuts at index 15). */
const NODES = Array.from({ length: 16 }, (_, index) => ({ seq: index + 1, tokens: 25_000 }))
const EVENTS = [
  { seq: 0, type: 'turn/start', data: { turn: 3 } },
  { seq: 1, type: 'user/message', data: { id: 'm1', content: [{ type: 'text', text: 'go' }] } },
]

function forcedEngine() {
  const pruneSession = vi.fn()
  const logger = { info: vi.fn(), warn: vi.fn(), debug: vi.fn() }
  const measure = vi.fn(() => ({ totalTokens: 400_000, nodes: NODES }))
  const ctx = {
    logger,
    tokenMeter: { measure },
    llm: { resolveModelInfo: vi.fn(async () => ({ context: { contextWindow: 1_000_000 } })) },
    get: vi.fn((name: string) => (name === 'toolResultPruner' ? { pruneSession } : undefined)),
  }
  const engine = Object.create(ImprovedCompactionEngine.prototype) as {
    ctx: typeof ctx
    compactIfNeeded: (agent: unknown, trigger: unknown, signal: unknown) => Promise<unknown>
    compactRegion: (start: number, end: number, agent: unknown, signal: unknown) => Promise<unknown>
    delegateToHost: () => Promise<unknown>
    pairingBalancedBefore: () => boolean
    pairingBalancedAfter: () => boolean
  }
  engine.ctx = ctx
  const compactRegion = vi.fn(async () => ({ compactionId: 'takeover' }))
  engine.compactRegion = compactRegion
  engine.delegateToHost = vi.fn(async () => ({ compactionId: 'host' }))
  engine.pairingBalancedBefore = () => true
  engine.pairingBalancedAfter = () => true
  const agent = {
    session: { id: 'sess-takeover', snapshotEvents: () => EVENTS, requestHeader: () => ({ config: { provider: 'p', model: 'm', maxTokens: 1_024 } }) },
    options: {},
  }
  return { engine, agent, pruneSession, compactRegion }
}

describe('compactIfNeeded — forced band wiring', () => {
  it('prunes, re-measures, self-selects and lands through compactRegion', async () => {
    setGlobalTakeoverConfig({ ...DEFAULT_TAKEOVER_CONFIG, enabled: true })
    const { engine, agent, pruneSession, compactRegion } = forcedEngine()
    const result = await engine.compactIfNeeded(agent, 'pressure', new AbortController().signal)
    expect(result).toEqual({ compactionId: 'takeover' })
    expect(pruneSession).toHaveBeenCalledTimes(1)
    // Host selection would end at seq 16; the 20k retain cuts at seq 15 (index 14).
    expect(compactRegion).toHaveBeenCalledTimes(1)
    expect(compactRegion.mock.calls[0]?.slice(0, 2)).toEqual([1, 15])
  })

  it('books the takeover route and the per-turn counter', async () => {
    setGlobalTakeoverConfig({ ...DEFAULT_TAKEOVER_CONFIG, enabled: true })
    const { engine, agent } = forcedEngine()
    await engine.compactIfNeeded(agent, 'pressure', new AbortController().signal)
    const record = lastCompactionFor('sess-takeover')
    expect(record?.route).toBe('takeover-urgent')
    expect(record?.retainTokens).toBe(25_000)
    expect(takeoverRunState('sess-takeover', 3)?.runs).toBe(1)
  })

  it('a second forced call in the same turn is throttled first, then capped', async () => {
    setGlobalTakeoverConfig({ ...DEFAULT_TAKEOVER_CONFIG, enabled: true, maxPerTurn: 1 })
    const { engine, agent, compactRegion } = forcedEngine()
    vi.useFakeTimers()
    try {
      vi.setSystemTime(1_000)
      await engine.compactIfNeeded(agent, 'pressure', new AbortController().signal)
      // Inside the 15s throttle window: refused before the cap is consulted.
      vi.setSystemTime(2_000)
      expect(await engine.compactIfNeeded(agent, 'pressure', new AbortController().signal)).toBeNull()
      expect(lastCompactionFor('sess-takeover')?.reason).toBe('throttled')
      // Past the throttle, the per-turn cap is what refuses now.
      vi.setSystemTime(60_000)
      expect(await engine.compactIfNeeded(agent, 'pressure', new AbortController().signal)).toBeNull()
      expect(lastCompactionFor('sess-takeover')?.reason).toBe('turn-cap')
      expect(compactRegion).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('a selection failure declines instead of landing an unsafe range', async () => {
    setGlobalTakeoverConfig({ ...DEFAULT_TAKEOVER_CONFIG, enabled: true })
    const { engine, agent, compactRegion } = forcedEngine()
    engine.pairingBalancedBefore = () => false
    const result = await engine.compactIfNeeded(agent, 'pressure', new AbortController().signal)
    expect(result).toBeNull()
    expect(compactRegion).not.toHaveBeenCalled()
    expect(lastCompactionFor('sess-takeover')?.reason).toBe('no-safe-range')
  })
})