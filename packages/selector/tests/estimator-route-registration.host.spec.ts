/**
 * Host-side guard for the estimator catalog route.
 *
 * The defect this pins is a registration that never happens: the injection gate
 * asked for more services than the handler needs, and an unsatisfied
 * `ctx.inject` callback fails silently, so the plugin simply had no HTTP API
 * and every request fell through to the host 404. These cases assert the two
 * properties that failure violated — the route appears whenever `webServer` is
 * usable, in either arrival order, and its absence is never silent.
 */

import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apply } from '../src/index.ts'

const CATALOG_ROUTE = '/api/dsh-context-compression-improved/estimator-catalog'
const LEGACY_ROUTE = '/endpoint/dsh-context-compression-improved/estimator-catalog'
const SAVINGS_ROUTE = '/api/dsh-context-compression-improved/savings'
const SAVINGS_LEGACY_ROUTE = '/endpoint/dsh-context-compression-improved/savings'
const MONITOR_ROUTE = '/api/dsh-context-compression-improved/monitor'
// T24: per-session paginated ledger route rides the same always-on plane.
const SAVINGS_SESSIONS_ROUTE = '/api/dsh-context-compression-improved/savings/sessions'
const SAVINGS_SESSIONS_LEGACY_ROUTE = '/endpoint/dsh-context-compression-improved/savings/sessions'

// compat-legacy: the settings bridge rides the same always-on plane — its
// two routes (both prefixes) register wherever savings/monitor do.
const SETTINGS_LEGACY_ROUTE = '/endpoint/dsh-context-compression-improved/settings'
const SETTINGS_ROUTE = '/api/dsh-context-compression-improved/settings'
const MONITOR_LEGACY_ROUTE = '/endpoint/dsh-context-compression-improved/monitor'

// F2: the per-cut audit index. This pair is the one route family whose
// duplicate-route guard was missing, which is what issue #11 reported.
const CUTS_ROUTE = '/api/dsh-context-compression-improved/cuts'
const CUTS_LEGACY_ROUTE = '/endpoint/dsh-context-compression-improved/cuts'

interface RegisteredRoute {
  kind: string
  path: string
  handler: (req: unknown, res: unknown) => void
}

interface FakeResponse {
  status?: number
  body?: string
}

/** The state `register` reads off its own `this`, mirroring the host service. */
interface WebServerStub {
  tables: { exact: Map<string, RegisteredRoute> }
}

let ctx: Context | undefined

afterEach(async () => {
  await ctx?.fiber.dispose()
  ctx = undefined
})

/** Settle one macrotask so a deferred activation callback can run. */
const settle = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 20))

/**
 * Mount a host web server stand-in that records routes and reproduces the real
 * host's duplicate-`(kind, path)` contract, so a double registration is a
 * failure rather than a silent overwrite.
 */
async function mountWebServer(runtime: Context, routes: RegisteredRoute[]): Promise<void> {
  await runtime.plugin({
    name: 'fake-webserver',
    apply(webCtx) {
      webCtx.provide('webServer', {
        // Mirrors dsh-host-webserver: `register` reads its route table off
        // `this`. A caller that detaches the method and invokes it standalone
        // makes `this` the wrapper and fails here, exactly as the host does --
        // which is the defect this spec exists to catch.
        tables: { exact: new Map<string, RegisteredRoute>() },
        register(this: WebServerStub, route: RegisteredRoute) {
          const table = this.tables.exact
          if (table.has(route.path)) {
            throw new Error(`webserver: duplicate ${route.kind} route "${route.path}"`)
          }
          table.set(route.path, route)
          routes.push(route)
          return () => {}
        },
      })
    },
  })
}

/** Mount the estimator-side services the handler only enriches its payload with. */
async function mountEstimatorServices(runtime: Context): Promise<void> {
  await runtime.plugin({
    name: 'fake-estimator-services',
    apply(estimatorCtx) {
      estimatorCtx.provide('llm', { listProviders: () => [] })
      estimatorCtx.provide('agentDefaultModel', { currentSelection: () => undefined })
    },
  })
}

/** Drive one registered route through a stand-in response. */
async function invoke(route: RegisteredRoute): Promise<FakeResponse> {
  const captured: FakeResponse = {}
  const res = {
    writeHead(code: number) { captured.status = code },
    end(body?: string) { if (body !== undefined) captured.body = body },
  }
  route.handler({ method: 'GET' }, res)
  await settle()
  return captured
}

