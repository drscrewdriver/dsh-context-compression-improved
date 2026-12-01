/**
 * Defer surface writes out of the `Session.append()` publication boundary.
 *
 * Harness 0.2.x refuses a re-entrant append:
 *
 *   `if (entry?.appending) throw new Error("session append cannot reenter while
 *    another append is being published")`
 *
 * `append()` publishes synchronously and invokes every `session/event` observer
 * inside that `try/finally`, so a turn-tail card (or a summary locator) that
 * writes from an observer is rejected — silently, because these seams fail
 * open. Observed on 0.2.0-rc.1: a 57k→3.2k turn card was planned and dropped
 * with `manifest-failed: session append cannot reenter …`.
 *
 * The fix is ordering, not policy: plan synchronously (bounded work, no writes),
 * then publish on the next microtask, which runs after `finally` cleared the
 * flag and still before the next step derives its history.
 *
 * @module runtime/append-defer
 */
export type Deferrer = (run: () => void) => void

/** Default deferrer: the next microtask checkpoint (after the append returns). */
export const microtaskDeferrer: Deferrer = (run) => { queueMicrotask(run) }

let pending = new WeakSet<object>()

/**
 * Run `run` once the current append boundary has closed.
 *
 * At most ONE deferred task per key is outstanding: a second call for the same
 * session (two `turn/end` events drained back-to-back) is dropped, never
 * stacked, so the seam cannot burst appends.
 * @param key - the owning object (the session).
 * @param run - the write to perform outside the boundary.
 * @param onError - swallowed-error sink (these seams fail open by design).
 * @param defer - scheduling strategy (tests inject a synchronous-ish one).
 * @returns whether the task was accepted (false = one is already queued).
 */
export function deferOutsideAppend(
  key: object,
  run: () => void,
  onError?: (error: unknown) => void,
  defer: Deferrer = microtaskDeferrer,
): boolean {
  if (pending.has(key)) return false
  pending.add(key)
  defer(() => {
    pending.delete(key)
    try {
      run()
    } catch (error: unknown) {
      onError?.(error)
    }
  })
  return true
}

/** Test seam: forget every outstanding key. */
export function resetAppendDeferrals(): void {
  // A WeakSet is not iterable; swapping the instance drops every key at once.
  pending = new WeakSet<object>()
}

/** Whether a deferred task is currently queued for this key (tests). */
export function hasDeferredAppend(key: object): boolean {
  return pending.has(key)
}
