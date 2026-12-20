/**
 * Resolved global-compaction takeover band (plan cci-breakpoint-hot-compression
 * Phase 5, task_37; spec §四 E2).
 *
 * Pure: no session, no clock, no registry. It answers ONE question — given the
 * real window, the output reservation and the configured bands, should this
 * plugin take over the Host's global compaction right now, and at which
 * watermark?
 *
 *   W = window              (the adapter-declared real window, never a guess)
 *   O = reservedOutput      (`requestHeader.config.maxTokens`, 0 when unknown)
 *   B = headroom            (`compactHeadroomTokens`)
 *   pressure = W − O − B
 *
 * Three answers:
 *   - `absolute` — the plugin owns the trigger; return the two watermarks.
 *   - `ratio`    — the Host keeps its ratio line (80% of W, floored by
 *                  pressure). Used for small windows AND for a band that does
 *                  not fit inside the pressure budget (never guess).
 *   - `delegate` — nothing can be decided (`W` unknown). The caller must call
 *                  the Host implementation verbatim.
 *
 * @module runtime/takeover/band
 */
import { TAKEOVER_DEFAULTS } from '../config.ts'

/** Smallest window the absolute bands are allowed to speak for (spec E2). */
export const TAKEOVER_MIN_WINDOW = 400_000

/** Slack the pressure band keeps above `trigger` before taking over at all. */
export const TAKEOVER_PRESSURE_SLACK = 20_000

/** Lower bound on the retain boundary: below this the tail is not retained. */
export const TAKEOVER_MIN_RETAIN = 20_000

export type TakeoverMode = 'absolute' | 'ratio' | 'delegate'

export interface TakeoverBandInput {
  /** Adapter-declared window in tokens; `undefined` when the session has none. */
  readonly window?: number
  /** `requestHeader.config.maxTokens`; 0 when unreadable (spec E2). */
  readonly reservedOutput?: number
  /** `compactHeadroomTokens` (defaults to the shipped 20000). */
  readonly headroom?: number
  /** `compactTriggerTokens` (defaults to 350000). */
  readonly triggerTokens?: number
  /** `compactUrgentTokens` (defaults to 400000). */
  readonly urgentTokens?: number
  /** `compactRetainTokens` (defaults to 20000). */
  readonly retainTokens?: number
  /** `compactUpgradeConfirmed`: required for an urgent band above 400000. */
  readonly upgradeConfirmed?: boolean
}

export interface TakeoverBand {
  readonly mode: TakeoverMode
  /** Watermark the pressure band fires at; `undefined` outside `absolute`. */
  readonly trigger?: number
  /** Watermark the forced band fires at; `undefined` outside `absolute`. */
  readonly urgent?: number
  /** Tail tokens kept verbatim by the takeover cut; `undefined` outside `absolute`. */
  readonly retain?: number
  /** Stable machine-readable why, for the audit row and `/ctx-compact status`. */
  readonly reason: string
  /** The computed budget, so callers never recompute it differently. */
  readonly pressure?: number
}

/**
 * Resolve the band for one session snapshot.
 *
 * Ordering matters: unknown window first (nothing is knowable), then small
 * window (the Host keeps its ratio), then the budget, then the band fit. A band
 * that does not fit the budget degrades to `ratio`, never to a guessed number.
 */
export function resolveTakeoverBand(input: TakeoverBandInput): TakeoverBand {
  const reservation = Number.isFinite(input.reservedOutput) && (input.reservedOutput ?? 0) > 0
    ? input.reservedOutput as number
    : 0
  const headroom = bounded(input.headroom, TAKEOVER_DEFAULTS.compactHeadroomTokens, 0, 200_000)
  const trigger = bounded(input.triggerTokens, TAKEOVER_DEFAULTS.compactTriggerTokens, 300_000, 400_000)
  const urgentCeiling = bounded(input.urgentTokens, TAKEOVER_DEFAULTS.compactUrgentTokens, 400_000, 500_000)
  const retain = bounded(input.retainTokens, TAKEOVER_DEFAULTS.compactRetainTokens, 2_000, 200_000)
  const confirmed = input.upgradeConfirmed === true

  const window = input.window
  if (typeof window !== 'number' || !Number.isFinite(window) || window <= 0) {
    return { mode: 'delegate', reason: 'window-unknown' }
  }
  // An unconfirmed band above the regular 400k ceiling is a configuration the
  // settings boundary already rejects; here it degrades instead of guessing.
  const urgent = urgentCeiling > 400_000 && !confirmed
    ? Math.min(urgentCeiling, 400_000)
    : urgentCeiling

  const pressure = window - reservation - headroom
  if (window < TAKEOVER_MIN_WINDOW) {
    return { mode: 'ratio', reason: 'window-below-400k', pressure }
  }
  if (pressure < trigger + TAKEOVER_PRESSURE_SLACK) {
    // The output reservation and the headroom ate the budget: do not pretend a
    // 350k watermark exists where it cannot fit.
    return { mode: 'delegate', reason: 'pressure-budget-insufficient', pressure }
  }
  // `urgent` is clamped to the pressure budget: the forced band never claims a
  // watermark the window cannot reach (spec table: W=400k → urgent 371,808).
  const forced = Math.min(urgent, pressure)
  if (retain + TAKEOVER_MIN_RETAIN > trigger || trigger >= forced) {
    return { mode: 'ratio', reason: 'band-does-not-fit', pressure }
  }
  return { mode: 'absolute', trigger, urgent: forced, retain, reason: 'absolute-band', pressure }
}

/** Clamp one numeric knob into its documented range, defaulting when unusable. */
function bounded(value: number | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || !Number.isSafeInteger(value)) return fallback
  return value < min ? min : value > max ? max : value
}