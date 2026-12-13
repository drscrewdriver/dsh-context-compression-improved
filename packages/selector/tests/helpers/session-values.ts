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
 */

const SESSION_SPECIFIERS = ['@deepseek-ai/dsh-session-store', '@deepseek-ai/dsh-session'] as const

export interface SessionRuntimeValues {
  SessionStore: any
  Session: any
  SessionId: any
  canonicalHeader: any
}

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
