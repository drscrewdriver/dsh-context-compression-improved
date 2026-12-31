/**
 * /ccip verify 验算核心规格:jsonl 原文 × turn/step 索引 × DS token 口径独立
 * 重算,与持久 claims 对账。verdict 语义:no-claims(无落账)/cross-basis
 * (tokenizer 缺席退 chars/4)/match(同口径对上)。运行时活跃指针同文件覆盖。
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import zlib from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { generationLogFilename } from '../../src/runtime/session-file-decode.ts'
vi.mock('dsh-reference-session-collector/lite', async (importOriginal) => {
  const actual = await importOriginal<typeof import('dsh-reference-session-collector/lite')>()
  return {
    ...actual,
    readSessionIndex: liteMock.readSessionIndex,
    readProjectionTotals: liteMock.readProjectionTotals,
  }
})

const liteMock = vi.hoisted(() => ({
  readSessionIndex: vi.fn(),
  readProjectionTotals: vi.fn(),
}))

import {
  formatVerifyReport, readDrsProjectionTotals, resolveDrsIndexDir, verifySessionSavings,
} from '../../src/runtime/savings-verify.ts'
import { getStatsActiveSessionId, noteStatsSessionActive } from '../../src/runtime/stats-sync.ts'
import { closeStatsStore } from '../../src/runtime/stats-db.ts'

const dirs: string[] = []

function tempDir(tag: string): string {
  const dir = mkdtempSync(join(tmpdir(), `cci-verify-${tag}-`))
  dirs.push(dir)
  return dir
}

/** 可解码 v4 会话目录:一条 400 字符 tool/result 被替换成 100 字符 + usage。 */
function writeSessionDir(dshHome: string, sessionId: string): void {
  const dir = join(dshHome, 'sessions', 'proj', sessionId)
  const header = JSON.stringify({ type: 'session', version: 4, id: sessionId, createdAt: 1, cwd: 'proj' })
  const rows = [
    JSON.stringify({ seq: 0, type: 'step/start', time: 1000, data: { turn: 3, step: 1 } }),
    JSON.stringify({ seq: 1, type: 'tool/result', time: 1001, data: { message: { content: [{ type: 'text', text: 'R'.repeat(400) }] } } }),
    JSON.stringify({ seq: 2, type: 'user/message', time: 1002, surfaceOp: { op: 'replace', startSeq: 1, endSeq: 1 }, data: { message: { content: [{ type: 'text', text: 'S'.repeat(100) }] } } }),
    JSON.stringify({ seq: 3, type: 'assistant/message', time: 1003, data: { message: { content: [] }, usage: { inputTokens: 100, outputTokens: 10, cacheReadTokens: 50 } } }),
  ]
  const bytes = zlib.zstdCompressSync(Buffer.from([header, ...rows, ''].join('\n'), 'utf8'))
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, generationLogFilename(4, 'zstd')), bytes)
}

beforeEach(() => {
  liteMock.readSessionIndex.mockReset().mockReturnValue(undefined)
  liteMock.readProjectionTotals.mockReset().mockReturnValue(undefined)
})

afterEach(() => {
  closeStatsStore()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
  vi.restoreAllMocks()
})

