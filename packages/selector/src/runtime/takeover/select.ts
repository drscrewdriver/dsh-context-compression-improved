/**
 * Self-selected compaction range (plan cci-breakpoint-hot-compression Phase 5,
 * task_40; spec §四 E4).
 *
 * Two layers, in this order:
 *
 *   1. **The Host's own selection** (`@deepseek-ai/dsh-compaction-basic`
 *      `lib/index.js:410-433`): walk the priced surface from the tail until the
 *      retained budget is reached, never start at a `system/message` head, and
 *      slide the cut left until no tool-call/result pair is split.
 *   2. **A natural-boundary snap** (`compactBoundarySnap='natural'`): move the
 *      cut to a breakpoint/turn/card boundary inside a `±25%` band of the
 *      retained tail. Keeping slightly more wins ties — the verbatim tail is the
 *      part the model actually reasons over.
 *
 * Whatever the layer, a candidate must satisfy BOTH pairing predicates before
 * it is returned: a split call/result pair is worse than a mid-sentence cut.
 *
 * Pure: sessions enter as `nodes` plus two predicates.
 *
 * @module runtime/takeover/select
 */

/** One priced surface node (the conversation meter's `nodes` shape). */
export interface PricedSurfaceNode {
  readonly seq: number
  readonly tokens: number
}

/** Snap strength (`compactBoundarySnap`). */
export type BoundarySnapMode = 'natural' | 'round' | 'off'

export interface SelectRangeInput {
  /** Priced surface nodes in surface order (the meter's node list). */
  readonly nodes: readonly PricedSurfaceNode[]
  /** Whether surface node 0 is a `system/message` (it never enters the range). */
  readonly systemHead: boolean
  /** Retained tail budget; defaults to the shipped 20000. */
  readonly retainTokens?: number
  /** `toolPairingBalancedBefore(seq)`: the cut before `seq` splits no pair. */
  readonly balancedBefore: (seq: number) => boolean
  /** `toolPairingBalancedAfter(seq)`: the cut after `seq` splits no pair. */
  readonly balancedAfter: (seq: number) => boolean
  /** Snap mode; defaults to `natural`. */
  readonly snap?: BoundarySnapMode
  /** Candidate boundary seqs (`collectCompactBoundaries` output, ascending). */
  readonly candidates?: readonly number[]
  /** Half-width of the retained-tail band (0.25 = ±25%). */
  readonly snapBandRatio?: number
}

/** The selected inclusive range. */
export interface CompactRange {
  /** Inclusive first surface seq to compact. */
  readonly start: number
  /** Inclusive last surface seq to compact. */
  readonly end: number
  /** Tokens the cut leaves verbatim (the real retained budget). */
  readonly retainTokens: number
  /** Which way the snap moved the Host's balanced position. */
  readonly snapped: 'none' | 'more' | 'less'
  /** Stable machine-readable why, for the audit row. */
  readonly reason: string
}

/** Default retained tail (`compactRetainTokens`). */
export const SELECT_DEFAULT_RETAIN = 20_000

/** Default snap half-width (spec E4: `±25%` of the retained tail). */
export const SELECT_SNAP_BAND = 0.25

/**
 * Select the inclusive range to compact, or `null` when nothing may compact.
 *
 * `null` is a first-class answer: an empty surface, a span that would leave no
 * compactable prefix, or an unbalanced cut all mean "delegate to the Host's own
 * decision" rather than inventing a range.
 * @param input - surface pricing, pairing predicates and snap knobs.
 * @returns the selected range, or `null`.
 */
