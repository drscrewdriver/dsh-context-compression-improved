/**
 * Turn-tail gating and mode selection (plan turntail-fix, task_1.5/1.7, spec A3/A4/A1b).
 *
 * Pure decisions only — no session, no settings service:
 *
 *   resolveTurnTailMode   three switches → one executor mode
 *   evaluateTurnTailGate  floor = min(window × fraction, cap); window unknown → closed
 *   isMidTurnForcedCompaction  the ONE exemption (A1b): a host-forced compaction
 *                              already owns this turn, so we yield instead of
 *                              rewriting the same range twice
 *
 * @module runtime/turn-tail/decide
 */

/** Frozen default window fraction (spec A4 / task_1.6). */
export const TURN_TAIL_FLOOR_FRACTION = 0.8

/** Frozen absolute floor cap: 450k is the 1M-window figure (spec A4). */
export const TURN_TAIL_FLOOR_CAP_TOKENS = 450_000

/** Growth over the baseline since the last landing (spec A4). */
export const TURN_TAIL_GROWTH_TOKENS = 50_000

/** Minimal settings view (the real document satisfies it structurally). */
export interface TurnTailSettingsView {
  readonly sediment?: {
    readonly enabled?: boolean
    /** Narrative mode: `llm-first` asks the LLM first, `mechanical` never does. */
    readonly mode?: 'mechanical' | 'llm-first'
    /** Fold route presence; still part of the D2 default when `mode` is absent. */
    readonly foldMode?: '' | 'host' | 'direct'
    readonly tailRoundsKept?: number
    /** Trigger floor as a window fraction (spec A4; default 0.8). */
    readonly floorFraction?: number
    /** Absolute floor cap in tokens (spec A4; default 450k = the 1M-window figure). */
    readonly floorCapTokens?: number
  }
  readonly tailTrim?: { readonly enabled?: boolean }
}

export type TurnTailMode =
  | { readonly mode: 'off'; readonly reason: string }
  | { readonly mode: 'turn-card'; readonly useFold: boolean; readonly tailRoundsKept: number }
  | { readonly mode: 'tail-trim'; readonly reason: 'single-round'; readonly tailRoundsKept: number }

/** Three switches, one executor (spec A3). Sediment wins over tail-trim. */
export function resolveTurnTailMode(settings: TurnTailSettingsView | undefined): TurnTailMode {
  if (settings?.sediment?.enabled === true) {
    return {
      mode: 'turn-card',
      // FOLD narrative now rides the sediment MODE (D2): explicit mode wins,
      // otherwise a configured route means llm-first (never silently downgrade).
      useFold: (settings.sediment.mode ?? ((settings.sediment.foldMode ?? '') === '' ? 'mechanical' : 'llm-first')) === 'llm-first',
      tailRoundsKept: Math.min(3, Math.max(0, settings.sediment.tailRoundsKept ?? 0)),
    }
  }
  if (settings?.tailTrim?.enabled === true) {
    return { mode: 'tail-trim', reason: 'single-round', tailRoundsKept: 1 }
  }
  return { mode: 'off', reason: 'no-switch-enabled' }
}

/**
 * Whether a turn-tail EXECUTOR is running for this session (plan
 * cci-segment-denoise task_P1).
 *
 * This is the ONE gate the PTC blindness probe and the pressure pass both use.
 * It must not be keyed on `sediment.enabled` alone: `sedimentTurnEnd` no longer
 * first-returns on that switch, so `sediment.enabled=false` +
 * `tailTrim.enabled=true` still runs an executor — and a probe that stayed off
 * in that configuration let aging decisions cut a PTC session in the blind.
 * @param settings - the folded settings document (plus the policy tailTrim).
 * @returns true when mode selection names any executor.
 */
export function turnTailExecutorActive(settings: TurnTailSettingsView | undefined): boolean {
  return resolveTurnTailMode(settings).mode !== 'off'
}

export interface TurnTailGateInput {
  readonly enabled: boolean
  readonly liveTokens: number
  readonly contextWindow: number | undefined
  readonly baselineTokens: number
  readonly floorFraction?: number
  readonly floorCapTokens?: number
  readonly growthTokens?: number
}

export interface TurnTailGateSnapshot extends TurnTailGateInput {
  readonly decision: boolean
  readonly floor: number
  readonly reason: 'passed' | 'disabled' | 'no-window' | 'below-floor' | 'below-growth'
}

