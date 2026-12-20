/**
 * Takeover decision for one `compactIfNeeded` call (plan
 * cci-breakpoint-hot-compression Phase 5, task_41; spec §四 E3).
 *
 * Pure: the session, the meter and the clock enter as values, so every branch is
 * unit-testable without a Host. The three answers are deliberately distinct:
 *
 *   - `delegate` — call the Host implementation verbatim (overflow, takeover off,
 *     unknown window, ratio mode). Nothing here should change what it does.
 *   - `idle`     — return `null` and do NOT call the Host: below the pressure
 *     band, waiting for digest coverage, throttled, or out of per-turn budget.
 *     Calling the Host here would let it compact again at its own 0.8×W line —
 *     exactly the double compaction the takeover exists to prevent.
 *   - `compact`  — the plugin owns the cut: early (pressure band, coverage gate
 *     satisfied) or urgent (forced, coverage ignored, throttle + cap applied).
 *
 * @module runtime/takeover/decide
 */
import { resolveTakeoverBand, type TakeoverBand } from './band.ts'
import { resolveLeanBand } from '../lean/band.ts'
import { coverageSatisfied, type CoverageReport } from './coverage.ts'
import type { TakeoverConfig } from '../digest/runtime.ts'

/** The two triggers the Host's automatic path uses. */
export type TakeoverTrigger = 'pressure' | 'context-overflow'

export interface TakeoverDecisionInput {
  readonly trigger: TakeoverTrigger
  readonly config: TakeoverConfig
  /** Adapter-declared window; `undefined` keeps the Host in charge. */
  readonly window?: number
  /** `requestHeader.config.maxTokens` (0 when unreadable). */
  readonly reservedOutput?: number
  /** `ctx.tokenMeter.measure(session).totalTokens`. */
  readonly measuredTokens: number
  /** `digestCoverageMin`. */
  readonly coverageMin?: number
  /**
   * Lazy coverage of the candidate prefix. Read ONLY inside the pressure band:
   * the forced band ignores coverage and must not pay for a store scan.
   */
  readonly coverage?: () => CoverageReport
  /** Current clock reading (`Date.now()`). */
  readonly now: number
  /** Last takeover compaction of this session (`takeoverRunState().lastAt`). */
  readonly lastAt?: number
  /** Runs already booked for this turn (`takeoverRunState().runs`). */
  readonly runsThisTurn: number
}

/** One resolved decision; `band` is always computed for the audit row. */
export type TakeoverDecision =
  | { readonly kind: 'delegate', readonly reason: string, readonly band: TakeoverBand }
  | { readonly kind: 'idle', readonly reason: string, readonly band: TakeoverBand }
  | { readonly kind: 'compact', readonly route: 'early' | 'urgent', readonly band: TakeoverBand }

/**
 * Resolve what this call must do.
 *
 * Order matters: every delegation check runs before any watermark comparison so
 * a small or unmeasurable window can never be mistaken for "below the band".
 * @param input - trigger, policy, window facts and the clock.
 * @returns the decision the engine acts on.
 */
export function decideTakeover(input: TakeoverDecisionInput): TakeoverDecision {
  const config = input.config
  const band = resolveTakeoverBand({
    ...(input.window === undefined ? {} : { window: input.window }),
    ...(input.reservedOutput === undefined ? {} : { reservedOutput: input.reservedOutput }),
    headroom: config.headroomTokens,
    triggerTokens: config.triggerTokens,
    urgentTokens: config.urgentTokens,
    retainTokens: config.retainTokens,
    upgradeConfirmed: config.upgradeConfirmed,
  })
  if (input.trigger === 'context-overflow') return { kind: 'delegate', reason: 'context-overflow', band }
  if (!config.enabled) return { kind: 'delegate', reason: 'takeover-off', band }
  if (band.mode !== 'absolute') return { kind: 'delegate', reason: band.reason, band }
  const trigger = band.trigger as number
  const urgent = band.urgent as number
  if (input.measuredTokens < trigger) return { kind: 'idle', reason: 'below-trigger', band }

  const throttled = input.lastAt !== undefined && input.now - input.lastAt < config.throttleMs
  const outOfBudget = input.runsThisTurn >= config.maxPerTurn

  if (input.measuredTokens >= urgent) {
    // The forced band ignores coverage — correctness beats cost — but still
    // obeys the per-turn throttle and cap so one step cannot compact twice.
    if (throttled) return { kind: 'idle', reason: 'throttled', band }
    if (outOfBudget) return { kind: 'idle', reason: 'turn-cap', band }
    return { kind: 'compact', route: 'urgent', band }
  }

  if (config.earlyRequiresCoverage) {
    const report = input.coverage?.()
    if (report === undefined || !coverageSatisfied(report, input.coverageMin ?? 0.6)) {
      return { kind: 'idle', reason: 'coverage-pending', band }
    }
  }
  // The pressure band fires once per crossing: after a compaction the measured
  // total drops below `trigger`, so no throttle is needed here (spec E3).
  return { kind: 'compact', route: 'early', band }
}

