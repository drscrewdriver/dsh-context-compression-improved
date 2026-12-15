/**
 * Dual-line host session values.
 *
 * Up to 0.2.x, `@deepseek-ai/dsh-session` ships the `Session`/`SessionStore`
 * service classes and the request-header helpers. From 0.3.0-rc.1 that package is
 * types-only and the service moved to `@deepseek-ai/dsh-session-store`.
 *
 * The plugin keeps a 0.2.x floor, so the specifier cannot be picked statically:
 * probe the split package first and fall back to the monolithic one, then take
 * each symbol from whichever module actually carries it. The specifier is passed
 * as a value so neither the bundler nor `tsc` resolves a package the installed
 * host does not ship.
 *
 * These symbols are deliberately `any`: they are host-owned runtime values with no
 * shared type across the two lines, and the specs below use `Session` both as a
 * constructor and as a type annotation. Naming a real type here would force a
 * static import of the 0.3-only package (breaking the 0.2.x floor) or lie about
 * the 0.2.x shape; `unknown` pushes the cast into every call site instead. The
 * lint exception is scoped to this one test helper.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

const SESSION_SPECIFIERS = ['@deepseek-ai/dsh-session-store', '@deepseek-ai/dsh-session'] as const

export interface SessionRuntimeValues {
  SessionStore: any
  Session: any
  SessionId: any
  canonicalHeader: any
}

/**
 * The type of a live session, for annotations in the specs.
 *
 * `Session` above is a runtime value, so it cannot be used in type position
 * (`'Session' refers to a value`). `InstanceType` over the same `any` binding keeps
 * the annotation honest about what it is — the host's session instance — without
 * naming a package that only exists on one of the two supported lines.
 */
export type SessionInstance = InstanceType<SessionRuntimeValues['Session']>

export async function loadSessionValues(): Promise<SessionRuntimeValues> {
  const loaded: any[] = []
  for (const specifier of SESSION_SPECIFIERS) {
    try {
      loaded.push(await import(/* @vite-ignore */ specifier))
    } catch {
      // The installed host does not ship this package; try the next candidate.
    }
  }
  const pick = (name: string): any => {
    for (const loadedModule of loaded) {
      if (loadedModule != null && loadedModule[name] != null) return loadedModule[name]
    }
    throw new Error(`no host session package exposes ${name} (tried ${SESSION_SPECIFIERS.join(', ')})`)
  }
  return {
    SessionStore: pick('default'),
    Session: pick('Session'),
    SessionId: pick('SessionId'),
    canonicalHeader: pick('canonicalHeader'),
  }
}
