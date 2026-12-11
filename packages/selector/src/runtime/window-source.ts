/**
 * Context-window source resolution (plan cci-absorb-2026-12 R1).
 *
 * The host persists the W1 capacity as `request/context` events, but the fold
 * (`session.requestContext()`) lands late: on a route switch the first request
 * still sees `undefined` and the pruner falls back to a fixed preset. This
 * module adds the two fallbacks the spec allows — a process-local last-known
 * cache and a reverse scan of this session's own events — and names WHICH one
 * answered so the audit line can say why history did not move.
 *
 * Deliberate non-goals: no DRSC projection reads (a negative assertion guards
 * it), no awaits, no guessing from a profile.
 *
 * @module runtime/window-source
 */

/** The four value enumeration recorded in the audit (`contextWindowSource`). */
export type ContextWindowSource = 'routed' | 'last-known' | 'session-log' | 'none'

/** Result of resolving the routed capacity for one request. */
export interface ResolvedContextWindow {
  readonly tokens: number | undefined
  readonly source: ContextWindowSource
}

interface CacheEntry {
  readonly tokens: number
  readonly at: number
}

const KNOWN_WINDOWS: Map<string, CacheEntry> = new Map()

/** Cache key: provider and model must never bleed into each other. */
function keyOf(provider: string, model: string): string {
  return `${provider}\0${model}`
}

function isPositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

/**
 * Record a window for a route (called only when the routed capacity matched the
 * header's provider/model).
 * @param provider - resolved provider.
 * @param model - resolved model.
 * @param tokens - positive context window.
 * @param at - observation time (tests pin it).
 */
export function rememberWindow(provider: string, model: string, tokens: number, at = Date.now()): void {
  if (!isPositive(tokens)) return
  KNOWN_WINDOWS.set(keyOf(provider, model), { tokens, at })
}

/**
 * The last window observed for a route, or undefined when unseen.
 * @param provider - resolved provider.
 * @param model - resolved model.
 */
export function lastKnownWindow(provider: string, model: string): number | undefined {
  return KNOWN_WINDOWS.get(keyOf(provider, model))?.tokens
}

/** Drop every remembered route (tests only; never called on a live path). */
export function resetWindowCache(): void {
  KNOWN_WINDOWS.clear()
}

/** Minimal event shape the reverse scan reads. */
interface WindowEvent {
  readonly type?: unknown
  readonly data?: unknown
}

/**
 * Reverse-scan this session's events for the newest `request/context` that
 * belongs to the given route. Stops at the first match — this is a tail read,
 * not a full-file read.
 * @param events - the session's loose events, in seq order.
 * @param provider - header provider.
 * @param model - header model.
 * @returns the capacity, or undefined when this session never saw the route.
 */
export function latestContextWindow(
  events: readonly WindowEvent[],
  provider: string,
  model: string,
): number | undefined {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.type !== 'request/context') continue
    const data = event.data as { provider?: unknown, model?: unknown, contextWindow?: unknown } | undefined
    if (data?.provider !== provider || data.model !== model) continue
    if (!isPositive(data.contextWindow)) continue
    return data.contextWindow
  }
  return undefined
}
