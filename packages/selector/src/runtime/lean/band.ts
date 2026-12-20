/**
 * Lean compaction band (plan cci-breakpoint-hot-compression Phase 6, task_55;
 * spec §五 F2).
 *
 * The lean tier uses the lean-v3 shape instead of the takeover's absolute bands:
 * a ratio watermark on EVERY window (including small ones), plus a tail that
 * gives way when the watermark gets thin.
 *
 *   W = window            O = reserved output      B = headroom
 *   pressure = W − O − B
 *   rawTrigger = floor(W × ratio)
 *   retain = min(retainTokens, max(rawTrigger − 8192, floor(W × 0.08)))  ≥ 8192
 *   trigger  = rawTrigger
 *
 * Three ways out (never guess): an unknown window, a watermark already at or
 * above the pressure budget (`trigger ≥ pressure`, the Host's own overflow
 * territory), and a span below the usable slack (`trigger ≤ retain + 8192`,
 * where compacting would leave nothing worth compacting). All three delegate to
 * the Host rather than inventing a number.
 *
 * The probe in task_55b decided the composition-time form: the row config writes
 * `retainRatio`, never `retainTokens` (`resolveCompactSpec` throws when
 * `retainTokens >= thresholdTokens`, `dsh-compaction-basic/lib/index.js:134`).
 * This module is the runtime form, where the window IS known.
 *
 * @module runtime/lean/band
 */

/** Shipped lean ratio (`leanCompactRatio`). */
export const LEAN_DEFAULT_RATIO = 0.25

/** Shipped retained tail (`compactRetainTokens`). */
export const LEAN_DEFAULT_RETAIN = 20_000

/** Shipped output headroom (`compactHeadroomTokens`). */
export const LEAN_DEFAULT_HEADROOM = 20_000

/** Minimum retained tail: below this the verbatim tail stops being a tail. */
export const LEAN_MIN_RETAIN = 8_192

/** Minimum compactable span; also the thinning slack in the retain formula. */
export const LEAN_MIN_SPAN = 8_192

/** Fraction of the message budget the tail keeps when the watermark is thin. */
export const LEAN_RETAIN_FLOOR_FRACTION = 0.08

export type LeanBandMode = 'lean' | 'delegate'

export interface LeanBandInput {
  /** Adapter-declared window in tokens; `undefined` when the session has none. */
  readonly window?: number
  /** `requestHeader.config.maxTokens`; 0 when unreadable. */
  readonly reservedOutput?: number
  /** `compactHeadroomTokens` (default 20000). */
  readonly headroom?: number
  /** `leanCompactRatio` (default 0.25, allowed 0.15..0.40). */
  readonly ratio?: number
  /** `compactRetainTokens` (default 20000). */
  readonly retainTokens?: number
}

export interface LeanBand {
  readonly mode: LeanBandMode
  /** Ratio watermark; reported even when delegating (status line). */
  readonly trigger?: number
  /** Retained tail; reported even when delegating. */
  readonly retain?: number
  /** The computed budget, so callers never recompute it differently. */
  readonly pressure?: number
  /** Stable machine-readable why, for `/ctx-lean status` and the audit row. */
  readonly reason: string
}

/**
 * Resolve the lean band for one session snapshot.
 * @param input - window, reservations and the lean knobs.
 * @returns the resolved band, or a delegation with the numbers it computed.
 */
export function resolveLeanBand(input: LeanBandInput): LeanBand {
  const reservation = positive(input.reservedOutput) ?? 0
  const headroom = bounded(input.headroom, LEAN_DEFAULT_HEADROOM, 0, 200_000)
  const retainCeiling = bounded(input.retainTokens, LEAN_DEFAULT_RETAIN, 2_000, 200_000)
  const ratio = boundedRatio(input.ratio)
  const window = positive(input.window)
  if (window === undefined) return { mode: 'delegate', reason: 'window-unknown' }

  const pressure = window - reservation - headroom
  const trigger = Math.floor(window * ratio)
  const retain = Math.min(
    retainCeiling,
    Math.max(trigger - LEAN_MIN_SPAN, Math.floor(window * LEAN_RETAIN_FLOOR_FRACTION), LEAN_MIN_RETAIN),
  )
  if (trigger >= pressure) {
    // The Host's overflow/ratio territory already covers this window; two政策
    // firing at once is the "mutual braking" this plan forbids.
    return { mode: 'delegate', trigger, retain, pressure, reason: 'watermark-above-pressure' }
  }
  if (trigger <= retain + LEAN_MIN_SPAN) {
    // Nothing worth compacting would be left: the tail would swallow the span.
    return { mode: 'delegate', trigger, retain, pressure, reason: 'span-below-slack' }
  }
  return { mode: 'lean', trigger, retain, pressure, reason: 'lean-band' }
}

/** Positive finite integer or `undefined`. */
function positive(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return undefined
  return Math.floor(value)
}

/** Clamp one numeric knob into its documented range, defaulting when unusable. */
function bounded(value: number | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || !Number.isSafeInteger(value)) return fallback
  return value < min ? min : value > max ? max : value
}

/** `leanCompactRatio` (0.15..0.40), defaulting when unusable. */
function boundedRatio(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return LEAN_DEFAULT_RATIO
  return value < 0.15 ? 0.15 : value > 0.40 ? 0.40 : value
}