describe('estimator catalog route registration', () => {
  it('registers both route prefixes with only webServer present', async () => {
    const routes: RegisteredRoute[] = []
    const runtime = new Context()
    ctx = runtime
    await mountWebServer(runtime, routes)

    apply(runtime, { estimatorCatalogRoute: true })
    await settle()

    expect(routes.map(route => route.path).sort()).toEqual([LEGACY_ROUTE, CATALOG_ROUTE, SAVINGS_LEGACY_ROUTE, SAVINGS_ROUTE, MONITOR_LEGACY_ROUTE, MONITOR_ROUTE, SAVINGS_SESSIONS_LEGACY_ROUTE, SAVINGS_SESSIONS_ROUTE, SETTINGS_LEGACY_ROUTE, SETTINGS_ROUTE, '/endpoint/dsh-context-compression-improved/cuts', '/api/dsh-context-compression-improved/cuts', '/endpoint/dsh-context-compression-improved/turn-tail', '/api/dsh-context-compression-improved/turn-tail'].sort())
    expect(routes.every(route => route.kind === 'exact')).toBe(true)
  })

  it('registers the route when webServer activates after the plugin applied', async () => {
    const routes: RegisteredRoute[] = []
    const runtime = new Context()
    ctx = runtime

    apply(runtime, { estimatorCatalogRoute: true })
    await settle()
    expect(routes).toHaveLength(0)

    await mountWebServer(runtime, routes)
    await settle()

    expect(routes.map(route => route.path).sort()).toEqual([LEGACY_ROUTE, CATALOG_ROUTE, SAVINGS_LEGACY_ROUTE, SAVINGS_ROUTE, MONITOR_LEGACY_ROUTE, MONITOR_ROUTE, SAVINGS_SESSIONS_LEGACY_ROUTE, SAVINGS_SESSIONS_ROUTE, SETTINGS_LEGACY_ROUTE, SETTINGS_ROUTE, '/endpoint/dsh-context-compression-improved/cuts', '/api/dsh-context-compression-improved/cuts', '/endpoint/dsh-context-compression-improved/turn-tail', '/api/dsh-context-compression-improved/turn-tail'].sort())
  })

  it('registers nothing twice when the estimator services arrive later', async () => {
    const routes: RegisteredRoute[] = []
    const runtime = new Context()
    ctx = runtime
    await mountWebServer(runtime, routes)

    apply(runtime, { estimatorCatalogRoute: true })
    await settle()
    const afterRegistration = routes.length

    await mountEstimatorServices(runtime)
    await settle()

    expect(routes).toHaveLength(afterRegistration)
  })

  it('keeps the rest of the plugin alive and warns when webServer never arrives', async () => {
    const runtime = new Context()
    ctx = runtime
    // The diagnostic goes to `console`: the host's cordis logger surfaces no
    // plugin output at all, so a lifecycle line published there is invisible.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    try {
      expect(() => apply(runtime, { estimatorCatalogRoute: true })).not.toThrow()
      await settle()

      const messages = warn.mock.calls.map(([message]) => String(message))
      expect(messages.some(message => message.includes('estimator catalog route pending'))).toBe(true)
    } finally {
      warn.mockRestore()
    }
  })

  it('answers 200 without the estimator services, which only enrich the payload', async () => {
    const routes: RegisteredRoute[] = []
    const runtime = new Context()
    ctx = runtime
    await mountWebServer(runtime, routes)

    apply(runtime, { estimatorCatalogRoute: true })
    await settle()

    const route = routes.find(candidate => candidate.path === CATALOG_ROUTE)
    expect(route).toBeDefined()
    const response = await invoke(route as RegisteredRoute)

    expect(response.status).toBe(200)
    expect(JSON.parse(String(response.body))).toMatchObject({ ok: true, providers: [] })
  })

  it('without the estimator opt-in only the always-on read routes register (savings + monitor)', async () => {
    // savings 与 monitor 路由是有意常开的只读面(纯 token 聚合与折叠状态,无会话内容);estimator
    // catalog 才是 opt-in 行。默认面 = 恰好两条 savings 前缀 + 两条 monitor 前缀。
    const routes: RegisteredRoute[] = []
    const runtime = new Context()
    ctx = runtime
    await mountWebServer(runtime, routes)

    apply(runtime, { presetOverlay: false })
    await settle()

    expect(routes.map(route => route.path).sort()).toEqual([SAVINGS_LEGACY_ROUTE, SAVINGS_ROUTE, MONITOR_LEGACY_ROUTE, MONITOR_ROUTE, SAVINGS_SESSIONS_LEGACY_ROUTE, SAVINGS_SESSIONS_ROUTE, SETTINGS_LEGACY_ROUTE, SETTINGS_ROUTE, '/endpoint/dsh-context-compression-improved/cuts', '/api/dsh-context-compression-improved/cuts', '/endpoint/dsh-context-compression-improved/turn-tail', '/api/dsh-context-compression-improved/turn-tail'].sort())
  })
})

/**
 * `cordis.patch.yml` mounts this package on two rows (the bundle row and the
 * estimator-catalog row) so profiles without a host web server can still load
 * the compression stack. `apply()` therefore runs twice against ONE
 * `webServer`, which makes idempotent route registration a live invariant
 * rather than a detail.
 *
 * Issue #11 is that invariant breaking: `registerCutsRoute` was the only
 * registrar without the `isDuplicateRouteError` guard, so the second mount
 * threw, `apply()`'s re-throwing catch failed the row, and the whole install
 * rolled back. The fake server below reproduces the host's duplicate contract
 * verbatim, so two `apply()` calls ARE the reported failure.
 */
describe('double mount of one package (bundle row + estimator-catalog row)', () => {
  it('does not throw on the second apply — issue #11', async () => {
    const routes: RegisteredRoute[] = []
    const runtime = new Context()
    ctx = runtime
    await mountWebServer(runtime, routes)

    // Row 1 of cordis.patch.yml.
    expect(() => apply(runtime, { presetOverlay: true })).not.toThrow()
    await settle()
    // Row 2: same Context, same webServer, same paths — the collision case.
    expect(() => apply(runtime, { estimatorCatalogRoute: true })).not.toThrow()
    await settle()
  })

  it('leaves exactly one registration per cuts path after the collision', async () => {
    const routes: RegisteredRoute[] = []
    const runtime = new Context()
    ctx = runtime
    await mountWebServer(runtime, routes)

    apply(runtime, { presetOverlay: true })
    await settle()
    apply(runtime, { estimatorCatalogRoute: true })
    await settle()

    expect(routes.filter(route => route.path === CUTS_ROUTE)).toHaveLength(1)
    expect(routes.filter(route => route.path === CUTS_LEGACY_ROUTE)).toHaveLength(1)
  })
})
