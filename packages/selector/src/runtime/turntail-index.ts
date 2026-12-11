/**
 * Per-session turn-tail decision index (plan turntail-fix, task_4.1, spec A5).
 *
 * Appends one JSON line per turn-tail seam — landed OR skipped-with-reason —
 * to ~/.dsh/storages/dsh-context-compression/turntail-<sessionId>.jsonl.
 * Content-free by construction: counts and token figures only, never text.
 *
 * This is the file that answers "why did nothing happen": the existing audit
 * channel goes to `ctx.logger.info`, and the packaged desktop host pipes the
 * child's stdout to a console that does not exist, so audit lines are lost.
 *
 * Fire-and-forget: a write failure warns and never blocks the seam.
 *
 * @module runtime/turntail-index
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ForwardProvenance } from './forward/forward-plan.ts'

/** One turn-tail decision (landed or skipped, with the reason). */
export interface TurnTailDecision {
  readonly ts: string
  readonly sessionId: string
  readonly turn: number
  readonly mode: 'off' | 'turn-card' | 'tail-trim'
  readonly decision: 'landed' | 'skipped'
  readonly reason: string
  readonly spanSeqs?: readonly [number, number]
  readonly tokensBefore: number
  readonly tokensAfter: number
  readonly errorLinesCount: number
  readonly redundantCount: number
  /** Resolved trigger floor at this seam (null = window unknown → gate shut). */
  readonly floor?: number | null
  /** Live context tokens measured at this seam. */
  readonly liveTokens?: number
  /** contextWindow used by the gate (null = unknown). */
  readonly contextWindow?: number | null
  readonly noise?: {
    readonly hits: number
    readonly tokens: number
    readonly rules: readonly string[]
  }
  /**
   * Denoise tier observation (plan cci-segment-denoise task_6.3). All optional
   * so every line written before the tier existed stays parseable.
   */
  readonly semanticMs?: number
  readonly waitedMs?: number
  readonly failedSegments?: number
  /**
   * Raw turn-end reason at this seam (plan cci-sediment-natural-turn-gate):
   * `completed` for natural endings, otherwise a labelled cause such as
   * `aborted(user)` or `error`. Optional so every older line stays parseable;
   * only the natural-turn gate writes it today.
   */
  readonly turnEndReason?: string
  /**
   * Forward view at this seam (plan cci-forward-task-reference task_5.1):
   * counts and origin only, never the board text. Absent on every line written
   * before this plan, and `readTurnTailDecisions` stays tolerant of that.
   */
  readonly forward?: ForwardProvenance
  /**
   * Which card sections actually landed (plan cci-forward-task-reference). Only
   * present once a card was built, so a skip-only line carries no section list.
   */
  readonly cardSections?: readonly string[]
  /** 1 when the R2 floor branch shaped the protected-user section (metric). */
  readonly protectedUserFloorCards?: number
}

const MAX_LINES_PER_SESSION = 2000

/** Storage directory resolver (lazy, creates if missing). */
function getStagingDir(): string {
  const dshHome = process.env.DSH_HOME ?? join(process.env.USERPROFILE || process.env.HOME || '', '.dsh')
  return join(dshHome, 'storages', 'dsh-context-compression')
}

/** Absolute path of one session's turn-tail index. */
export function turnTailIndexPath(sessionId: string): string {
  return join(getStagingDir(), `turntail-${sessionId}.jsonl`)
}

/** Append one decision line. Never throws. */
export function appendTurnTailDecision(entry: TurnTailDecision): void {
  try {
    const dir = getStagingDir()
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    const filePath = turnTailIndexPath(entry.sessionId)
    // Whole entry, not a whitelist: optional observations (semanticMs,
    // turnEndReason, …) ride through verbatim and old readers ignore them.
    appendFileSync(filePath, JSON.stringify(entry) + '\n', { encoding: 'utf8', flag: 'a' })
    enforceLimit(filePath)
  } catch (err) {
    console.warn('[cci-turntail-index] write failed, skipping:', err instanceof Error ? err.message : String(err))
  }
}

/** Read a session's decisions, most recent first (limit default 20). */
export function readTurnTailDecisions(sessionId: string, opts?: { readonly limit?: number }): TurnTailDecision[] {
  const filePath = turnTailIndexPath(sessionId)
  if (!existsSync(filePath)) return []
  try {
    const lines = readFileSync(filePath, 'utf8').split('\n').filter(Boolean)
    const entries: TurnTailDecision[] = []
    for (const line of lines) {
      try { entries.push(JSON.parse(line) as TurnTailDecision) } catch { /* skip malformed */ }
    }
    entries.reverse()
    const limit = opts?.limit ?? 20
    return limit > 0 ? entries.slice(0, limit) : entries
  } catch {
    return []
  }
}

/** Enforce the per-session line cap by keeping the newest half. */
function enforceLimit(filePath: string): void {
  try {
    const lines = readFileSync(filePath, 'utf8').split('\n').filter(Boolean)
    if (lines.length <= MAX_LINES_PER_SESSION) return
    writeFileSync(filePath, lines.slice(Math.floor(lines.length / 2)).join('\n') + '\n', 'utf8')
  } catch {
    // Truncation failure is non-fatal.
  }
}

/** Exported for tests. */
export { MAX_LINES_PER_SESSION }
