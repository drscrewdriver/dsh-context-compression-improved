/**
 * Segment-card draft cache (plan cci-breakpoint-hot-compression, task_13).
 *
 * Precompute writes drafts here; the apply seam reads them back. Redis-shaped
 * on purpose: per-session keys, a TTL, and an LRU bound. The cache holds TEXT
 * ONLY — no event is rewritten by storing or by losing a draft, so an expired,
 * evicted or mismatched draft costs a recompute and nothing else.
 *
 * Invalidation is by CONTENT, not by time alone: a hit requires both
 * `seqsHash` (the covered seqs did not change) and `anchorsSignature` (the
 * breakpoint set did not move). Any mismatch drops the old draft instead of
 * reusing old text over a new range.
 *
 * @module runtime/breakpoint/draft-cache
 */
import { createHash } from 'node:crypto'

export const DEFAULT_SEGMENT_TTL_MS = 1_800_000
export const DEFAULT_SEGMENT_CACHE_MAX = 8

/** One rendered, not-yet-applied segment card. */
export interface SegmentCardDraft {
  readonly sessionId: string
  readonly turn: number
  readonly startSeq: number
  readonly endSeq: number
  /** Surface nodes the card shadows when applied. */
  readonly shadowedSeqs: readonly number[]
  /** sha256 of the covered seqs: the content fingerprint. */
  readonly seqsHash: string
  /** Fingerprint of the breakpoint set the unit was cut against. */
  readonly anchorsSignature: string
  /** Already rendered card text (retrieve pointer included). */
  readonly text: string
  readonly sourceTokens: number
  readonly retainedTokens: number
  readonly saving: number
  readonly createdAt: number
  readonly shape: 'plain'
}

/** What a hit must match besides the covered range. */
export interface DraftQuery {
  readonly sessionId: string
  readonly startSeq: number
  readonly endSeq: number
  readonly seqsHash: string
  readonly anchorsSignature: string
  readonly now: number
}

/** TTL + LRU bounds; both default to the plan's shipped values. */
export interface DraftCacheOptions {
  readonly ttlMs?: number
  readonly max?: number
}

/** The cache surface the seams use. */
export interface DraftCache {
  /** Store (or replace) one draft. Evicts past `max`. */
  store(draft: SegmentCardDraft): void
  /** Read a matching, unexpired draft; a mismatch/expiry drops it. */
  get(query: DraftQuery): SegmentCardDraft | undefined
  /**
   * Every unexpired draft of one session, oldest first. Expired entries are
   * dropped on the way out, so a caller never applies stale text.
   */
  list(sessionId: string, now: number): SegmentCardDraft[]
  /** Drop one draft (it was applied, or the caller decided not to reuse it). */
  remove(sessionId: string, startSeq: number, endSeq: number): void
  /** How many drafts the session holds right now. */
  size(sessionId: string): number
  /** Drop one session, or all of them when omitted. */
  clear(sessionId?: string): void
}

/** Content fingerprint of the covered seqs (sha256, hex). */
export function hashSeqs(seqs: readonly number[]): string {
  return createHash('sha256').update([...seqs].join(',')).digest('hex')
}

/** Fingerprint of the breakpoint set (order-insensitive by construction). */
export function signatureOf(anchors: readonly { readonly seq: number; readonly kind: string }[]): string {
  return createHash('sha256')
    .update([...anchors].sort((a, b) => a.seq - b.seq).map(anchor => `${anchor.kind}:${anchor.seq}`).join(','))
    .digest('hex')
}

/** Draft key inside one session. */
function keyOf(startSeq: number, endSeq: number): string {
  return `${startSeq}-${endSeq}`
}

/** Build the cache. `now` is always passed in so tests can drive a fake clock. */
export function createDraftCache(options: DraftCacheOptions = {}): DraftCache {
  const ttlMs = options.ttlMs ?? DEFAULT_SEGMENT_TTL_MS
  const max = Math.max(1, options.max ?? DEFAULT_SEGMENT_CACHE_MAX)
  const bySession = new Map<string, Map<string, SegmentCardDraft>>()
  const bucket = (sessionId: string): Map<string, SegmentCardDraft> => {
    let map = bySession.get(sessionId)
    if (map === undefined) {
      map = new Map<string, SegmentCardDraft>()
      bySession.set(sessionId, map)
    }
    return map
  }
  return {
    store(draft) {
      const map = bucket(draft.sessionId)
      const key = keyOf(draft.startSeq, draft.endSeq)
      map.delete(key)
      map.set(key, draft)
      while (map.size > max) {
        const oldest = map.keys().next().value
        if (oldest === undefined) break
        map.delete(oldest)
      }
    },
    get(query) {
      const map = bySession.get(query.sessionId)
      if (map === undefined) return undefined
      const key = keyOf(query.startSeq, query.endSeq)
      const draft = map.get(key)
      if (draft === undefined) return undefined
      const stale = draft.seqsHash !== query.seqsHash
        || draft.anchorsSignature !== query.anchorsSignature
        || query.now - draft.createdAt > ttlMs
      if (stale) {
        map.delete(key)
        return undefined
      }
      map.delete(key)
      map.set(key, draft)
      return draft
    },
    list(sessionId, now) {
      const map = bySession.get(sessionId)
      if (map === undefined) return []
      const live: SegmentCardDraft[] = []
      for (const [key, draft] of map) {
        if (now - draft.createdAt > ttlMs) {
          map.delete(key)
          continue
        }
        live.push(draft)
      }
      return live
    },
    remove(sessionId, startSeq, endSeq) {
      bySession.get(sessionId)?.delete(keyOf(startSeq, endSeq))
    },
    size(sessionId) {
      return bySession.get(sessionId)?.size ?? 0
    },
    clear(sessionId) {
      if (sessionId === undefined) bySession.clear()
      else bySession.delete(sessionId)
    },
  }
}