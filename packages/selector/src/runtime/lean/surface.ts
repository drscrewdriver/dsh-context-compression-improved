/**
 * Lean tool-surface trimming (plan cci-breakpoint-hot-compression Phase 6,
 * task_59; spec §五 F4).
 *
 * The savings tier's only real lever the Host exposes is `tools.restrict`: it
 * removes inherited tools from the calling agent's scope, which drops their wire
 * schemas — fixed per-request cost that no prompt trick recovers.
 *
 * Two honesty rules, both taken from what `restrict` actually guarantees:
 *
 *   - **Unknown names are skipped, never thrown**: `restrict` rejects a name it
 *     does not know, and the deny list is user-editable. One stale name must not
 *     take the tier down.
 *   - **A name that cannot be restricted is reported, never claimed**: `restrict`
 *     only masks the inherited layers, so a tool registered in the agent's own
 *     scope (or a reserved transport name) stays visible. It is counted as
 *     `blocked` — the GUI shows "裁不掉".
 *
 * Each name is restricted on its own (`restrict` calls intersect, and their
 * disposers are order-independent), so one bad name never costs the whole list.
 *
 * @module runtime/lean/surface
 */

/** The `tools` face this module needs (Host-scoped, never the global registry). */
export interface LeanToolFace {
  /** `tools.get(name)`; undefined when the name is not registered globally. */
  get(name: string): unknown
  /** `tools.restrict({ deny })`; returns the exact disposer. Throws on an untrimmable name. */
  restrict(filter: { readonly deny: readonly string[] }): () => void
}

export interface InstallLeanSurfaceInput {
  /** Session the masking belongs to (only its identity is used). */
  readonly session: object
  /** `agent.ctx.tools` — the scope the restriction applies to. */
  readonly tools: LeanToolFace
  /** `leanToolDeny` (already validated by the config layer). */
  readonly deny: readonly string[]
  /** Optional warn sink; defaults to a no-op so tests need no logger. */
  readonly warn?: (message: string) => void
}

/** What one installation actually did. */
export interface LeanSurfaceHandle {
  /** The deduped deny list this install was asked for (idempotency key). */
  readonly requested: readonly string[]
  /** Names this install really trims (the Host accepted the restriction). */
  readonly trimmed: readonly string[]
  /** Names that were not registered at all — skipped, with one warn each. */
  readonly skipped: readonly string[]
  /** Names the Host refused to restrict (agent-plane or reserved). */
  readonly blocked: readonly string[]
  /** Lift every restriction (idempotent). */
  dispose(): void
  /** Whether the restrictions have been lifted. */
  readonly disposed: boolean
}

/** Session identity is all this module needs; `WeakMap` keys are objects. */
const installed = new WeakMap<object, LeanSurfaceHandle>()

/**
 * Id-keyed mirror for the status surface: `/ctx-lean status` holds an id, never
 * the session object. Cleaned in the same `dispose` that clears the WeakMap.
 */
const bySessionId = new Map<string, LeanSurfaceHandle>()

/** `session.id`, when the session exposes one. */
function sessionIdOf(session: object): string | undefined {
  const id = (session as { id?: unknown }).id
  return typeof id === 'string' && id !== '' ? id : undefined
}

/**
 * Install (or re-install) the deny list on one session's agent scope.
 *
 * Idempotent per session AND per list: asking twice with the same effective list
 * returns the existing handle without a second `restrict`. A changed list
 * replaces the previous masking, so an edited deny list takes effect without a
 * restart.
 * @param input - session, scoped tools face and the deny list.
 * @returns the handle describing what was actually trimmed.
 */
export function installLeanSurface(input: InstallLeanSurfaceInput): LeanSurfaceHandle {
  const requested = dedupe(input.deny)
  const existing = installed.get(input.session)
  if (existing !== undefined && !existing.disposed && sameList(existing.requested, requested)) {
    return existing
  }
  existing?.dispose()

  const warn = input.warn ?? ((): void => {})
  const trimmed: string[] = []
  const skipped: string[] = []
  const blocked: string[] = []
  const disposers: (() => void)[] = []
  for (const name of requested) {
    if (input.tools.get(name) === undefined) {
      skipped.push(name)
      warn(`context-compression lean: unknown tool "${name}" skipped (restrict would reject it)`)
      continue
    }
    try {
      disposers.push(input.tools.restrict({ deny: [name] }))
      trimmed.push(name)
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error)
      blocked.push(name)
      warn(`context-compression lean: "${name}" cannot be trimmed (${reason})`)
    }
  }

  let lifted = false
  const handle: LeanSurfaceHandle = {
    requested,
    trimmed,
    skipped,
    blocked,
    get disposed(): boolean { return lifted },
    dispose(): void {
      if (lifted) return
      lifted = true
      for (const dispose of disposers.reverse()) {
        try {
          dispose()
        } catch {
          /* lifting is best-effort; the session is closing anyway */
        }
      }
      if (installed.get(input.session) === handle) installed.delete(input.session)
      const id = sessionIdOf(input.session)
      if (id !== undefined && bySessionId.get(id) === handle) bySessionId.delete(id)
    },
  }
  installed.set(input.session, handle)
  const id = sessionIdOf(input.session)
  if (id !== undefined) bySessionId.set(id, handle)
  return handle
}

/**
 * Lift the masking installed for one session (called from `session/disposed`).
 * @param session - the closing session.
 * @returns whether anything was lifted.
 */
export function releaseLeanSurface(session: object): boolean {
  const handle = installed.get(session)
  if (handle === undefined) return false
  handle.dispose()
  return true
}

/**
 * The live handle for one session id (the status surface's read path).
 * @param sessionId - session id.
 * @returns the handle, or undefined when nothing is masked.
 */
export function leanSurfaceForId(sessionId: string | undefined): LeanSurfaceHandle | undefined {
  if (sessionId === undefined) return undefined
  const handle = bySessionId.get(sessionId)
  return handle === undefined || handle.disposed ? undefined : handle
}

/** The live handle for one session, for `/ctx-lean status` and the GUI read-back. */
export function leanSurfaceFor(session: object): LeanSurfaceHandle | undefined {
  const handle = installed.get(session)
  return handle === undefined || handle.disposed ? undefined : handle
}

/** Dedupe while preserving the user's order (stable status output). */
function dedupe(names: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const name of names) {
    const cleaned = typeof name === 'string' ? name.trim() : ''
    if (cleaned === '' || seen.has(cleaned)) continue
    seen.add(cleaned)
    out.push(cleaned)
  }
  return out
}

/** Whether two lists agree in content and order. */
function sameList(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index])
}