export function selectCompactRange(input: SelectRangeInput): CompactRange | null {
  const nodes = input.nodes
  if (nodes.length === 0) return null
  const retain = Number.isSafeInteger(input.retainTokens) && (input.retainTokens ?? 0) > 0
    ? input.retainTokens as number
    : SELECT_DEFAULT_RETAIN
  const firstIdx = input.systemHead ? 1 : 0
  if (firstIdx >= nodes.length) return null

  // Layer 1: the Host's tail accumulation.
  let accumulated = 0
  let keepFromIdx = nodes.length
  for (let index = nodes.length - 1; index >= 0; index -= 1) {
    accumulated += priced(nodes[index])
    keepFromIdx = index
    if (accumulated >= retain) break
  }
  if (keepFromIdx <= firstIdx) return null
  while (keepFromIdx > firstIdx) {
    if (input.balancedBefore(seqAt(nodes, keepFromIdx))) break
    keepFromIdx -= 1
  }
  if (keepFromIdx <= firstIdx) return null

  const baseIdx = keepFromIdx
  const snapMode = input.snap ?? 'natural'
  const chosen = snapMode === 'natural'
    ? snapNatural(nodes, baseIdx, firstIdx, retain, input)
    : undefined
  const cutIdx = chosen?.index ?? baseIdx
  const retained = chosen?.retained ?? tailTokens(nodes, baseIdx)

  const start = seqAt(nodes, firstIdx)
  const end = seqAt(nodes, cutIdx - 1)
  if (!input.balancedBefore(start) || !input.balancedAfter(end)) {
    // Layer 1 already balanced the cut; an unsnapped failure means the caller's
    // surface disagrees with the meter. Do not hand a broken range to
    // `compactRegion` — let the Host decide.
    return null
  }
  return {
    start,
    end,
    retainTokens: retained,
    snapped: chosen?.snapped ?? 'none',
    reason: chosen === undefined ? 'host-balanced' : `snap-${chosen.snapped}`,
  }
}

/** Suffix token sum from index `from` to the end. */
function tailTokens(nodes: readonly PricedSurfaceNode[], from: number): number {
  let total = 0
  for (let index = from; index < nodes.length; index += 1) total += priced(nodes[index])
  return total
}

/** Safe seq read (the caller's list is trusted, but a hole must not crash a cut). */
function seqAt(nodes: readonly PricedSurfaceNode[], index: number): number {
  return nodes[index]?.seq ?? Number.NaN
}

/** Non-negative finite pricing. */
function priced(node: PricedSurfaceNode | undefined): number {
  const tokens = node?.tokens
  return typeof tokens === 'number' && Number.isFinite(tokens) && tokens > 0 ? tokens : 0
}

interface SnapChoice {
  readonly index: number
  readonly retained: number
  readonly snapped: 'more' | 'less'
}

/**
 * Snap the balanced cut to the nearest candidate inside the retained-tail band.
 *
 * Order, per spec E4: first try keeping MORE (tail in `[retain, retain×1.25]`),
 * then keeping LESS (`[retain×0.75, retain)`). Each side picks the candidate
 * closest to the Host's position; ties go to the later cut (less retained), the
 * safer side of "do not over-retain".
 */
function snapNatural(
  nodes: readonly PricedSurfaceNode[],
  baseIdx: number,
  firstIdx: number,
  retain: number,
  input: SelectRangeInput,
): SnapChoice | undefined {
  const candidates = input.candidates ?? []
  if (candidates.length === 0) return undefined
  const ratio = Number.isFinite(input.snapBandRatio) && (input.snapBandRatio ?? 0) > 0
    ? Math.min(1, input.snapBandRatio as number)
    : SELECT_SNAP_BAND
  // Present id → index. Candidates outside the compactable prefix are ignored.
  const indexBySeq = new Map<number, number>()
  for (let index = firstIdx + 1; index < nodes.length; index += 1) indexBySeq.set(seqAt(nodes, index), index)

  const high = retain * (1 + ratio)
  const low = retain * (1 - ratio)
  const usable = (index: number): boolean => index > firstIdx
    && index < nodes.length
    && input.balancedBefore(seqAt(nodes, index))
    && input.balancedAfter(seqAt(nodes, index - 1))

  let moreBest: SnapChoice | undefined
  let lessBest: SnapChoice | undefined
  for (const seq of candidates) {
    const index = indexBySeq.get(seq)
    if (index === undefined || !usable(index)) continue
    const retained = tailTokens(nodes, index)
    if (retained >= retain && retained <= high) {
      if (closer(index, moreBest, baseIdx)) moreBest = { index, retained, snapped: 'more' }
      continue
    }
    if (retained >= low && retained < retain) {
      if (closer(index, lessBest, baseIdx)) lessBest = { index, retained, snapped: 'less' }
    }
  }
  return moreBest ?? lessBest
}

/** Whether `index` beats the current best: nearest to `baseIdx`, ties to the later cut. */
function closer(index: number, best: SnapChoice | undefined, baseIdx: number): boolean {
  if (best === undefined) return true
  const distance = Math.abs(index - baseIdx)
  const bestDistance = Math.abs(best.index - baseIdx)
  return distance < bestDistance || (distance === bestDistance && index > best.index)
}