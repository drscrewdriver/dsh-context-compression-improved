/**
 * Per-session digest storage: one JSONL file, one row per turn digest.
 *
 * Chosen over a SQLite table on purpose (plan §四): no schema migration, a
 * corrupt line is skipped instead of poisoning the file, and the 2000-row
 * truncation policy is the same one `turntail-index.jsonl` already uses.
 *
 * @module runtime/digest/store
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { DigestEntry } from './types.ts'

/** Row cap per session file; the newest rows win. */
export const DIGEST_STORE_MAX_LINES = 2_000

/** Resolve the DSH home the same way the rest of the plugin does. */
function dshHome(): string {
  const override = process.env.DSH_HOME
  return override !== undefined && override !== '' ? override : join(homedir(), '.dsh')
}

/** Absolute JSONL path for one session's digests. */
export function digestStorePath(sessionId: string): string {
  // Never let a session id escape the storage directory: strip path separators
  // AND parent-directory sequences before they reach the filesystem.
  const safe = sessionId.replace(/\.{2,}/gu, '_').replace(/[^A-Za-z0-9._-]/gu, '_')
  return join(dshHome(), 'storages', 'dsh-context-compression', `digests-${safe}.jsonl`)
}

/** Aggregate read-out for `/ctx-digest status` and the sidebar. */
export interface DigestStoreStats {
  readonly total: number
  readonly active: number
  readonly archived: number
  readonly activeTokens: number
  readonly failed: number
  readonly turns: readonly number[]
}

function parseLine(line: string): DigestEntry | undefined {
  if (line.trim() === '') return undefined
  try {
    const value = JSON.parse(line) as Partial<DigestEntry>
    if (typeof value.key !== 'string') return undefined
    if (typeof value.turn !== 'number') return undefined
    if (typeof value.text !== 'string') return undefined
    if (!Array.isArray(value.messageIds)) return undefined
    return {
      key: value.key,
      turn: value.turn,
      messageIds: value.messageIds.filter((id): id is string => typeof id === 'string'),
      text: value.text,
      tokens: typeof value.tokens === 'number' ? value.tokens : 0,
      model: typeof value.model === 'string' ? value.model : 'unknown',
      version: typeof value.version === 'number' ? value.version : 1,
      createdAt: typeof value.createdAt === 'number' ? value.createdAt : 0,
      startSeq: typeof value.startSeq === 'number' ? value.startSeq : 0,
      endSeq: typeof value.endSeq === 'number' ? value.endSeq : 0,
      ...(value.consumed === true ? { consumed: true } : {}),
      ...(typeof value.failedChunks === 'number' ? { failedChunks: value.failedChunks } : {}),
    }
  } catch {
    return undefined
  }
}

/** One session's digest index (lazy-loaded, in-memory after first use). */
export class DigestStore {
  private loaded = false
  private readonly byKey = new Map<string, DigestEntry>()
  private readonly byMessageId = new Map<string, string>()
  private lines: DigestEntry[] = []
  private skipped = 0

  constructor(readonly path: string) {}

  /** Read the file once; corrupt rows are skipped, never thrown. */
  load(): void {
    if (this.loaded) return
    this.loaded = true
    if (!existsSync(this.path)) return
    let text: string
    try {
      text = readFileSync(this.path, 'utf8')
    } catch {
      return
    }
    for (const line of text.split('\n')) {
      const entry = parseLine(line)
      if (entry === undefined) continue
      this.index(entry)
    }
  }

  private index(entry: DigestEntry): void {
    const existing = this.byKey.get(entry.key)
    if (existing !== undefined) {
      this.lines = this.lines.filter(row => row.key !== entry.key)
    }
    this.byKey.set(entry.key, entry)
    this.lines.push(entry)
    for (const id of entry.messageIds) this.byMessageId.set(id, entry.key)
    if (entry.consumed === true) {
      for (const id of entry.messageIds) {
        if (this.byMessageId.get(id) === entry.key) this.byMessageId.delete(id)
      }
    }
  }

  /** Active entry covering one message id (consumed rows never hit). */
  entryForMessageId(id: string): DigestEntry | undefined {
    this.load()
    const key = this.byMessageId.get(id)
    if (key === undefined) return undefined
    const entry = this.byKey.get(key)
    return entry === undefined || entry.consumed === true ? undefined : entry
  }

