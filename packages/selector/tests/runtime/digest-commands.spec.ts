/**
 * Per-turn digest: the two command surfaces and the composition row swap.
 *
 * The gates here are behavioural, not cosmetic: `dry` must write nothing, `run`
 * must return before the work starts, `clear` must zero the coverage, and the
 * disabled row must be byte-identical to the Host's own composition.
 */
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  COMPACT_COMMAND_NAME,
  type CompactCommandArgs,
  executeCompactCommand,
  parseCompactCommandArgs,
  registerCompactCommand,
} from '../../src/runtime/compact-command.ts'
import {
  DIGEST_COMMAND_NAME,
  executeDigestCommand,
  parseDigestCommandArgs,
  registerDigestCommand,
} from '../../src/runtime/digest-command.ts'
import { compressionRowsBySpecifier, DIGEST_COMPACTION_ENTRY } from '../../src/preset-overlay.ts'
import { DigestStore } from '../../src/runtime/digest/store.ts'
import {
  isDigestPaused,
  resetDigestRuntime,
  isDigestForceLive,
  type DigestConfig,
} from '../../src/runtime/digest/runtime.ts'
import { collectTurnMessages, type DigestEvent } from '../../src/runtime/digest/ingest.ts'
import { resetDigestScheduler, waitForDigestIdle } from '../../src/runtime/digest/scheduler.ts'
import { digestKey } from '../../src/runtime/digest/types.ts'
import type { Context } from '@deepseek-ai/cordis'

const dirs: string[] = []

function tempStore(): { store: DigestStore, path: string } {
  const dir = mkdtempSync(join(tmpdir(), 'cci-digest-cmd-'))
  dirs.push(dir)
  const path = join(dir, 'digests.jsonl')
  return { store: new DigestStore(path), path }
}

const CONFIG: DigestConfig = {
  enabled: true,
  providerKind: 'aux',
  chunkMaxTokens: 3_500,
  concurrency: 2,
  coverageMin: 0.6,
  budgetMs: 20_000,
}

