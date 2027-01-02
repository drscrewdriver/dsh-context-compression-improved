import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  DATA_DIR_NAME,
  ensureCompressionDataDir,
  legacyCompressionDataDir,
  resolveCompressionDataDir,
} from '../../src/runtime/data-dir.ts'
import { appendCut, readCuts } from '../../src/runtime/cut-index.ts'
import { turnTailIndexPath, readTurnTailDecisions } from '../../src/runtime/turntail-index.ts'
import { segmentTracePath } from '../../src/runtime/denoise/segment-trace.ts'
import { appendDraftToDisk, readDraftsFromDisk, segmentStorePath } from '../../src/runtime/breakpoint/disk-cache.ts'
import { digestStorePath } from '../../src/runtime/digest/store.ts'
import { resolveStatsDbPath } from '../../src/runtime/stats-schema.ts'

let home = ''
const previous = process.env.DSH_HOME

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'cci-datadir-'))
  process.env.DSH_HOME = home
})

afterEach(() => {
  if (previous === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previous
  rmSync(home, { recursive: true, force: true })
})

describe('context-compression data directory', () => {
  it('resolves <dshHome>/dsh-context-compression and ignores blank DSH_HOME', () => {
    expect(resolveCompressionDataDir({ DSH_HOME: home })).toBe(join(home, DATA_DIR_NAME))
    expect(resolveCompressionDataDir({ DSH_HOME: '   ' })).toBe(join(homedir(), '.dsh', DATA_DIR_NAME))
    expect(resolveCompressionDataDir({})).toBe(join(homedir(), '.dsh', DATA_DIR_NAME))
  })

  it('routes every store path and writer under the new root', () => {
    const root = join(home, DATA_DIR_NAME)
    expect(turnTailIndexPath('sid')).toBe(join(root, 'turntail-sid.jsonl'))
    expect(segmentTracePath('sid')).toBe(join(root, 'segments-sid.jsonl'))
    expect(segmentStorePath('sid')).toBe(join(root, 'segments-sid.jsonl'))
    expect(digestStorePath('sid')).toBe(join(root, 'digests-sid.jsonl'))
    expect(resolveStatsDbPath({})).toBe(join(root, 'stats.sqlite'))

    appendCut({ ts: new Date().toISOString(), sessionId: 'sid', strategy: 'small-knife', component: 'fresh', eventSeqs: [1], tokensBefore: 10, tokensAfter: 2, netGain: 8, cacheRecomputeEst: 1, cardRef: 'c', profile: 'balanced' })
    appendDraftToDisk({ sessionId: 'sid', turn: 1, startSeq: 1, endSeq: 2, shadowedSeqs: [1], seqsHash: 'h', anchorsSignature: 'a', text: 't', sourceTokens: 10, retainedTokens: 1, saving: 9, createdAt: 1, shape: 'plain' })
    expect(readCuts('sid')).toHaveLength(1)
    expect(existsSync(join(root, 'cuts-sid.jsonl'))).toBe(true)
    expect(readDraftsFromDisk('sid', 2, 60_000)).toHaveLength(1)
    expect(existsSync(join(home, 'storages'))).toBe(false)
  })

  it('migrates the legacy storages tree once and keeps it readable', () => {
    const root = join(home, DATA_DIR_NAME)
    const legacy = legacyCompressionDataDir()
    mkdirSync(legacy, { recursive: true })
    const entry = { ts: new Date().toISOString(), sessionId: 'sid', strategy: 'small-knife', component: 'sediment', eventSeqs: [1], tokensBefore: 10, tokensAfter: 2, netGain: 8, cacheRecomputeEst: 1, cardRef: 'c', profile: 'balanced' }
    writeFileSync(join(legacy, 'cuts-sid.jsonl'), JSON.stringify(entry) + '\n', 'utf8')
    writeFileSync(join(legacy, 'turntail-sid.jsonl'), JSON.stringify({ sessionId: 'sid', turn: 1, ts: 't' }) + '\n', 'utf8')

    expect(ensureCompressionDataDir()).toBe(root)
    expect(existsSync(legacy)).toBe(false)
    expect(existsSync(join(root, '.migrated-from-storages'))).toBe(true)
    expect(readFileSync(join(root, 'cuts-sid.jsonl'), 'utf8')).toContain('sediment')
    expect(readCuts('sid')).toHaveLength(1)
    expect(readTurnTailDecisions('sid')).toHaveLength(1)

    appendCut({ ts: new Date().toISOString(), sessionId: 'sid2', strategy: 'small-knife', component: 'fresh', eventSeqs: [2], tokensBefore: 10, tokensAfter: 2, netGain: 8, cacheRecomputeEst: 1, cardRef: 'c', profile: 'balanced' })
    expect(existsSync(join(root, 'cuts-sid2.jsonl'))).toBe(true)
    expect(existsSync(legacy)).toBe(false)
  })
})
