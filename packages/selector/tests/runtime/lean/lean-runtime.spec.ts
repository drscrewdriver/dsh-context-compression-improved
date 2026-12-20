/**
 * Lean runtime ratio band (plan cci-breakpoint-hot-compression, task_62 / spec
 * F2).
 *
 * `leanCompactImmediate=true` is the only immediate (no-restart) lean path: the
 * engine compacts at `ratio × W` on every window instead of the takeover's
 * 350k/400k bands. Three properties matter here — the lean line is the one that
 * fires, a disabled lean tier delegates to the Host, and context overflow always
 * delegates so an overflow recovery never waits for either band.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import ImprovedCompactionEngine from '../../../src/compaction.ts'
import {
  DEFAULT_TAKEOVER_CONFIG,
  lastBandFor,
  lastCompactionFor,
  resetDigestRuntime,
  setGlobalTakeoverConfig,
  takeoverRunState,
} from '../../../src/runtime/digest/runtime.ts'
import { resetLeanViews, resolveLeanView, setGlobalLeanView } from '../../../src/runtime/lean/active.ts'
import { decideLeanTakeover } from '../../../src/runtime/takeover/decide.ts'

afterEach(() => {
  resetDigestRuntime()
  resetLeanViews()
})

/** 16 nodes of 25k = 400k, seqs 1..16. */
const NODES = Array.from({ length: 16 }, (_, index) => ({ seq: index + 1, tokens: 25_000 }))
const EVENTS = [
  { seq: 0, type: 'turn/start', data: { turn: 3 } },
  { seq: 1, type: 'user/message', data: { id: 'm1', content: [{ type: 'text', text: 'go' }] } },
]

/** The savings profile with the immediate ratio band on. */
function leanOn(): void {
  setGlobalLeanView(resolveLeanView({ leanSurface: 'on', leanCompactImmediate: true }, 'balanced'))
}

