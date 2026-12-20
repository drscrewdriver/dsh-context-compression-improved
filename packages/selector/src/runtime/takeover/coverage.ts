/**
 * Digest coverage over a candidate compaction span (plan
 * cci-breakpoint-hot-compression Phase 5, task_38; spec §四 E3 step 3).
 *
 * The pressure band (`[trigger, urgent)`) only compacts when the span is already
 * mostly covered by per-turn digests: an early takeover with no digests would
 * pay the Host's full live-summarization path at 350k tokens, which is exactly
 * the expensive path the takeover exists to avoid. The forced band (`≥ urgent`)
 * ignores coverage — correctness beats cost there.
 *
 * Pure: callers pass the span and the covered ids in. No session, no store, no
 * clock — the store lookup (`entriesFullyCoveredBy`) happens at the caller.
 *
 * @module runtime/takeover/coverage
 */

/** One surface node of the span being weighed. */
export interface CoverageNode {
  /** Durable log seq of the surface event. */
  readonly seq: number
  /** The `Message.id` this event carries; absent for non-message events. */
  readonly messageId?: string
  /** Priced tokens of this node (the meter's `nodes[].tokens`). */
  readonly tokens: number
}

/** Weighted coverage of one span. */
export interface CoverageReport {
  /** Tokens of nodes whose message id is covered by a whole-turn digest. */
  readonly coveredTokens: number
  /** Tokens of the whole span (message-bearing and not). */
  readonly totalTokens: number
  /** `coveredTokens / totalTokens`, clamped to `[0, 1]`; `0` for an empty span. */
  readonly ratio: number
  /** Distinct message ids inside the span (the store lookup key set). */
  readonly messageIds: readonly string[]
  /** Whether any node carried a message id at all. */
  readonly hasMessages: boolean
}

/** The two fields this module needs from a digest entry. */
export interface CoveredEntryLike {
  readonly messageIds: readonly string[]
}

/**
 * Flatten `store.entriesFullyCoveredBy(ids)` into the covered id set.
 *
 * `entriesFullyCoveredBy` is the contract that only counts a turn when EVERY one
 * of its message ids lies inside the span; this helper only unifies the returned
 * rows so the caller does not loop over them a second time.
 * @param entries - rows returned by `entriesFullyCoveredBy`.
 * @returns every id those rows cover.
 */
export function coveredMessageIds(entries: readonly CoveredEntryLike[]): Set<string> {
  const ids = new Set<string>()
  for (const entry of entries) {
    for (const id of entry.messageIds) ids.add(id)
  }
  return ids
}

/**
 * Weigh one span against the message ids a digest actually covers.
 *
 * Token weight (not id count) is the ratio's unit: a 12k-token turn counts
 * twelve times a 1k one, which is what the cost decision is about.
 * @param span - the candidate span's surface nodes, in surface order.
 * @param covered - ids whose turns a digest covers entirely.
 * @returns the weighted coverage report.
 */
export function measureSpanCoverage(span: readonly CoverageNode[], covered: ReadonlySet<string>): CoverageReport {
  let coveredTokens = 0
  let totalTokens = 0
  const messageIds: string[] = []
  const seen = new Set<string>()
  for (const node of span) {
    const tokens = Number.isFinite(node.tokens) && node.tokens > 0 ? node.tokens : 0
    totalTokens += tokens
    if (node.messageId === undefined || node.messageId === '') continue
    if (!seen.has(node.messageId)) {
      seen.add(node.messageId)
      messageIds.push(node.messageId)
    }
    if (covered.has(node.messageId)) coveredTokens += tokens
  }
  const ratio = totalTokens > 0 ? Math.min(1, coveredTokens / totalTokens) : 0
  return {
    coveredTokens,
    totalTokens,
    ratio,
    messageIds,
    hasMessages: messageIds.length > 0,
  }
}

/**
 * Weighted coverage of a message-id list when only ids are available.
 *
 * The runtime path always has the meter's pricing, so `measureSpanCoverage` is
 * the real one; this exists for the status surface and for spans whose nodes
 * were already reduced to `{ id, tokens }`.
 * @param nodes - id-bearing nodes in surface order.
 * @param covered - ids a digest covers entirely.
 * @returns the weighted coverage report.
 */
export function measureIdCoverage(
  nodes: readonly { readonly messageId?: string, readonly tokens: number }[],
  covered: ReadonlySet<string>,
): CoverageReport {
  return measureSpanCoverage(
    nodes.map((node, index) => (node.messageId === undefined || node.messageId === ''
      ? { seq: index, tokens: node.tokens }
      : { seq: index, messageId: node.messageId, tokens: node.tokens })),
    covered,
  )
}

/**
 * Whether an early (pressure-band) takeover may proceed.
 *
 * Two gates, both must hold: the span carries messages at all (nothing to weigh
 * means the caller must not guess), and weighted coverage reaches `min`.
 * @param report - the coverage report.
 * @param min - `digestCoverageMin` (0.3..1).
 * @returns true when the pressure band may compact this span now.
 */
export function coverageSatisfied(report: CoverageReport, min: number): boolean {
  if (!report.hasMessages) return false
  const floor = Number.isFinite(min) ? Math.min(1, Math.max(0, min)) : 1
  return report.ratio >= floor
}