/**
 * Per-segment sediment trace (plan cci-forward-task-reference Phase 5).
 *
 * `turntail-<sid>.jsonl` answers "what happened at the seam" but collapses the
 * denoise tier into ONE number (`failedSegments`). That is not enough to answer
 * the question this log exists for: "WHICH segment degraded, and why". Was the
 * auxiliary call absent, did it time out, did the model drop a section, drop a
 * literal, drop a negative fact, or echo the forward board back as history?
 * Those five answers lead to five different fixes and the counter cannot tell
 * them apart.
 *
 * Content-free by construction, same red line as the turn-tail index: only
 * enums, counts, lengths and durations. Never the segment body, never the
 * model's text, never the forward titles. That is what makes it safe to keep a
 * generous cap and to hand the file to a user for debugging.
 *
 * Fire-and-forget: a write failure warns and never blocks the seam.
 *
 * @module runtime/denoise/segment-trace
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** The only verdicts a segment can end on. */
export type SegmentVerdict = 'accepted' | 'mechanical'

/**
 * Why one segment ended where it did (spec §追溯底座 gap 1). Every value maps
 * to a distinct fix, which is the whole point of the enum.
 */
export type SegmentTraceReason =
  /** No auxiliary route resolved: the tier cannot run at all. */
  | 'ask-absent'
  /** The call exceeded its budget (or aborted). */
  | 'timeout'
  /** The model answered with nothing usable. */
  | 'empty'
  /** `【事实】` / `【结论】` missing. */
  | 'invalid-section'
  /** A literal token (path, error string) was dropped. */
  | 'literal-missing'
  /** A negative fact was dropped and the retry did not restore it. */
  | 'negative-missing'
  /** The answer reproduced the forward board (plan §回灌拦截). */
  | 'foreign-echo'
  /** Accepted. */
  | 'accepted'

/** One segment's terminal-state line. */
export interface SegmentTrace {
  readonly ts: string
  readonly sessionId: string
  readonly turn: number
  /** The segment's dedupe key (also the digest store key). */
  readonly key: string
  readonly unitIndex: number
  readonly verdict: SegmentVerdict
  readonly reason: SegmentTraceReason
  readonly ms: number
  /** Was an `upcoming` block actually injected into this prompt? */
  readonly upcomingUsed: boolean
  /** Sizes only — the trace never carries text. */
  readonly promptChars: number
  readonly upcomingChars: number
  readonly factsLines: number
  readonly conclusionsLines: number
  readonly literalCount: number
  readonly retried: boolean
  readonly startSeq: number
  readonly endSeq: number
}

/** What the denoiser emits; the wiring site adds id + timestamp. */
export type SegmentTraceDraft = Omit<SegmentTrace, 'ts' | 'sessionId'>

/** Per-session cap: 4000 lines ≈ a few hundred turns, then the newest half wins. */
export const MAX_SEGMENT_LINES_PER_SESSION = 4000

/** Storage directory resolver (lazy, creates if missing). */
function getStagingDir(): string {
  const dshHome = process.env.DSH_HOME ?? join(process.env.USERPROFILE || process.env.HOME || '', '.dsh')
  return join(dshHome, 'storages', 'dsh-context-compression')
}

/** Absolute path of one session's segment trace. */
export function segmentTracePath(sessionId: string): string {
  return join(getStagingDir(), `segments-${sessionId}.jsonl`)
}

/** Append one segment terminal-state line. Never throws. */
export function appendSegmentTrace(entry: SegmentTrace): void {
  try {
    const dir = getStagingDir()
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    const filePath = segmentTracePath(entry.sessionId)
    appendFileSync(filePath, JSON.stringify(entry) + '\n', { encoding: 'utf8', flag: 'a' })
    enforceLimit(filePath)
  } catch (err) {
    console.warn('[cci-segment-trace] write failed, skipping:', err instanceof Error ? err.message : String(err))
  }
}

/**
 * Read a session's segment trace, newest first.
 * @param sessionId - the owning session.
 * @param opts - `limit` (default 200) and an optional `turn` filter.
 * @returns the parsed lines; malformed lines are skipped, never thrown.
 */
export function readSegmentTraces(
  sessionId: string,
  opts?: { readonly limit?: number, readonly turn?: number },
): SegmentTrace[] {
  const filePath = segmentTracePath(sessionId)
  if (!existsSync(filePath)) return []
  try {
    const lines = readFileSync(filePath, 'utf8').split('\n').filter(Boolean)
    const entries: SegmentTrace[] = []
    for (const line of lines) {
      try {
        const parsed = JSON.parse(line) as SegmentTrace
        if (opts?.turn !== undefined && parsed.turn !== opts.turn) continue
        entries.push(parsed)
      } catch { /* skip malformed */ }
    }
    entries.reverse()
    const limit = opts?.limit ?? 200
    return limit > 0 ? entries.slice(0, limit) : entries
  } catch {
    return []
  }
}

/** Enforce the per-session line cap by keeping the newest half. */
function enforceLimit(filePath: string): void {
  try {
    const lines = readFileSync(filePath, 'utf8').split('\n').filter(Boolean)
    if (lines.length <= MAX_SEGMENT_LINES_PER_SESSION) return
    writeFileSync(filePath, lines.slice(Math.floor(lines.length / 2)).join('\n') + '\n', 'utf8')
  } catch {
    // Truncation failure is non-fatal.
  }
}
