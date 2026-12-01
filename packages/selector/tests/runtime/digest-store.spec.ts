/**
 * Per-turn digest: storage, summarization, and the background scheduler.
 *
 * Locks the cache contract (message-id key, corrupt rows skipped, 2000-row cap,
 * `consumed` archival), the failure degradation (a dead chunk becomes a
 * mechanical rule line and the error text survives), and the two scheduling
 * invariants the plan calls out: `turn/end` never waits, and a released session
 * leaves no dangling promise.
 */
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_DIGEST_CONFIG, type DigestConfig } from '../../src/runtime/digest/runtime.ts'
import {
  DigestStore,
  DIGEST_STORE_MAX_LINES,
  digestStorePath,
  resetDigestStores,
} from '../../src/runtime/digest/store.ts'
import { digestTurn } from '../../src/runtime/digest/summarize.ts'
import {
  digestQueueDepth,
  digestSchedulerStats,
  releaseSessionDigests,
  resetDigestScheduler,
  scheduleTurnDigest,
  waitForDigestIdle,
} from '../../src/runtime/digest/scheduler.ts'
import { digestKey, type DigestEntry, type DigestMessage } from '../../src/runtime/digest/types.ts'

const dirs: string[] = []

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'cci-digest-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  resetDigestScheduler()
  resetDigestStores()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function entryFor(turn: number, ids: readonly string[], text = 'body', extra: Partial<DigestEntry> = {}): DigestEntry {
  return {
    key: digestKey(ids),
    turn,
    messageIds: [...ids],
    text,
    tokens: text.length,
    model: 'fake',
    version: 1,
    createdAt: Date.now(),
    startSeq: 0,
    endSeq: ids.length,
    ...extra,
  }
}

function messages(count: number, prefix = 'm'): DigestMessage[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `${prefix}${String(index)}`,
    role: 'user' as const,
    text: `message ${String(index)} body`,
    seq: index,
  }))
}

const CONFIG: DigestConfig = { ...DEFAULT_DIGEST_CONFIG, enabled: true }

describe('digest store', () => {
  it('indexes by key and by message id, and survives a corrupt line', () => {
    const path = join(tempDir(), 'digests.jsonl')
    const store = new DigestStore(path)
    store.put(entryFor(1, ['a', 'b']))
    appendFileSync(path, '{not json\n', 'utf8')
    appendFileSync(path, '{"key":"broken"}\n', 'utf8')
    store.put(entryFor(2, ['c', 'd'], 'second'))

    const reopened = new DigestStore(path)
    expect(reopened.entryForIds(['a', 'b'])?.turn).toBe(1)
    expect(reopened.entryForMessageId('c')?.turn).toBe(2)
    expect(reopened.entryForMessageId('zzz')).toBeUndefined()
    expect(reopened.stats().total).toBe(2)
  })

  it('consumed entries stop hitting and move to the archived column', () => {
    const path = join(tempDir(), 'digests.jsonl')
    const store = new DigestStore(path)
    store.put(entryFor(1, ['a', 'b']))
    store.put(entryFor(2, ['c', 'd']))
    expect(store.markConsumed(['a', 'b'])).toBe(1)
    expect(store.entryForMessageId('a')).toBeUndefined()
    expect(store.entryForIds(['a', 'b'])).toBeUndefined()
    expect(store.entryForMessageId('c')?.turn).toBe(2)
    const stats = store.stats()
    expect(stats.active).toBe(1)
    expect(stats.archived).toBe(1)
    expect(stats.turns).toEqual([2])
    // Durable: a fresh reader sees the same split.
    expect(new DigestStore(path).stats().archived).toBe(1)
  })

  it('archives only turns a span absorbed WHOLE', () => {
    const store = new DigestStore(join(tempDir(), 'digests.jsonl'))
    store.put(entryFor(1, ['a', 'b']))
    store.put(entryFor(2, ['c', 'd']))
    const covered = store.entriesFullyCoveredBy(new Set(['a', 'b', 'c']))
    expect(covered.map(entry => entry.turn)).toEqual([1])
  })

  it('truncates to the newest rows past the cap', () => {
    const path = join(tempDir(), 'digests.jsonl')
    const store = new DigestStore(path)
    for (let index = 0; index < DIGEST_STORE_MAX_LINES + 5; index += 1) {
      store.put(entryFor(index, [`id${String(index)}`]))
    }
    expect(store.stats().total).toBeLessThanOrEqual(DIGEST_STORE_MAX_LINES)
    expect(store.entryForMessageId(`id${String(DIGEST_STORE_MAX_LINES + 4)}`)?.turn)
      .toBe(DIGEST_STORE_MAX_LINES + 4)
    expect(readFileSync(path, 'utf8').trim().split('\n').length).toBeLessThanOrEqual(DIGEST_STORE_MAX_LINES)
  })

  it('stores under the DSH home with a sanitized session id', () => {
    const path = digestStorePath('session/../weird id')
    expect(path).toContain('digests-')
    expect(path).not.toContain('..')
    expect(path.endsWith('.jsonl')).toBe(true)
  })
})