  /** Active entry for an exact id set (the cache-hit path). */
  entryForIds(messageIds: readonly string[]): DigestEntry | undefined {
    this.load()
    for (const entry of this.lines) {
      if (entry.consumed === true) continue
      if (entry.messageIds.length !== messageIds.length) continue
      if (entry.messageIds.every((id, index) => id === messageIds[index])) return entry
    }
    return undefined
  }

  /**
   * Active entries whose EVERY message id lies inside `ids` — i.e. turns a
   * single compaction span absorbed whole. A turn only partly inside the span
   * keeps its digest usable, so partial coverage never archives anything.
   */
  entriesFullyCoveredBy(ids: ReadonlySet<string>): DigestEntry[] {
    this.load()
    return this.lines.filter((entry) => {
      if (entry.consumed === true) return false
      return entry.messageIds.length > 0 && entry.messageIds.every(id => ids.has(id))
    })
  }

  /** Store one digest row (append; truncates the file when it grows past the cap). */
  put(entry: DigestEntry): void {
    this.load()
    mkdirSync(dirname(this.path), { recursive: true })
    appendFileSync(this.path, `${JSON.stringify(entry)}\n`, 'utf8')
    this.index(entry)
    if (this.lines.length > DIGEST_STORE_MAX_LINES) this.rewrite()
  }

  /**
   * Append-only put (plan cci-segment-denoise task_8.1): a summary, once
   * produced, is a FACT. Re-putting the same key is skipped and counted, never
   * overwritten — that is what keeps merge cost linear in the history length
   * (no summary-of-summary, no per-generation decay).
   * @param entry - the row to store.
   * @returns whether the row was written (false = the key already existed).
   */
  putImmutable(entry: DigestEntry): boolean {
    this.load()
    if (this.byKey.has(entry.key)) {
      this.skipped += 1
      return false
    }
    this.put(entry)
    return true
  }

  /** Rows skipped by {@link putImmutable} (append-only proof for status/tests). */
  get skippedPuts(): number { return this.skipped }

  /** Mark every digest covering one of `messageIds` as archived (consumed). */
  markConsumed(messageIds: readonly string[]): number {
    this.load()
    const wanted = new Set(messageIds)
    let changed = 0
    this.lines = this.lines.map((entry) => {
      if (entry.consumed === true) return entry
      if (!entry.messageIds.some(id => wanted.has(id))) return entry
      changed += 1
      return { ...entry, consumed: true }
    })
    if (changed > 0) {
      this.byKey.clear()
      this.byMessageId.clear()
      this.rebuildIndex()
      this.rewrite()
    }
    return changed
  }

  private rebuildIndex(): void {
    const rows = this.lines
    this.lines = []
    for (const entry of rows) this.index(entry)
  }

  private rewrite(): void {
    mkdirSync(dirname(this.path), { recursive: true })
    const kept = this.lines.length > DIGEST_STORE_MAX_LINES
      ? this.lines.slice(this.lines.length - DIGEST_STORE_MAX_LINES)
      : this.lines
    const tmp = `${this.path}.tmp`
    writeFileSync(tmp, kept.map(entry => `${JSON.stringify(entry)}\n`).join(''), 'utf8')
    renameSync(tmp, this.path)
    this.lines = []
    this.byKey.clear()
    this.byMessageId.clear()
    for (const entry of kept) this.index(entry)
  }

  /** Drop this session's whole cache. */
  clear(): void {
    this.loaded = true
    this.lines = []
    this.byKey.clear()
    this.byMessageId.clear()
    mkdirSync(dirname(this.path), { recursive: true })
    writeFileSync(this.path, '', 'utf8')
  }

  /** Counts for status surfaces. */
  stats(): DigestStoreStats {
    this.load()
    const active = this.lines.filter(entry => entry.consumed !== true)
    const archived = this.lines.filter(entry => entry.consumed === true)
    return {
      total: this.lines.length,
      active: active.length,
      archived: archived.length,
      activeTokens: active.reduce((sum, entry) => sum + entry.tokens, 0),
      failed: active.reduce((sum, entry) => sum + (entry.failedChunks ?? 0), 0),
      turns: active.map(entry => entry.turn).sort((a, b) => a - b),
    }
  }
}

const stores = new Map<string, DigestStore>()

/** Process-wide store per session id. */
export function digestStoreFor(sessionId: string): DigestStore {
  const existing = stores.get(sessionId)
  if (existing !== undefined) return existing
  const store = new DigestStore(digestStorePath(sessionId))
  stores.set(sessionId, store)
  return store
}

/** Test seam: forget every in-memory store. */
export function resetDigestStores(): void {
  stores.clear()
}
