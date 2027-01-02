/**
 * Opt-in disk mirror of the segment draft cache (plan
 * cci-breakpoint-hot-compression, task_22).
 *
 * Same shape as the digest store on purpose: one JSONL file per session, one
 * row per draft, a corrupt line is SKIPPED rather than poisoning the file. The
 * mirror is off by default (`segmentDiskCache: false`) because after a restart
 * the turn that produced a draft is usually closed and the draft is already
 * past its TTL — the repository choice only pays when a long turn survives a
 * host restart.
 *
 * Reading is TTL-filtered and deduplicated by range (newest row wins), so a
 * stale mirror can only ever produce FEWER usable drafts, never wrong text over
 * a new range.
 *
 * @module runtime/breakpoint/disk-cache
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { SegmentCardDraft } from './draft-cache.ts'
import { DATA_DIR_NAME, compressionReader, ensureCompressionDataDir, resolveCompressionDshHome } from '../data-dir.ts'

/** Resolve the DSH home the same way the rest of the plugin does. */
export function segmentDshHome(): string {
  return resolveCompressionDshHome()
}

function segmentFileName(sessionId: string): string {
  // Never let a session id escape the storage directory.
  const safe = sessionId.replace(/\.{2,}/gu, '_').replace(/[^A-Za-z0-9._-]/gu, '_')
  return `segments-${safe}.jsonl`
}

/**
 * Absolute JSONL path for one session's segment drafts. Without an explicit
 * DSH home override the plugin data directory (including one-time legacy
 * migration) is used; a custom home maps to `<home>/dsh-context-compression/...`.
 */
export function segmentStorePath(sessionId: string, home?: string): string {
  const file = segmentFileName(sessionId)
  return home === undefined
    ? join(ensureCompressionDataDir(), file)
    : join(home, DATA_DIR_NAME, file)
}

/** Persist one draft; failures are swallowed (the mirror is an optimisation). */
export function appendDraftToDisk(draft: SegmentCardDraft, home?: string): void {
  try {
    const path = segmentStorePath(draft.sessionId, home)
    mkdirSync(dirname(path), { recursive: true })
    appendFileSync(path, `${JSON.stringify(draft)}\n`, 'utf8')
  } catch {
    /* a missing mirror costs a recompute, never correctness */
  }
}

/** One parsed row, or undefined when the line is corrupt/foreign. */
function parseDraftLine(line: string): SegmentCardDraft | undefined {
  if (line.trim() === '') return undefined
  try {
    const value = JSON.parse(line) as Partial<SegmentCardDraft>
    if (typeof value.sessionId !== 'string' || typeof value.turn !== 'number') return undefined
    if (typeof value.startSeq !== 'number' || typeof value.endSeq !== 'number') return undefined
    if (typeof value.text !== 'string' || value.text.trim() === '') return undefined
    if (typeof value.seqsHash !== 'string' || typeof value.anchorsSignature !== 'string') return undefined
    if (!Array.isArray(value.shadowedSeqs)) return undefined
    if (typeof value.sourceTokens !== 'number' || typeof value.retainedTokens !== 'number') return undefined
    if (typeof value.createdAt !== 'number') return undefined
    return {
      sessionId: value.sessionId,
      turn: value.turn,
      startSeq: value.startSeq,
      endSeq: value.endSeq,
      shadowedSeqs: value.shadowedSeqs.filter((seq): seq is number => typeof seq === 'number'),
      seqsHash: value.seqsHash,
      anchorsSignature: value.anchorsSignature,
      text: value.text,
      sourceTokens: value.sourceTokens,
      retainedTokens: value.retainedTokens,
      saving: typeof value.saving === 'number' ? value.saving : value.sourceTokens - value.retainedTokens,
      createdAt: value.createdAt,
      shape: 'plain',
    }
  } catch {
    return undefined
  }
}

/**
 * Read one session's usable drafts.
 *
 * Expired rows are dropped here rather than at the apply seam: a mirror is
 * allowed to be stale, and paying the TTL check once beats carrying dead text
 * through the cache's own hit path.
 *
 * @param sessionId - owning session.
 * @param now - current clock (injected for tests).
 * @param ttlMs - draft lifetime.
 * @param home - DSH home override (tests).
 * @returns newest-first-by-created-at drafts for that session, one per range.
 */
export function readDraftsFromDisk(
  sessionId: string,
  now: number,
  ttlMs: number,
  home?: string,
): SegmentCardDraft[] {
  try {
    const path = home === undefined ? compressionReader(segmentFileName(sessionId)) : segmentStorePath(sessionId, home)
    if (!existsSync(path)) return []
    const raw = readFileSync(path, 'utf8')
    const byRange = new Map<string, SegmentCardDraft>()
    for (const line of raw.split(/\r?\n/u)) {
      const draft = parseDraftLine(line)
      if (draft === undefined) continue
      if (draft.sessionId !== sessionId) continue
      if (now - draft.createdAt > ttlMs) continue
      const key = `${String(draft.startSeq)}-${String(draft.endSeq)}`
      const previous = byRange.get(key)
      if (previous !== undefined && previous.createdAt >= draft.createdAt) continue
      byRange.set(key, draft)
    }
    return [...byRange.values()].sort((left, right) => left.createdAt - right.createdAt)
  } catch {
    return []
  }
}