/** One-line reason for the audit row and `/ctx-compact status`. */
export function takeoverReasonOf(decision: TakeoverDecision): string {
  return decision.kind === 'compact' ? `takeover-${decision.route}` : decision.reason
}

/** Map a decision onto the compaction route recorded by `/ctx-compact status`. */
export function takeoverRouteOf(decision: TakeoverDecision): 'takeover-early' | 'takeover-urgent' | 'takeover-deferred' {
  if (decision.kind === 'compact') return decision.route === 'urgent' ? 'takeover-urgent' : 'takeover-early'
  return 'takeover-deferred'
}
/** The lean runtime tier's decision input (plan F2, `leanCompactImmediate`). */
export interface LeanDecisionInput {
  readonly trigger: TakeoverTrigger
  /** `leanCompactImmediate` resolved for this session (already profile-gated). */
  readonly enabled: boolean
  readonly window?: number
  readonly reservedOutput?: number
  /** `leanCompactRatio`. */
  readonly ratio?: number
  /** `compactHeadroomTokens`. */
  readonly headroom?: number
  /** `compactRetainTokens` (the retain ceiling). */
  readonly retainTokens?: number
  readonly measuredTokens: number
  readonly now: number
  readonly lastAt?: number
  readonly runsThisTurn: number
  /** `takeoverThrottleMs` — reused so one step cannot compact twice. */
  readonly throttleMs: number
  /** `takeoverMaxPerTurn`. */
  readonly maxPerTurn: number
}

/**
 * Resolve the lean ratio band into the same decision shape the takeover uses.
 *
 * The lean tier is the OTHER trigger policy (spec F2): a plain `ratio × W`
 * watermark on every window, with no pressure band and no urgent band. It is
 * never mixed with the absolute bands — when it is active it replaces them.
 *
 * @param input - window, ratio knobs, measurement and the clock.
 * @returns the decision the engine acts on; `band` is always computed.
 */
export function decideLeanTakeover(input: LeanDecisionInput): TakeoverDecision {
  const lean = resolveLeanBand({
    ...(input.window === undefined ? {} : { window: input.window }),
    ...(input.reservedOutput === undefined ? {} : { reservedOutput: input.reservedOutput }),
    ...(input.ratio === undefined ? {} : { ratio: input.ratio }),
    ...(input.headroom === undefined ? {} : { headroom: input.headroom }),
    ...(input.retainTokens === undefined ? {} : { retainTokens: input.retainTokens }),
  })
  // Projected onto the takeover band shape so the audit row and the status line
  // stay one vocabulary. `urgent` equals `trigger`: the lean tier has one line.
  const band: TakeoverBand = {
    mode: lean.mode === 'lean' ? 'absolute' : 'delegate',
    ...(lean.trigger === undefined ? {} : { trigger: lean.trigger, urgent: lean.trigger }),
    ...(lean.retain === undefined ? {} : { retain: lean.retain }),
    ...(lean.pressure === undefined ? {} : { pressure: lean.pressure }),
    reason: `lean-${lean.reason}`,
  }
  if (input.trigger === 'context-overflow') return { kind: 'delegate', reason: 'context-overflow', band }
  if (!input.enabled) return { kind: 'delegate', reason: 'lean-off', band }
  if (lean.mode !== 'lean' || lean.trigger === undefined) return { kind: 'delegate', reason: lean.reason, band }
  if (input.measuredTokens < lean.trigger) return { kind: 'idle', reason: 'below-trigger', band }
  if (input.lastAt !== undefined && input.now - input.lastAt < input.throttleMs) {
    return { kind: 'idle', reason: 'throttled', band }
  }
  if (input.runsThisTurn >= input.maxPerTurn) return { kind: 'idle', reason: 'turn-cap', band }
  return { kind: 'compact', route: 'early', band }
}