describe('savings-verify(/ccip verify 验算核心)', () => {
  it('运行时活跃指针:note → get 幂等', () => {
    expect(getStatsActiveSessionId()).toBeUndefined()
    noteStatsSessionActive('session-abc')
    expect(getStatsActiveSessionId()).toBe('session-abc')
    noteStatsSessionActive('session-def')
    expect(getStatsActiveSessionId()).toBe('session-def')
  })

  it('fixture 重算:索引成对(a=400 字符原文,b=100 替换)、公式口径如实、claims 空判 no-claims', async () => {
    const home = tempDir('fixture')
    process.env['DSH_HOME'] = home
    writeSessionDir(home, 'session-verify-1')
    const statsDb = await import('../../src/runtime/stats-db.ts')
    await statsDb.ensureStatsStore(join(tempDir('db'), 'stats.sqlite'))

    const report = verifySessionSavings({ sessionId: 'session-verify-1' })
    expect(report.sessionId).toBe('session-verify-1')
    expect(report.indexedEvents).toBe(4)
    expect(report.formulaBasis === 'ds-token' || report.formulaBasis === 'chars/4').toBe(true)
    expect(report.pairs).toHaveLength(1)
    const pair = report.pairs[0]!
    expect(pair.turn).toBe(3)
    expect(pair.originalTokens).toBeGreaterThan(pair.replacementTokens)
    expect(pair.gross).toBe(pair.originalTokens - pair.replacementTokens)
    expect(report.formulaGross).toBe(150)
    expect(report.formulaNet).toBe(150)
    expect(report.verdict).toBe('no-claims')
    const lines = formatVerifyReport(report)
    expect(lines[0]).toContain('ccip verify session-verify-1')
    expect(lines.some(line => line.includes('formula('))).toBe(true)
    expect(lines.some(line => line.startsWith('verdict:'))).toBe(true)
    delete process.env['DSH_HOME']
  })

  it('live 清除链(jsonl 兜底臂):替身被后续区间再覆盖 → 先前对 delta 不入 gross,不双计', () => {
    // 链：seq1(R*400=200tk) →seq2 替(S*100=50tk) →seq3 checkpoint 覆盖 [1..2](C*80=40tk)。
    // 旧口径 gross=150+210=360（seq1 被两对重复计费）；live 清除后只计仍面对：250−40=210。
    const home = tempDir('livechain')
    process.env['DSH_HOME'] = home
    const sessionId = 'session-live-1'
    const dir = join(home, 'sessions', 'proj', sessionId)
    const header = JSON.stringify({ type: 'session', version: 4, id: sessionId, createdAt: 1, cwd: 'proj' })
    const rows = [
      JSON.stringify({ seq: 0, type: 'step/start', time: 1000, data: { turn: 1, step: 1 } }),
      JSON.stringify({ seq: 1, type: 'tool/result', time: 1001, data: { message: { content: [{ type: 'text', text: 'R'.repeat(400) }] } } }),
      JSON.stringify({ seq: 2, type: 'user/message', time: 1002, surfaceOp: { op: 'replace', startSeq: 1, endSeq: 1 }, data: { content: [{ type: 'text', text: 'S'.repeat(100) }] } }),
      JSON.stringify({ seq: 3, type: 'user/message', time: 1003, surfaceOp: { op: 'replace', startSeq: 1, endSeq: 2 }, data: { content: [{ type: 'text', text: 'C'.repeat(80) }] } }),
    ]
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, generationLogFilename(4, 'zstd')), zlib.zstdCompressSync(Buffer.from([header, ...rows, ''].join('\n'), 'utf8')))

    const report = verifySessionSavings({ sessionId })
    expect(report.indexSource).toBe('jsonl')
    expect(report.pairs).toHaveLength(2)
    // 双臂视界：checkpoint 摘要挂 data.content 也被计（旧单臂下 b=0）。
    const ckPair = report.pairs.find(p => p.seq === 3)!
    expect(ckPair.originalTokens).toBe(250)
    expect(ckPair.replacementTokens).toBeGreaterThan(0)
    // 只计仍面那对：seq2 被 [1..2] 吸收，其先前 delta 清除。
    expect(report.formulaGross).toBe(250 - ckPair.replacementTokens)
    delete process.env['DSH_HOME']
  })

  it('目标解析:显式 id 不存在 → no-jsonl;缺省且指针缺失 → no-session', async () => {
    const home = tempDir('resolve')
    process.env['DSH_HOME'] = home
    const statsDb = await import('../../src/runtime/stats-db.ts')
    await statsDb.ensureStatsStore(join(tempDir('db'), 'stats.sqlite'))
    expect(verifySessionSavings({ sessionId: 'session-missing' }).verdict).toBe('no-jsonl')
    const fallback = verifySessionSavings()
    expect(['no-session', 'no-jsonl']).toContain(fallback.verdict)
    delete process.env['DSH_HOME']
  })

  it('会话目录不存在时 dshHome 探测不抛错', () => {
    const home = tempDir('empty')
    process.env['DSH_HOME'] = home
    expect(existsSync(home)).toBe(true)
    const report = verifySessionSavings({ sessionId: 'session-none' })
    expect(report.verdict).toBe('no-jsonl')
    delete process.env['DSH_HOME']
  })

  it('DRS 投影只读探针经 ./lite 公开 API 取数:有值如实、缺席 undefined 不冒充(T6.3)', () => {
    // 目录解析仍是 DRSC 公开契约(env > 默认目录),CCI 不再自己拼路径。
    expect(resolveDrsIndexDir({})).toContain('.dsh-reference-session-collector')
    expect(resolveDrsIndexDir({ DSH_REFERENCE_SESSION_COLLECTOR_DIR: '/custom' })).toBe('/custom')

    const totals = {
      grossSaved: 300, recallTokens: 50, net: 250, compressPairs: 1, recallPairs: 1,
      basis: 'ds-token', syncedAt: '2026-10-19 12:00:00',
    }
    liteMock.readProjectionTotals.mockImplementation((sessionId: string) => sessionId === 'session-verify-1' ? totals : undefined)
    expect(readDrsProjectionTotals({ sessionId: 'session-verify-1', indexDir: '/tmp/drs' })).toEqual(totals)
    expect(liteMock.readProjectionTotals).toHaveBeenCalledWith('session-verify-1', { indexDir: '/tmp/drs' })
    expect(readDrsProjectionTotals({ sessionId: 'session-unknown', indexDir: '/tmp/drs' })).toBeUndefined()
    expect(readDrsProjectionTotals({ sessionId: 'session-verify-1' })).toEqual(totals)
    expect(liteMock.readProjectionTotals).toHaveBeenLastCalledWith('session-verify-1', {})

    // verify 报告带 drs 行;缺库(公开 API 返回 undefined)时如实标注 unavailable
    const home = tempDir('drs-report')
    process.env['DSH_HOME'] = home
    writeSessionDir(home, 'session-verify-1')
    const withDrs = verifySessionSavings({ sessionId: 'session-verify-1' })
    expect(withDrs.drs).toEqual(totals)
    expect(formatVerifyReport(withDrs).some(line => line.startsWith('drs(projection): gross='))).toBe(true)
    liteMock.readProjectionTotals.mockReturnValue(undefined)
    const withoutDrs = verifySessionSavings({ sessionId: 'session-verify-1' })
    expect(withoutDrs.drs).toBeUndefined()
    expect(formatVerifyReport(withoutDrs).some(line => line.includes('drs(projection): unavailable'))).toBe(true)
    delete process.env['DSH_HOME']
  })

  it('DRS 为主源:turn/step 结构与 token 量来自公开索引,无 jsonl 也出公式(T6 深接)', () => {
    liteMock.readSessionIndex.mockReturnValue({
      sessionId: 'session-drs-1',
      basis: 'ds-token',
      syncedAt: '2026-10-20 01:00:00',
      maxSeq: 9,
      turnCount: 2,
      segments: 3,
      turns: [
        { turn: 1, steps: 2, tokens: 600, segments: 2 },
        { turn: 2, steps: 1, tokens: 100, segments: 1 },
      ],
      pairs: [
        { seq: 3, startSeq: 1, endSeq: 2, aTokens: 600, bTokens: 120, kind: 'compress', turn: 1, step: 3, live: 1 },
        { seq: 6, startSeq: 5, endSeq: 5, aTokens: 0, bTokens: 100, kind: 'recall', turn: 2, step: 1, live: 1 },
      ],
    })
    const home = tempDir('drs-index-home')
    process.env['DSH_HOME'] = home
    try {
      const report = verifySessionSavings({ sessionId: 'session-drs-1' })
      expect(liteMock.readSessionIndex).toHaveBeenCalledWith('session-drs-1', {})
      expect(report.indexSource).toBe('drs')
      expect(report.turns).toBe(2)
      expect(report.indexedEvents).toBe(3)
      expect(report.formulaGross).toBe(480)
      expect(report.formulaOffsets).toBe(100)
      expect(report.formulaNet).toBe(380)
      expect(report.pairs).toEqual([
        { turn: 1, step: 3, seq: 3, originalTokens: 600, replacementTokens: 120, gross: 480 },
        { turn: 2, step: 1, seq: 6, originalTokens: 0, replacementTokens: 100, gross: -100 },
      ])
      expect(report.turnStructure).toEqual([
        { turn: 1, steps: 2, tokens: 600, segments: 2 },
        { turn: 2, steps: 1, tokens: 100, segments: 1 },
      ])
      expect(report.drs).toMatchObject({ grossSaved: 480, recallTokens: 100, net: 380, basis: 'ds-token' })
      expect(report.verdict).toBe('no-claims')
      const lines = formatVerifyReport(report)
      expect(lines.some(line => line.startsWith('index(drs):'))).toBe(true)
      expect(lines.some(line => line.startsWith('drs turns: t1·600tk·2s'))).toBe(true)
    } finally {
      delete process.env['DSH_HOME']
    }
  })

  it('源码不再直读投影库:无 node:sqlite / projection.db 引用', () => {
    const source = readFileSync(new URL('../../src/runtime/savings-verify.ts', import.meta.url), 'utf8')
    expect(source).not.toContain('node:sqlite')
    expect(source).not.toContain('projection.db')
    expect(source).toContain("from 'dsh-reference-session-collector/lite'")
  })

  it('公开 API 退化:readSessionIndex 返回 undefined 时回落 jsonl 兜底', () => {
    liteMock.readSessionIndex.mockReturnValue(undefined)
    const home = tempDir('fallback')
    process.env['DSH_HOME'] = home
    writeSessionDir(home, 'session-fallback')
    const report = verifySessionSavings({ sessionId: 'session-fallback' })
    expect(report.indexSource).toBe('jsonl')
    expect(report.formulaGross).toBe(150)
    delete process.env['DSH_HOME']
  })
})