function engineHarness(totalTokens = 260_000) {
  const pruneSession = vi.fn()
  const ctx = {
    logger: { info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
    tokenMeter: { measure: vi.fn(() => ({ totalTokens, nodes: NODES })) },
    llm: { resolveModelInfo: vi.fn(async () => ({ context: { contextWindow: 1_000_000 } })) },
    get: vi.fn((name: string) => (name === 'toolResultPruner' ? { pruneSession } : undefined)),
  }
  const engine = Object.create(ImprovedCompactionEngine.prototype) as {
    ctx: typeof ctx
    compactIfNeeded: (agent: unknown, trigger: unknown, signal: unknown) => Promise<unknown>
    compactRegion: (start: number, end: number, agent: unknown, signal: unknown) => Promise<unknown>
    delegateToHost: (agent: unknown, trigger: unknown, signal: unknown) => Promise<unknown>
    pairingBalancedBefore: () => boolean
    pairingBalancedAfter: () => boolean
  }
  engine.ctx = ctx
  const compactRegion = vi.fn(async () => ({ compactionId: 'lean' }))
  engine.compactRegion = compactRegion
  engine.delegateToHost = vi.fn(async () => ({ compactionId: 'host' }))
  engine.pairingBalancedBefore = () => true
  engine.pairingBalancedAfter = () => true
  const agent = {
    session: {
      id: 'sess-lean',
      snapshotEvents: () => EVENTS,
      requestHeader: () => ({ config: { provider: 'p', model: 'm', maxTokens: 1_024 } }),
    },
    options: {},
  }
  return { engine, agent, pruneSession, compactRegion }
}

describe('decideLeanTakeover — the ratio band', () => {
  it('1M window at ratio 0.25 fires at 250k, not at the takeover 350k', () => {
    const base = {
      trigger: 'pressure' as const,
      enabled: true,
      window: 1_000_000,
      reservedOutput: 8_192,
      ratio: 0.25,
      headroom: 20_000,
      retainTokens: 20_000,
      now: 1_000,
      runsThisTurn: 0,
      throttleMs: 15_000,
      maxPerTurn: 2,
    }
    const below = decideLeanTakeover({ ...base, measuredTokens: 240_000 })
    expect(below.kind).toBe('idle')
    expect(below.band.trigger).toBe(250_000)
    expect(below.kind === 'idle' ? below.reason : '').toBe('below-trigger')
    const fire = decideLeanTakeover({ ...base, measuredTokens: 260_000 })
    expect(fire.kind).toBe('compact')
    expect(fire.kind === 'compact' ? fire.route : '').toBe('early')
  })

  it('delegates for an unknown window and for context overflow', () => {
    const base = {
      trigger: 'pressure' as const,
      enabled: true,
      ratio: 0.25,
      measuredTokens: 900_000,
      now: 1_000,
      runsThisTurn: 0,
      throttleMs: 15_000,
      maxPerTurn: 2,
    }
    expect(decideLeanTakeover(base).kind).toBe('delegate')
    const overflow = decideLeanTakeover({ ...base, window: 1_000_000, trigger: 'context-overflow' })
    expect(overflow.kind).toBe('delegate')
    expect(overflow.kind === 'delegate' ? overflow.reason : '').toBe('context-overflow')
  })

  it('respects the throttle and the per-turn cap', () => {
    const base = {
      trigger: 'pressure' as const,
      enabled: true,
      window: 1_000_000,
      ratio: 0.25,
      measuredTokens: 300_000,
      now: 20_000,
      runsThisTurn: 0,
      throttleMs: 15_000,
      maxPerTurn: 2,
    }
    const throttled = decideLeanTakeover({ ...base, lastAt: 10_000 })
    const capped = decideLeanTakeover({ ...base, runsThisTurn: 2 })
    expect(throttled.kind === 'idle' ? throttled.reason : '').toBe('throttled')
    expect(capped.kind === 'idle' ? capped.reason : '').toBe('turn-cap')
  })
})

describe('compactIfNeeded — lean runtime branch', () => {
  it('compacts at the lean watermark and books takeover-early', async () => {
    leanOn()
    setGlobalTakeoverConfig({ ...DEFAULT_TAKEOVER_CONFIG, enabled: true })
    const { engine, agent, pruneSession, compactRegion } = engineHarness(260_000)
    const result = await engine.compactIfNeeded(agent, 'pressure', new AbortController().signal)
    expect(result).toEqual({ compactionId: 'lean' })
    expect(pruneSession).toHaveBeenCalledTimes(1)
    expect(compactRegion).toHaveBeenCalledTimes(1)
    const record = lastCompactionFor('sess-lean')
    expect(record?.route).toBe('takeover-early')
    // The lean ceiling is 20k; the cut keeps one whole 25k node, so the node
    // granularity — not the ceiling — decides the real retained tail.
    expect(record?.retainTokens).toBe(25_000)
    // The band line keeps the LEAN watermark, not the takeover 350k/400k.
    const band = lastBandFor('sess-lean')
    expect(band?.trigger).toBe(250_000)
    expect(band?.mode).toBe('absolute')
  })

  it('delegates when the lean tier is off (块四 keeps the wheel)', async () => {
    setGlobalTakeoverConfig({ ...DEFAULT_TAKEOVER_CONFIG, enabled: false })
    const { engine, agent, compactRegion } = engineHarness(260_000)
    const result = await engine.compactIfNeeded(agent, 'pressure', new AbortController().signal)
    expect(result).toEqual({ compactionId: 'host' })
    expect(compactRegion).not.toHaveBeenCalled()
  })

  it('never touches a context-overflow recovery', async () => {
    leanOn()
    setGlobalTakeoverConfig({ ...DEFAULT_TAKEOVER_CONFIG, enabled: true })
    const { engine, agent, compactRegion } = engineHarness(900_000)
    const result = await engine.compactIfNeeded(agent, 'context-overflow', new AbortController().signal)
    expect(result).toEqual({ compactionId: 'host' })
    expect(compactRegion).not.toHaveBeenCalled()
  })

  it('stays idle below the lean watermark instead of calling the Host', async () => {
    leanOn()
    setGlobalTakeoverConfig({ ...DEFAULT_TAKEOVER_CONFIG, enabled: true })
    const { engine, agent, compactRegion } = engineHarness(240_000)
    const result = await engine.compactIfNeeded(agent, 'pressure', new AbortController().signal)
    expect(result).toBeNull()
    expect(compactRegion).not.toHaveBeenCalled()
    expect(takeoverRunState('sess-lean', 3)?.runs ?? 0).toBe(0)
  })
})