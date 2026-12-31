import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const liteMock = vi.hoisted(() => ({ readSessionIndex: vi.fn() }))
vi.mock('dsh-reference-session-collector/lite', async (importOriginal) => {
  const actual = await importOriginal<typeof import('dsh-reference-session-collector/lite')>()
  return { ...actual, readSessionIndex: liteMock.readSessionIndex }
})
import { parseContextCompressionSettings, DEFAULT_CONTEXT_COMPRESSION_SETTINGS } from '../../src/runtime/config.ts'
import { SavingsLedger } from '../../src/runtime/savings.ts'
import {
  drsTotalsFragment,
  MONITOR_SUGGEST_PCT,
  observeContextUsage,
  buildMonitorSnapshot,
  estimateSavingsPricing,
  mergeCompositionByComponent,
} from '../../src/runtime/monitor.ts'

/** 每用例独立 sessionId:advisor-state 的覆盖表是模块级,防用例间串扰。 */
let seq = 0
const uniqueSession = (): string => `monitor-spec-${++seq}`

afterEach(() => {
  vi.restoreAllMocks()
})

describe('buildMonitorSnapshot', () => {
  it('savings aggregate plus the intent control block, defaults lossless', () => {
    const snap = buildMonitorSnapshot(undefined, new SavingsLedger())
    expect(snap.gross.exact).toBe(0)
    expect(snap.sessionScope).toBeNull()
  })

  it('session filter scopes the savings rows and the control block', () => {
    const ledger = new SavingsLedger()
    ledger.recordSaving({
      sessionId: 's1',
      component: 'fresh',
      tokensBefore: 10_000,
      tokensAfter: 2_000,
      basis: 'exact-tokenizer',
      sourceSeq: 1,
    })
    const scoped = buildMonitorSnapshot('s1', ledger)
    expect(scoped.sessionScope).toBe('s1')
    expect(scoped.gross.exact).toBe(8_000)
    const other = buildMonitorSnapshot('s2', ledger)
    expect(other.gross.exact).toBe(0)
  })

  it('reuses the ledger verbatim — no second accounting', () => {
    const ledger = new SavingsLedger()
    ledger.recordSaving({
      sessionId: 's1',
      component: 'fresh',
      tokensBefore: 1_000,
      tokensAfter: 100,
      basis: 'exact-tokenizer',
      sourceSeq: 2,
      originalText: 'x\n'.repeat(400),
    })
    const monitor = buildMonitorSnapshot('s1', ledger)
    expect(monitor).toMatchObject(ledger.snapshot('s1'))
  })
})