describe('digestTurn', () => {
  const messagesFixture = messages(4)

  it('produces one entry keyed by the id set', async () => {
    const entry = await digestTurn(messagesFixture, {
      turn: 7,
      chunkMaxTokens: 3_500,
      concurrency: 2,
      budgetMs: 5_000,
      model: 'fake',
      ask: async () => '- bullet one',
    })
    expect(entry?.turn).toBe(7)
    expect(entry?.messageIds).toEqual(['m0', 'm1', 'm2', 'm3'])
    expect(entry?.key).toBe(digestKey(['m0', 'm1', 'm2', 'm3']))
    expect(entry?.failedChunks).toBeUndefined()
  })

  it('returns null when no digest path is configured', async () => {
    expect(await digestTurn(messagesFixture, {
      turn: 1, chunkMaxTokens: 1_000, concurrency: 1, budgetMs: 1_000, model: 'none',
    })).toBeNull()
  })

  it('degrades a failing chunk to a rule line without losing error text', async () => {
    const withError: DigestMessage[] = [
      ...messages(2),
      { id: 'err', role: 'tool', text: 'error E1234: boom\nsecond line', seq: 2, toolName: 'bash', isError: true },
    ]
    let calls = 0
    const entry = await digestTurn(withError, {
      turn: 2,
      chunkMaxTokens: 1_000,
      concurrency: 1,
      budgetMs: 5_000,
      model: 'fake',
      ask: async () => {
        calls += 1
        return calls === 1 ? undefined : '- ok'
      },
    })
    expect(calls).toBeGreaterThan(0)
    expect(entry).not.toBeNull()
    expect(entry?.text ?? '').toMatch(/error E1234: boom/u)
  })

  it('honours the whole-turn budget without hanging', async () => {
    const started = Date.now()
    const entry = await digestTurn(messages(2), {
      turn: 3,
      chunkMaxTokens: 1_000,
      concurrency: 1,
      budgetMs: 0,
      chunkTimeoutMs: 50,
      model: 'fake',
      ask: async () => '- never reached',
    })
    expect(Date.now() - started).toBeLessThan(2_000)
    expect(entry?.text ?? '').toMatch(/\[/u)
  })
})

describe('digest scheduler', () => {
  it('queues a turn without waiting on the model', async () => {
    const sessionId = `s-${String(Date.now())}-a`
    const started = Date.now()
    const accepted = scheduleTurnDigest({
      sessionId,
      turn: 1,
      messages: messages(3),
      config: CONFIG,
      model: 'fake',
      ask: async () => {
        await new Promise<void>((resolve) => { setTimeout(resolve, 300) })
        return '- slow bullet'
      },
    })
    expect(accepted).toBe(true)
    // The turn/end seam must not block: the call returns immediately.
    expect(Date.now() - started).toBeLessThan(50)
    expect(digestQueueDepth(sessionId)).toBe(1)
    await waitForDigestIdle(sessionId)
    expect(digestSchedulerStats(sessionId).completed).toBe(1)
  })

  it('never runs the same turn twice and skips a cached id set', async () => {
    const sessionId = `s-${String(Date.now())}-b`
    let calls = 0
    const ask = async (): Promise<string> => {
      calls += 1
      await new Promise<void>((resolve) => { setTimeout(resolve, 20) })
      return '- once'
    }
    const job = {
      sessionId,
      turn: 5,
      messages: messages(2),
      config: CONFIG,
      model: 'fake',
      ask,
    }
    expect(scheduleTurnDigest(job)).toBe(true)
    expect(scheduleTurnDigest(job)).toBe(false)
    await waitForDigestIdle(sessionId)
    expect(calls).toBe(1)
    // Same id set, different turn: the durable cache answers instead.
    expect(scheduleTurnDigest({ ...job, turn: 6 })).toBe(false)
    expect(calls).toBe(1)
  })

  it('a disposed session aborts in-flight work', async () => {
    const sessionId = `s-${String(Date.now())}-c`
    let aborted = false
    scheduleTurnDigest({
      sessionId,
      turn: 1,
      messages: messages(2),
      config: CONFIG,
      model: 'fake',
      ask: async (_prompt, signal) => {
        await new Promise<void>((resolve) => { setTimeout(resolve, 200) })
        aborted = signal.aborted
        return '- late'
      },
    })
    releaseSessionDigests(sessionId)
    await new Promise<void>((resolve) => { setTimeout(resolve, 260) })
    expect(aborted).toBe(true)
    expect(digestQueueDepth(sessionId)).toBe(0)
  })
})