function usable(value: number): boolean {
  return Number.isFinite(value) && value >= 0
}

/**
 * Resolve the trigger floor: @@min(fraction × window, cap)@@.
 *
 * ONE formula for both the gate and the decision record, so a persisted
 * @@below-floor@@ can be read back against the exact number that blocked it.
 * Window unknown (or unusable) → Infinity, i.e. the gate stays shut.
 */
export function resolveTurnTailFloor(
  contextWindow: number | undefined,
  settings?: { readonly floorFraction?: number, readonly floorCapTokens?: number },
): number {
  if (contextWindow === undefined || !usable(contextWindow)) return Number.POSITIVE_INFINITY
  const fraction = settings?.floorFraction ?? TURN_TAIL_FLOOR_FRACTION
  const cap = settings?.floorCapTokens ?? TURN_TAIL_FLOOR_CAP_TOKENS
  return Math.min(contextWindow * fraction, cap)
}

/** Evaluate the trigger gate. Window unknown fails CLOSED (spec A4). */
export function evaluateTurnTailGate(input: TurnTailGateInput): TurnTailGateSnapshot {
  const floorFraction = input.floorFraction ?? TURN_TAIL_FLOOR_FRACTION
  const floorCap = input.floorCapTokens ?? TURN_TAIL_FLOOR_CAP_TOKENS
  const growth = input.growthTokens ?? TURN_TAIL_GROWTH_TOKENS
  const snapshot = (decision: boolean, reason: TurnTailGateSnapshot['reason'], floor: number): TurnTailGateSnapshot => ({
    ...input,
    decision,
    floor,
    reason,
  })
  const floor = resolveTurnTailFloor(input.contextWindow, { floorFraction, floorCapTokens: floorCap })
  if (!input.enabled) return snapshot(false, 'disabled', floor)
  if (input.contextWindow === undefined || !usable(input.contextWindow)) return snapshot(false, 'no-window', floor)
  if (!usable(input.liveTokens)) return snapshot(false, 'below-floor', floor)
  if (!(input.liveTokens > floor)) return snapshot(false, 'below-floor', floor)
  if (!usable(input.baselineTokens)) return snapshot(false, 'below-growth', floor)
  if (!(input.liveTokens - input.baselineTokens > growth)) return snapshot(false, 'below-growth', floor)
  return snapshot(true, 'passed', floor)
}

/** Minimal event shape for the mid-turn evasion check. */
export interface CompactionProbeEvent {
  readonly seq: number
  readonly type: string
  readonly data?: {
    readonly turn?: number
    readonly shadowedSeqs?: readonly number[]
    readonly shadowedRange?: { readonly start?: number; readonly end?: number }
  }
}

/**
 * A1b: the host forced a FULL compaction while the turn was open — either a
 * still-open `compaction/start` at the tail, or a `compact-checkpoint` whose
 * shadowed window already covers this turn's events. Yielding is the whole
 * point: the host swallowed that range already.
 */
export function isMidTurnForcedCompaction(
  events: readonly CompactionProbeEvent[],
  turn: number,
): boolean {
  let compactionOpen = false
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const type = events[index]?.type
    if (type === 'compaction/end') break
    if (type === 'compaction/start') { compactionOpen = true; break }
  }
  if (compactionOpen) return true
  // STRICT: only events the host tagged with THIS turn count as "this turn's
  // events". An untagged event (a prune manifest, a checkpoint, a request
  // header) is never evidence that this turn was swallowed — and treating it as
  // such made our OWN publication poison the next seam: a card/noise marker
  // carries sourceEventSeqs including its manifest, so the following turn found
  // its own marker's manifest inside "this turn's events" and yielded forever.
  // Real-corpus replay (scripts/turntail-replay.mjs) caught this.
  const turnSeqs = new Set<number>()
  for (const event of events) {
    if (event.data?.turn !== turn) continue
    turnSeqs.add(event.seq)
  }
  if (turnSeqs.size === 0) return false
  for (const event of events) {
    if (event.type !== 'user/message') continue
    const shadowed = event.data?.shadowedSeqs
    const range = event.data?.shadowedRange
    if (shadowed === undefined && range === undefined) continue
    if (shadowed !== undefined && [...turnSeqs].some(seq => shadowed.includes(seq))) return true
    if (range?.start !== undefined && range.end !== undefined) {
      for (const seq of turnSeqs) {
        if (seq >= range.start && seq <= range.end) return true
      }
    }
  }
  return false
}
