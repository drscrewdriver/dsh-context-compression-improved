/**
 * Per-turn digest: assembly, pass-through, shrink guard, and the engine seam.
 *
 * These are the plan's hard gates: coverage decides assemble-vs-fallback, a
 * checkpoint is copied VERBATIM (never re-summarized, never counted), and a
 * summary that would not be smaller is never submitted.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import ImprovedCompactionEngine, { assembleCompactionSummary } from '../../src/compaction.ts'
import { assembleDigests, type AssembleInput } from '../../src/runtime/digest/assemble.ts'
import { isPassThrough, setCheckpointPredicate, splitPassThrough } from '../../src/runtime/digest/passthrough.ts'
import { DigestStore } from '../../src/runtime/digest/store.ts'
import { digestConfigFor, resetDigestRuntime, setGlobalDigestConfig, type DigestConfig } from '../../src/runtime/digest/runtime.ts'
import { digestKey, type DigestEntry } from '../../src/runtime/digest/types.ts'

const dirs: string[] = []

function tempStore(): DigestStore {
  const dir = mkdtempSync(join(tmpdir(), 'cci-digest-asm-'))
  dirs.push(dir)
  return new DigestStore(join(dir, 'digests.jsonl'))
}

afterEach(() => {
  resetDigestRuntime()
  setCheckpointPredicate(undefined)
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const BODY = 'x'.repeat(400)

function msg(id: string, role: 'user' | 'assistant' | 'tool' | 'system' = 'user', text = BODY): Record<string, unknown> {
  return { id, role, content: [{ type: 'text', text }], source: { kind: 'human' } }
}

function checkpointMsg(id: string, text = 'PRIOR CHECKPOINT: exact identifiers 0xDEADBEEF kept'): Record<string, unknown> {
  return {
    id,
    role: 'user',
    content: [{ type: 'text', text }],
    source: { kind: 'compact-checkpoint', compactionId: 'cmp-1' },
  }
}

function entry(turn: number, ids: readonly string[], text: string): DigestEntry {
  return {
    key: digestKey(ids),
    turn,
    messageIds: [...ids],
    text,
    tokens: text.length,
    model: 'fake',
    version: 1,
    createdAt: 0,
    startSeq: 0,
    endSeq: ids.length - 1,
  }
}

function input(records: readonly Record<string, unknown>[]): AssembleInput {
  return { messages: records as never }
}

describe('pass-through recognition', () => {
  it('identifies a checkpoint structurally', () => {
    const parts = splitPassThrough([checkpointMsg('p1'), msg('m0'), msg('m1')])
    expect(parts.map(part => part.kind)).toEqual(['passthrough', 'compressible'])
    expect(isPassThrough(checkpointMsg('p9'))).toBe(true)
    expect(isPassThrough(msg('m9'))).toBe(false)
  })

  it('never counts the system head on either side of the ratio', () => {
    const parts = splitPassThrough([msg('s0', 'system', 'sys prompt'), msg('m0')])
    expect(parts[0]?.kind).toBe('system')
    expect(parts[1]?.kind).toBe('compressible')
  })
})

describe('assembly', () => {
  it('assembles when coverage reaches the threshold', () => {
    const store = tempStore()
    store.put(entry(1, ['m0', 'm1'], '- turn 1 summary'))
    const outcome = assembleDigests(input([msg('m0'), msg('m1'), msg('m2')]), { store, coverageMin: 0.6 })
    expect(outcome).not.toBeNull()
    expect(outcome?.coverage).toBeCloseTo(2 / 3, 5)
    expect(outcome?.text).toContain('## turn 1 (seq 0-1)')
    expect(outcome?.text).toContain('- turn 1 summary')
    expect(outcome?.text).toContain('未预摘要')
  })

  it('falls back below the threshold', () => {
    const store = tempStore()
    store.put(entry(1, ['m0'], '- only one of three'))
    expect(assembleDigests(input([msg('m0'), msg('m1'), msg('m2')]), { store, coverageMin: 0.9 })).toBeNull()
  })

  it('copies a checkpoint verbatim and keeps it out of the coverage denominator', () => {
    const store = tempStore()
    store.put(entry(2, ['m0', 'm1'], '- turn 2 summary'))
    const outcome = assembleDigests(
      input([checkpointMsg('p1'), msg('m0'), msg('m1'), msg('m2')]),
      { store, coverageMin: 0.6 },
    )
    expect(outcome).not.toBeNull()
    // 2 of 3 compressible messages covered — the checkpoint would have made it 0.5.
    expect(outcome?.coverage).toBeCloseTo(2 / 3, 5)
    expect(outcome?.passthroughTokens).toBeGreaterThan(0)
    expect(outcome?.text).toContain('PRIOR CHECKPOINT: exact identifiers 0xDEADBEEF kept')
  })

  it('returns null when everything is a checkpoint (nothing compressible)', () => {
    const store = tempStore()
    const outcome = assembleDigests(input([checkpointMsg('p1'), checkpointMsg('p2')]), { store, coverageMin: 0.6 })
    expect(outcome).toBeNull()
  })

  it('never submits a summary that is not smaller than the source', () => {
    const store = tempStore()
    store.put(entry(1, ['m0', 'm1', 'm2'], 'y'.repeat(2_000)))
    expect(assembleDigests(input([msg('m0'), msg('m1'), msg('m2')]), { store, coverageMin: 0.6 })).toBeNull()
  })

  it('appends error lines verbatim', () => {
    const store = tempStore()
    store.put(entry(1, ['m0', 'm1'], '- summary'))
    const errorMsg = msg('m2', 'tool', 'error TS9999: keep me verbatim')
    const outcome = assembleDigests(input([msg('m0'), msg('m1'), errorMsg]), { store, coverageMin: 0.6 })
    expect(outcome?.text).toContain('error TS9999: keep me verbatim')
    expect(outcome?.text).toContain('逐字错误行')
  })
})

describe('compaction engine seam', () => {
  it('overrides exactly the two intended members', () => {
    // `summarize` is the documented Host extension point; `compactIfNeeded` is
    // the second, deliberately added by the global-compaction takeover
    // (plan cci-breakpoint-hot-compression task_41). Every other own property is
    // a private seam and must stay in this allowlist — an accidental override of
    // `compactRegion`/`compactNow` would change the durable path itself.
    const own = Object.getOwnPropertyNames(ImprovedCompactionEngine.prototype).sort()
    expect(own).toEqual([
      'compactIfNeeded',
      'constructor',
      'delegateToHost',
      'emitTakeoverAudit',
      'pairingBalancedAfter',
      'pairingBalancedBefore',
      'prunerService',
      'recordIdleTakeover',
      'resolveTakeover',
      'runTakeover',
      'summarize',
      'summarizeForceLive',
      'takeoverWindow',
    ])
    const inherited = ['compactRegion', 'compactNow']
    for (const name of inherited) {
      expect(Object.hasOwn(ImprovedCompactionEngine.prototype, name)).toBe(false)
    }
  })

  it('returns an UNMARKED summary (no llmStreamCall)', async () => {
    const sessionId = 'session-engine-1'
    const config: DigestConfig = { ...digestConfigFor(sessionId), enabled: true, coverageMin: 0.6 }
    setGlobalDigestConfig(config)
    // The engine reads the process-wide store for the session, so seed it.
    const { digestStoreFor, resetDigestStores } = await import('../../src/runtime/digest/store.ts')
    resetDigestStores()
    digestStoreFor(sessionId).put(entry(1, ['m0', 'm1'], '- assembled body'))
    const result = await assembleCompactionSummary(input([msg('m0'), msg('m1'), msg('m2')]), sessionId, { config })
    expect(result).not.toBeNull()
    expect(Object.hasOwn(result as object, 'llmStreamCall')).toBe(false)
    expect(result?.provider).toBe('dsh-context-compression-improved')
    expect(result?.model).toBe('digest-assembled')
    expect(result?.summary[0]?.type).toBe('text')
    // Fully absorbed turns are archived, so they never hit twice.
    expect(digestStoreFor(sessionId).entryForMessageId('m0')).toBeUndefined()
  })

  it('falls back (null) when the feature is off', async () => {
    const sessionId = 'session-engine-off'
    setGlobalDigestConfig({ ...digestConfigFor(sessionId), enabled: false })
    expect(await assembleCompactionSummary(input([msg('m0')]), sessionId, { config: { ...digestConfigFor(sessionId), enabled: false } }))
      .toBeNull()
  })

  it('force-live bypasses the cache instead of assembling', async () => {
    const sessionId = 'session-engine-live'
    const config: DigestConfig = { ...digestConfigFor(sessionId), enabled: true, coverageMin: 0.6 }
    setGlobalDigestConfig(config)
    const { digestStoreFor, resetDigestStores } = await import('../../src/runtime/digest/store.ts')
    resetDigestStores()
    digestStoreFor(sessionId).put(entry(1, ['m0', 'm1'], '- cached body'))
    const result = await assembleCompactionSummary(input([msg('m0'), msg('m1')]), sessionId, { config, forceLive: true })
    expect(result).toBeNull()
  })
})
