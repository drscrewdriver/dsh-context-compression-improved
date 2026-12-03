/**
 * Sediment quality reader (plan cci-forward-task-reference task_5.6).
 *
 * The two JSONL indexes answer individual questions; this answers the one a
 * maintainer actually asks after a release: "is the semantic tier earning its
 * keep on this session?" It joins the seam-level decisions with the segment-level
 * traces and reports the four numbers that decide that — how much landed, what
 * blocked the rest, how often the board was visible, and how much of the source
 * the cards kept.
 *
 * Pure read, content-free input, so it is safe to expose from a command.
 *
 * @module runtime/sediment-quality
 */
import { readSegmentTraces } from './denoise/segment-trace.ts'
import { readTurnTailDecisions } from './turntail-index.ts'

/** Aggregated reason counters (never an array of raw texts). */
export type ReasonCounts = Record<string, number>

/** One session's sediment quality snapshot. */
export interface QualitySummary {
  readonly sessionId: string
  /** Distinct turns seen across both indexes. */
  readonly turns: number
  /** Cards that actually landed. */
  readonly landed: number
  /** Skip reasons at the seam, with counts. */
  readonly skippedReasons: ReasonCounts
  readonly segments: {
    readonly accepted: number
    readonly mechanical: number
    readonly byReason: ReasonCounts
  }
  readonly forward: {
    /** Decision lines that recorded a forward block at all. */
    readonly observed: number
    /** Lines where the board produced a view (not a skip). */
    readonly used: number
    /** used / observed, 0 when nothing was observed. */
    readonly usageRate: number
    readonly skipReasons: ReasonCounts
  }
  /** mean(tokensAfter / tokensBefore) over landed lines, 0 when none. */
  readonly avgRetainedRatio: number
}

function bump(counts: ReasonCounts, key: string): void {
  counts[key] = (counts[key] ?? 0) + 1
}

/**
 * Summarise one session's sediment behaviour.
 * @param sessionId - the session to read.
 * @param opts - `turns` caps how many decision lines are inspected (default 500).
 * @returns the summary; every counter is 0 for an unseen session.
 */
export function summarizeQuality(
  sessionId: string,
  opts?: { readonly turns?: number },
): QualitySummary {
  const limit = opts?.turns ?? 500
  const decisions = readTurnTailDecisions(sessionId, { limit: 0 })
  const segments = readSegmentTraces(sessionId, { limit: 0 })
  const turnSet = new Set<number>()
  for (const line of decisions) turnSet.add(line.turn)
  for (const line of segments) turnSet.add(line.turn)

  const skippedReasons: ReasonCounts = {}
  let landed = 0
  let retainedSum = 0
  let retainedCount = 0
  let forwardObserved = 0
  let forwardUsed = 0
  const forwardSkipReasons: ReasonCounts = {}
  for (const line of decisions.slice(0, limit)) {
    if (line.decision === 'landed') {
      landed += 1
      if (line.tokensBefore > 0) {
        retainedSum += line.tokensAfter / line.tokensBefore
        retainedCount += 1
      }
    } else {
      bump(skippedReasons, line.reason)
    }
    if (line.forward === undefined) continue
    forwardObserved += 1
    if (line.forward.skipped === undefined) forwardUsed += 1
    else bump(forwardSkipReasons, line.forward.skipped)
  }

  const byReason: ReasonCounts = {}
  let accepted = 0
  let mechanical = 0
  for (const line of segments) {
    bump(byReason, line.reason)
    if (line.verdict === 'accepted') accepted += 1
    else mechanical += 1
  }

  return {
    sessionId,
    turns: turnSet.size,
    landed,
    skippedReasons,
    segments: { accepted, mechanical, byReason },
    forward: {
      observed: forwardObserved,
      used: forwardUsed,
      usageRate: forwardObserved === 0 ? 0 : forwardUsed / forwardObserved,
      skipReasons: forwardSkipReasons,
    },
    avgRetainedRatio: retainedCount === 0 ? 0 : retainedSum / retainedCount,
  }
}
