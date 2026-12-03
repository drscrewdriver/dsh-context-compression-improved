/**
 * Per-session circuit breaker for the sediment fold channel (R4/D1).
 *
 * `llm-first` asks the LLM before every settling turn (D1: it does NOT look at
 * the closing length), so a dead endpoint would otherwise cost one 20s timeout
 * per turn. This breaker is the cheap insurance: three consecutive failures
 * open the circuit for ten minutes; after that a single half-open probe is
 * allowed, and its outcome either closes the circuit (success resets the
 * failure count) or re-opens it (the probe failure lands back on the limit).
 *
 * Host-agnostic and clock-injectable for tests: nothing here reads ambient
 * time except the default `now` arguments.
 */

/** Consecutive failures that open the circuit. */
export const FOLD_BREAKER_FAILURE_LIMIT = 3
/** How long an open circuit stays closed to traffic (ms). */
export const FOLD_BREAKER_OPEN_MS = 10 * 60_000

interface BreakerState {
  failures: number
  /** Epoch ms until which the circuit is open; 0 = closed. */
  openUntil: number
}

export class SedimentFoldBreaker {
  /** Per-session state; sessions are few and this lives on one pruner instance. */
  private readonly states = new Map<string, BreakerState>()

  /**
   * Whether the fold channel must NOT be called for this session right now.
   * Reaching the end of an open window flips the state to half-open: one probe
   * call is admitted immediately (returning false once), and the following
   * `note` decides whether the circuit closes or re-opens.
   */
  isOpen(sessionId: string, now: number = Date.now()): boolean {
    const state = this.states.get(sessionId)
    if (state === undefined || state.openUntil === 0) return false
    if (now < state.openUntil) return true
    // Half-open: admit exactly one probe; a failure re-opens on the next note.
    state.openUntil = 0
    state.failures = FOLD_BREAKER_FAILURE_LIMIT - 1
    return false
  }

  /** Record one fold attempt outcome (`ok` = the call returned usable text). */
  note(sessionId: string, ok: boolean, now: number = Date.now()): void {
    let state = this.states.get(sessionId)
    if (state === undefined) {
      state = { failures: 0, openUntil: 0 }
      this.states.set(sessionId, state)
    }
    if (ok) {
      state.failures = 0
      state.openUntil = 0
      return
    }
    state.failures += 1
    if (state.failures >= FOLD_BREAKER_FAILURE_LIMIT) state.openUntil = now + FOLD_BREAKER_OPEN_MS
  }

  /** Test/diagnostics helper: current failure count for one session. */
  failures(sessionId: string): number {
    return this.states.get(sessionId)?.failures ?? 0
  }
}