describe('estimateSavingsPricing (moved from the entry — shared by savings and monitor routes)', () => {
  const snapshot = {
    startedAt: new Date().toISOString(),
    net: { exact: 4_200, estimated: 0 },
    usage: { requests: 3, inputTokens: 1_000, outputTokens: 500, cacheReadTokens: 200, cacheWriteTokens: 100 },
  }

  it('third-party routes fail closed to no pricing', () => {
    const readService = (): unknown => ({ currentSelection: () => ({ provider: 'local-35b', model: 'Qwen3.6-35B-A3B' }) })
    expect(estimateSavingsPricing(readService, snapshot)).toBeUndefined()
  })

  it('official routes carry actual cost and the labeled saved-cost estimate', () => {
    const readService = (): unknown => ({ currentSelection: () => ({ provider: 'deepseek-official', model: 'deepseek-v4-flash' }) })
    const pricing = estimateSavingsPricing(readService, snapshot)
    expect(pricing?.currency).toBe('USD')
    expect(typeof pricing?.actualCost).toBe('string')
    expect(typeof pricing?.estimatedSavedCost).toBe('string')
  })

  it('an empty ledger prices nothing', () => {
    const readService = (): unknown => ({ currentSelection: () => ({ provider: 'deepseek-official', model: 'deepseek-v4-flash' }) })
    expect(estimateSavingsPricing(readService, {
      startedAt: new Date().toISOString(),
      net: { exact: 0, estimated: 0 },
      usage: { requests: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
    })).toBeUndefined()
  })
})


import type { Context } from '@deepseek-ai/cordis'
import { registerMonitorRoute } from '../../src/index.ts'
import { closeStatsStore, ensureStatsStore } from '../../src/runtime/stats-db.ts'

/** Fake webServer: captures exact-path handlers; fake ctx wires direct arrival. */
function mountMonitorRoute(): { handler: (req: unknown, res: unknown) => void } {
  let handler: (req: unknown, res: unknown) => void = () => {}
  const webServer = { register: (def: { path: string, handler: typeof handler }) => { handler = def.handler; return () => undefined } }
  const ctx = {
    get: (name: string) => (name === 'webServer' ? webServer : undefined),
    inject: (deps: string[], cb: (injected: Record<string, unknown>) => void) => cb({ webServer }),
    effect: () => undefined,
  } as unknown as Context
  registerMonitorRoute(ctx)
  return { handler }
}

interface CapturedResponse {
  status: number
  body: Record<string, unknown>
}

function fakeRes(): { res: unknown, captured: CapturedResponse } {
  const captured = {} as CapturedResponse
  const res = {
    writeHead: (status: number) => { captured.status = status },
    end: (body?: string) => { captured.body = JSON.parse(body ?? '{}') as Record<string, unknown> },
  }
  return { res, captured }
}

function fakeReq(url: string, method: string, body?: string): unknown {
  return {
    url,
    method,
    on: (event: string, cb: (chunk?: Buffer) => void) => {
      if (event === 'data' && body !== undefined) cb(Buffer.from(body, 'utf8'))
      if (event === 'end') cb()
    },
  }
}

describe('monitor route (GET snapshot / POST override)', () => {
  const PATH = '/api/dsh-context-compression-improved/monitor'
  const { handler } = mountMonitorRoute()

  it('GET returns ok + savings + context block scoped to the query session', () => {
    const { res, captured } = fakeRes()
    handler(fakeReq(`${PATH}?sessionId=route-s1`, 'GET'), res)
    expect(captured.status).toBe(200)
    expect(captured.body.ok).toBe(true)
    expect(captured.body.sessionScope).toBe('route-s1')
  })

  async function withStatsStore(fn: () => void | Promise<void>): Promise<void> {
    const dir = mkdtempSync(join(tmpdir(), 'cci-monitor-route-'))
    try {
      const store = await ensureStatsStore(join(dir, 'stats.sqlite'))
      expect(store).not.toBeNull()
      await fn()
    } finally {
      closeStatsStore()
      rmSync(dir, { recursive: true, force: true })
    }
  }

  it('有 sidecar:monitor 载荷带 sessionTotals 与 lastDelta,来自 ./lite 公开 readSessionIndex', async () => {
    await withStatsStore(() => {
      liteMock.readSessionIndex.mockReset().mockReturnValue({
        sessionId: 'route-drs',
        basis: 'ds-token',
        syncedAt: '2026-10-20 01:00:00',
        maxSeq: 5,
        turnCount: 1,
        segments: 2,
        turns: [{ turn: 1, steps: 2, tokens: 600, segments: 2 }],
        pairs: [
          { seq: 3, startSeq: 1, endSeq: 2, aTokens: 500, bTokens: 100, kind: 'compress', turn: 1, step: 3, live: 1 },
          { seq: 4, startSeq: 2, endSeq: 2, aTokens: 0, bTokens: 60, kind: 'recall', turn: 1, step: 4, live: 1 },
        ],
      })
      const { res, captured } = fakeRes()
      handler(fakeReq(`${PATH}?sessionId=route-drs`, 'GET'), res)
      expect(liteMock.readSessionIndex).toHaveBeenCalledWith('route-drs')
      expect(captured.status).toBe(200)
      expect(captured.body.ok).toBe(true)
      expect(captured.body.sessionTotals).toEqual({
        gross: { exact: 400, estimated: 0 },
        offsets: { exact: 60, estimated: 0 },
        net: { exact: 340, estimated: 0 },
      })
      expect(captured.body.lastDelta).toEqual({
        saving: { tokens: 400, seq: 3 },
        offset: { tokens: 60, seq: 4 },
      })
    })
  })

  it('无 sidecar:公开 API 返回 undefined 时安全省略 totals,路由仍 200', async () => {
    await withStatsStore(() => {
      liteMock.readSessionIndex.mockReset().mockReturnValue(undefined)
      const { res, captured } = fakeRes()
      handler(fakeReq(`${PATH}?sessionId=route-absent`, 'GET'), res)
      expect(liteMock.readSessionIndex).toHaveBeenCalledWith('route-absent')
      expect(captured.status).toBe(200)
      expect(captured.body.ok).toBe(true)
      expect('sessionTotals' in captured.body).toBe(false)
      expect('lastDelta' in captured.body).toBe(false)
    })
  })

  it('空会话:无会话 id 时不查 sidecar,不抛', async () => {
    await withStatsStore(() => {
      liteMock.readSessionIndex.mockReset()
      const { res, captured } = fakeRes()
      handler(fakeReq(`${PATH}?sessionId=`, 'GET'), res)
      expect(captured.status).toBe(200)
      expect(captured.body.ok).toBe(true)
      expect(liteMock.readSessionIndex).not.toHaveBeenCalled()
      expect('sessionTotals' in captured.body).toBe(false)
    })
  })

  it('读失败:readSessionIndex 抛错被吞并省略 totals,路由仍 200', async () => {
    await withStatsStore(() => {
      liteMock.readSessionIndex.mockReset().mockImplementation(() => { throw new Error('sidecar boom') })
      const { res, captured } = fakeRes()
      handler(fakeReq(`${PATH}?sessionId=route-fail`, 'GET'), res)
      expect(liteMock.readSessionIndex).toHaveBeenCalledWith('route-fail')
      expect(captured.status).toBe(200)
      expect(captured.body.ok).toBe(true)
      expect('sessionTotals' in captured.body).toBe(false)
      expect('lastDelta' in captured.body).toBe(false)
    })
  })

})

describe('monitorPanel settings parsing (schema surface, mirrors intentSummary cases)', () => {
  const base = {
    profile: 'balanced' as const,
    custom: structuredClone(DEFAULT_CONTEXT_COMPRESSION_SETTINGS.custom),
  }

  it('defaults to hidden', () => {
    expect(DEFAULT_CONTEXT_COMPRESSION_SETTINGS.monitorPanel).toEqual({ enabled: false })
  })

  it('absent section inherits the default', () => {
    const parsed = parseContextCompressionSettings({ ...base, autoCompact: { thresholdPercent: 80 } })
    expect(parsed.monitorPanel).toEqual({ enabled: false })
  })

  it('accepts exactly { enabled: boolean }', () => {
    const parsed = parseContextCompressionSettings({ ...base, monitorPanel: { enabled: true } })
    expect(parsed.monitorPanel).toEqual({ enabled: true })
  })

  it('rejects extra keys (present-but-invalid is never silently defaulted)', () => {
    expect(() => parseContextCompressionSettings({
      ...base, monitorPanel: { enabled: true, position: 'left' },
    })).toThrow(/expected exactly "enabled"/)
  })

  it('rejects non-boolean enabled', () => {
    expect(() => parseContextCompressionSettings({
      ...base, monitorPanel: { enabled: 'yes' },
    })).toThrow(/monitorPanel\.enabled must be a boolean/)
  })

  it('rejects non-object section', () => {
    expect(() => parseContextCompressionSettings({ ...base, monitorPanel: 'yes' }))
      .toThrow(/monitorPanel must be a plain object/)
  })
})

describe('context occupancy observation (task_6.2)', () => {
  it('scoped snapshot carries the observed occupancy block', () => {
    const sessionId = uniqueSession()
    observeContextUsage(sessionId, 60_000, 128_000)
    const snap = buildMonitorSnapshot(sessionId, new SavingsLedger())
    expect(snap.context).toEqual({ liveTokens: 60_000, contextWindow: 128_000, pct: 0.469, sessionId })
  })

  it('aggregate snapshot carries the most recently observed session', () => {
    const a = uniqueSession()
    const b = uniqueSession()
    observeContextUsage(a, 10_000, 100_000)
    observeContextUsage(b, 90_000, 100_000)
    const snap = buildMonitorSnapshot(undefined, new SavingsLedger())
    expect(snap.context?.sessionId).toBe(b)
    expect(snap.context?.pct).toBe(0.9)
  })

  it('no observation yet — context block absent', () => {
    const snap = buildMonitorSnapshot(uniqueSession(), new SavingsLedger())
    expect(snap.context).toBeUndefined()
  })

  it('observation cap keeps the newest 64 sessions', () => {
    for (let i = 0; i < 70; i++) observeContextUsage(`cap-${i}`, i, 1000)
    const snap = buildMonitorSnapshot('cap-69', new SavingsLedger())
    expect(snap.context?.sessionId).toBe('cap-69')
  })

  it('empty session id and non-finite tokens are ignored', () => {
    observeContextUsage('', 5, 100)
    observeContextUsage('fin-check', Number.NaN, 100)
    expect(buildMonitorSnapshot('fin-check', new SavingsLedger()).context).toBeUndefined()
  })
})

describe('catastrophic-forgetting suggestion (task: 建议压缩)', () => {
  it('occupancy past the threshold suggests compression', () => {
    const sessionId = uniqueSession()
    observeContextUsage(sessionId, 90_000, 100_000)
    const snap = buildMonitorSnapshot(sessionId, new SavingsLedger())
    expect(snap.suggestion?.suggest).toBe(true)
    expect(snap.suggestion?.thresholdPct).toBe(MONITOR_SUGGEST_PCT)
    expect(snap.suggestion?.occupancyPct).toBe(0.9)
  })

  it('below the threshold stays silent', () => {
    const sessionId = uniqueSession()
    observeContextUsage(sessionId, 50_000, 100_000)
    const snap = buildMonitorSnapshot(sessionId, new SavingsLedger())
    expect(snap.suggestion?.suggest).toBe(false)
  })

  it('threshold sits below the host auto-compact default (提前一档人工干预窗口)', () => {
    expect(MONITOR_SUGGEST_PCT).toBeLessThan(0.8)
  })

  it('unobserved sessions carry no suggestion block', () => {
    expect(buildMonitorSnapshot(uniqueSession(), new SavingsLedger()).suggestion).toBeUndefined()
  })
})

describe('mergeCompositionByComponent (浮窗组成去重合并)', () => {
  it('同路径跨口径合并一行(mixed),跨路径保留,tokens 降序', () => {
    const merged = mergeCompositionByComponent([
      { component: 'projection', basis: 'characters', tokens: 200_000, events: 30 },
      { component: 'fresh', basis: 'exact-tokenizer', tokens: 5_000, events: 2 },
      { component: 'projection', basis: 'exact-tokenizer', tokens: 103_698, events: 8 },
    ])
    expect(merged).toEqual([
      { component: 'projection', basis: 'mixed', tokens: 303_698, events: 38 },
      { component: 'fresh', basis: 'exact-tokenizer', tokens: 5_000, events: 2 },
    ])
  })
  it('空输入 = 空输出;不改动输入数组', () => {
    const input: { component: string; basis: string; tokens: number; events: number }[] = []
    expect(mergeCompositionByComponent(input)).toEqual([])
    const single = [{ component: 'fresh', basis: 'characters', tokens: 1, events: 1 }]
    const out = mergeCompositionByComponent(single)
    expect(out).toHaveLength(1)
    expect(out[0]).not.toBe(single[0])
  })
})

describe('drsTotalsFragment(浮窗三值 DRS 主源,每次全量重导)', () => {
  const index = {
    sessionId: 's1', basis: 'ds-token', syncedAt: 'x', maxSeq: 100, turnCount: 2, segments: 5, turns: [],
    pairs: [
      { seq: 8, startSeq: 1, endSeq: 3, aTokens: 500, bTokens: 100, kind: 'compress' as const, turn: 1, step: 1, live: 1 as const },
      { seq: 20, startSeq: 12, endSeq: 14, aTokens: 300, bTokens: 40, kind: 'compress' as const, turn: 1, step: 2, live: 1 as const },
      { seq: 30, startSeq: 18, endSeq: 18, aTokens: 0, bTokens: 60, kind: 'recall' as const, turn: 2, step: 1, live: 1 as const },
    ],
  }

  it('毛仅压缩对(不含回吐)、抵消仅召回对、净=毛−抵消;ds-token 落 exact 臂', () => {
    const fragment = drsTotalsFragment(index)
    expect(fragment.sessionTotals.gross).toEqual({ exact: 660, estimated: 0 }) // (500−100)+(300−40)
    expect(fragment.sessionTotals.offsets).toEqual({ exact: 60, estimated: 0 })
    expect(fragment.sessionTotals.net).toEqual({ exact: 600, estimated: 0 }) // 有召回 → 净异于毛
    expect(fragment.lastDelta).toEqual({ saving: { tokens: 260, seq: 20 }, offset: { tokens: 60, seq: 30 } })
  })

  it('chars/4 口径落 estimated 臂;零对 → 全零且无 Δ 段(不伪造)', () => {
    const charsIndex = { ...index, basis: 'chars/4', pairs: [] }
    const fragment = drsTotalsFragment(charsIndex)
    expect(fragment.sessionTotals).toEqual({
      gross: { exact: 0, estimated: 0 },
      offsets: { exact: 0, estimated: 0 },
      net: { exact: 0, estimated: 0 },
    })
    expect(fragment.lastDelta).toBeUndefined()
  })
})