afterEach(() => {
  resetDigestScheduler()
  resetDigestRuntime()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function buildEvents(): DigestEvent[] {
  const message = (id: string, text: string): Record<string, unknown> => ({
    id, role: 'user', content: [{ type: 'text', text }], source: { kind: 'human' },
  })
  return [
    { seq: 0, type: 'turn/start', data: { turn: 1 } },
    { seq: 1, type: 'user/message', data: message('u1', 'first prompt body that is long enough to meter') },
    { seq: 2, type: 'turn/end', data: { turn: 1, reason: 'submit' } },
    { seq: 3, type: 'turn/start', data: { turn: 2 } },
    { seq: 4, type: 'user/message', data: message('u2', 'second prompt body that is also long enough') },
    { seq: 5, type: 'turn/end', data: { turn: 2, reason: 'submit' } },
  ]
}

describe('/ctx-compact', () => {
  it('owns a ctx- prefixed name (never the host compact)', () => {
    expect(COMPACT_COMMAND_NAME).toBe('ctx-compact')
    expect(COMPACT_COMMAND_NAME).not.toBe('compact')
  })

  it('parses the full subcommand table', () => {
    expect(parseCompactCommandArgs('')).toEqual({ op: 'auto' })
    expect(parseCompactCommandArgs('dry')).toEqual({ op: 'dry' })
    expect(parseCompactCommandArgs('NOW')).toEqual({ op: 'now' })
    expect(parseCompactCommandArgs('auto')).toEqual({ op: 'auto' })
    expect(parseCompactCommandArgs('status')).toEqual({ op: 'status' })
    expect(parseCompactCommandArgs('bogus')).toBeUndefined()
    expect(parseCompactCommandArgs('dry now')).toBeUndefined()
  })

  it('dry writes absolutely nothing', async () => {
    const { store, path } = tempStore()
    const events = buildEvents()
    const reply = await executeCompactCommand({ op: 'dry' } as CompactCommandArgs, {
      sessionId: 's-dry',
      events: () => events,
      lastTurn: () => 2,
      store,
      config: CONFIG,
    })
    expect(reply.kind).toBe('success')
    expect(reply.text).toContain('只演算,未写盘')
    expect(reply.text).toContain('分块')
    expect(existsSync(path)).toBe(false)
    expect(store.stats().total).toBe(0)
    // Zero writes means the manifest/prune ledger saw nothing either.
    expect(collectTurnMessages(events, 2).map(message => message.id)).toEqual(['u2'])
  })

  it('now sets the cache bypass and auto clears it', async () => {
    const { store } = tempStore()
    const deps = {
      sessionId: 's-now',
      events: () => buildEvents(),
      lastTurn: () => 2,
      store,
      config: CONFIG,
      requestCompact: () => 'host compaction requested',
    }
    const reply = await executeCompactCommand({ op: 'now' }, deps)
    expect(reply.text).toBe('host compaction requested')
    expect(isDigestForceLive('s-now')).toBe(true)
    await executeCompactCommand({ op: 'auto' }, deps)
    expect(isDigestForceLive('s-now')).toBe(false)
  })

  it('status reports the last route and the cache split', async () => {
    const { store } = tempStore()
    store.put({
      key: digestKey(['a']), turn: 1, messageIds: ['a'], text: 'body', tokens: 4, model: 'fake',
      version: 1, createdAt: 0, startSeq: 0, endSeq: 0,
    })
    const reply = await executeCompactCommand({ op: 'status' }, {
      sessionId: 's-status',
      events: () => buildEvents(),
      lastTurn: () => 2,
      store,
      config: CONFIG,
      lastRecorded: () => ({ at: 1, route: 'assembled', coverage: 0.75, compressibleSourceTokens: 100, compressibleOutTokens: 20 }),
    })
    expect(reply.text).toContain('last compaction: assembled')
    expect(reply.text).toContain('coverage 75%')
    expect(reply.text).toContain('活跃 1 turns')
  })
})

describe('/ctx-digest', () => {
  it('owns a ctx- prefixed name and parses every subcommand', () => {
    expect(DIGEST_COMMAND_NAME).toBe('ctx-digest')
    expect(parseDigestCommandArgs('')).toEqual({ op: 'status' })
    expect(parseDigestCommandArgs('run')).toEqual({ op: 'run', count: 5 })
    expect(parseDigestCommandArgs('run 2')).toEqual({ op: 'run', count: 2 })
    expect(parseDigestCommandArgs('run 0')).toBeUndefined()
    expect(parseDigestCommandArgs('run 51')).toBeUndefined()
    expect(parseDigestCommandArgs('pause')).toEqual({ op: 'pause' })
    expect(parseDigestCommandArgs('resume')).toEqual({ op: 'resume' })
    expect(parseDigestCommandArgs('clear')).toEqual({ op: 'clear' })
    expect(parseDigestCommandArgs('purge')).toBeUndefined()
  })

  it('run returns immediately and the work lands in the background', async () => {
    const { store } = tempStore()
    const started = Date.now()
    const reply = executeDigestCommand({ op: 'run', count: 2 }, {
      sessionId: 's-run',
      events: () => buildEvents(),
      completedTurns: () => [1, 2],
      store,
      config: CONFIG,
      ask: () => ({ ask: async () => '- bullet', model: 'fake' }),
    })
    expect(reply.kind).toBe('success')
    expect(reply.text).toContain('已入队')
    expect(Date.now() - started).toBeLessThan(100)
    await waitForDigestIdle('s-run')
    expect(store.stats().active).toBeGreaterThan(0)
  })

  it('status numbers come from the durable cache', () => {
    const { store } = tempStore()
    store.put({
      key: digestKey(['x']), turn: 1, messageIds: ['x'], text: 'body body', tokens: 9, model: 'fake',
      version: 1, createdAt: 0, startSeq: 0, endSeq: 0, failedChunks: 1,
    })
    store.put({
      key: digestKey(['y']), turn: 2, messageIds: ['y'], text: 'body', tokens: 4, model: 'fake',
      version: 1, createdAt: 0, startSeq: 0, endSeq: 0, consumed: true,
    })
    const reply = executeDigestCommand({ op: 'status' }, {
      sessionId: 's-status',
      events: () => buildEvents(),
      completedTurns: () => [1, 2],
      store,
      config: CONFIG,
      ask: () => ({ ask: async () => '- bullet', model: 'aux:fake/model' }),
    })
    expect(reply.text).toContain('活跃覆盖: 1/2 turns')
    expect(reply.text).toContain('已预压 9 tok')
    expect(reply.text).toContain('失败块 1')
    expect(reply.text).toContain('已归档(被压缩吸收): 1 turns')
  })

  it('clear zeroes the coverage, pause/resume toggle the queue', () => {
    const { store } = tempStore()
    store.put({
      key: digestKey(['z']), turn: 1, messageIds: ['z'], text: 'body', tokens: 4, model: 'fake',
      version: 1, createdAt: 0, startSeq: 0, endSeq: 0,
    })
    const deps = {
      sessionId: 's-clear',
      events: () => buildEvents(),
      completedTurns: () => [1],
      store,
      config: CONFIG,
      ask: () => ({ model: 'rule-only' }),
    }
    expect(executeDigestCommand({ op: 'clear' }, deps).kind).toBe('success')
    expect(store.stats().active).toBe(0)
    expect(executeDigestCommand({ op: 'pause' }, deps).kind).toBe('success')
    expect(isDigestPaused('s-clear')).toBe(true)
    expect(executeDigestCommand({ op: 'resume' }, deps).kind).toBe('success')
    expect(isDigestPaused('s-clear')).toBe(false)
  })
})

describe('command registration is optional-service safe', () => {
  it('a host without a commands registry mounts nothing and never throws', () => {
    const ctx = { inject: () => undefined } as unknown as Context
    expect(() => registerCompactCommand(ctx)).not.toThrow()
    expect(() => registerDigestCommand(ctx)).not.toThrow()
  })

  /**
   * The desktop profile resolves `@deepseek-ai/dsh-commands` to an empty
   * placeholder directory (the host bundles it), so `import()` rejects there.
   * The brand is a runtime no-op, so a failed import must NOT cost us the
   * command — this is exactly how `/ctx-compact status` went missing.
   */
  it('registers even when the definitionId brand package cannot be imported', async () => {
    const registered: Array<{ name: string, definitionId?: unknown, input?: { hint: string } }> = []
    const ctx = {
      inject: (_deps: readonly string[], run: (scope: unknown) => void) => {
        run({ commands: { register: (definition: { name: string, definitionId?: unknown }) => { registered.push(definition); return () => {} } } })
      },
    } as unknown as Context
    expect(() => registerCompactCommand(ctx)).not.toThrow()
    // The mount is async (dynamic import of the optional brand), so poll instead
    // of assuming one macrotask is enough.
    for (let i = 0; i < 50 && registered.length === 0; i += 1) {
      await new Promise(resolve => setTimeout(resolve, 10))
    }
    expect(registered.map(entry => entry.name)).toContain(COMPACT_COMMAND_NAME)
    // Brand absent → the raw string is still forwarded (never `undefined`).
    expect(registered[0]?.definitionId).toBe('dsh-context-compression-improved/ctx-compact')
  })

  /**
   * The composer's enter column treats a host command WITHOUT `input` as
   * bare-only: `/<name> status` is adjudicated as an ordinary message and the
   * handler never runs. Registering without a hint is what made
   * `/ctx-compact status` silently answer as a bare `/ctx-compact`.
   */
  it('declares an input hint so arguments reach the handler', async () => {
    const registered: Array<{ name: string, input?: { hint: string } }> = []
    const ctx = {
      inject: (_deps: readonly string[], run: (scope: unknown) => void) => {
        run({ commands: { register: (definition: { name: string, input?: { hint: string } }) => { registered.push(definition); return () => {} } } })
      },
    } as unknown as Context
    registerCompactCommand(ctx)
    registerDigestCommand(ctx)
    for (let i = 0; i < 50 && registered.length < 2; i += 1) {
      await new Promise(resolve => setTimeout(resolve, 10))
    }
    const byName = new Map(registered.map(entry => [entry.name, entry]))
    for (const name of [COMPACT_COMMAND_NAME, DIGEST_COMMAND_NAME]) {
      const hint = byName.get(name)?.input?.hint
      expect(typeof hint).toBe('string')
      expect((hint ?? '').trim().length).toBeGreaterThan(0)
    }
    expect(byName.get(COMPACT_COMMAND_NAME)?.input?.hint).toContain('status')
    expect(byName.get(DIGEST_COMMAND_NAME)?.input?.hint).toContain('status')
  })

  it('reports a registry rejection instead of swallowing it', async () => {
    const warnings: string[] = []
    const original = console.warn
    console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')) }
    try {
      const ctx = {
        inject: (_deps: readonly string[], run: (scope: unknown) => void) => {
          run({ commands: { register: () => { throw new TypeError('shape drift') } } })
        },
      } as unknown as Context
      registerCompactCommand(ctx)
      for (let i = 0; i < 50 && warnings.length === 0; i += 1) {
        await new Promise(resolve => setTimeout(resolve, 10))
      }
    } finally {
      console.warn = original
    }
    expect(warnings.some(line => line.includes(COMPACT_COMMAND_NAME))).toBe(true)
  })
})

describe('composition row swap', () => {
  const baseRow = {
    id: 'compaction-basic',
  }

  it('disabled emits the byte-identical host row', () => {
    const rows = compressionRowsBySpecifier(80, false)
    const compaction = rows[0]?.config as Array<Record<string, unknown>>
    const row = compaction.find(entry => entry.id === 'compaction-basic')
    expect(row).toMatchObject(baseRow)
    expect(row?.name).toBe('@deepseek-ai/dsh-compaction-basic')
    expect(JSON.stringify(rows)).not.toContain(DIGEST_COMPACTION_ENTRY)
  })

  it('enabled swaps ONLY the name (id/isolate/config untouched)', () => {
    const off = compressionRowsBySpecifier(80, false)
    const on = compressionRowsBySpecifier(80, true)
    expect(JSON.stringify(off).replace('@deepseek-ai/dsh-compaction-basic', DIGEST_COMPACTION_ENTRY))
      .toBe(JSON.stringify(on))
    const onRow = (on[0]?.config as Array<Record<string, unknown>>).find(entry => entry.id === 'compaction-basic')
    expect(onRow?.name).toBe(DIGEST_COMPACTION_ENTRY)
    expect(onRow?.id).toBe('compaction-basic')
    expect(on[0]?.isolate).toEqual({ compaction: true, toolResultPruner: true })
  })

  it('the shipped files whitelist never adds a css entry', async () => {
    const { readFile } = await import('node:fs/promises')
    const { fileURLToPath } = await import('node:url')
    // 路径必须相对本文件解析：CI 用 pnpm --filter <pkg> test 跑，cwd 是 packages/selector，
    // 而本地习惯在仓根 pnpm test，两种 cwd 下都要指到同一个 package.json。
    const pkgPath = fileURLToPath(new URL('../../package.json', import.meta.url))
    const pkg = JSON.parse(await readFile(pkgPath, 'utf8')) as {
      files?: readonly string[]
      exports?: Record<string, unknown>
    }
    expect((pkg.files ?? []).some(entry => entry.endsWith('.css'))).toBe(false)
    expect(pkg.exports?.['./compaction']).toBeDefined()
  })
})
