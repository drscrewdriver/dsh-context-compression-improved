/**
 * Cluster-G gaps: the runtime/core helpers that carry no session state.
 *
 * Four of them exist because a literal had already split knowledge across
 * sites once (tool names, disclosure policy, command plumbing, the settings
 * bridge); the tests pin the seam, not the shape: the same constant drives
 * registration and judgement, the bridge answers GET on both route prefixes
 * and refuses POST on a modern host, and the TUI echo stays read-only.
 */
import { describe, expect, it } from 'vitest'
import {
  BS,
  CAPACITY_PRESSURE_RATIO,
  RICH_BLOCK_PRESSURE_COST,
  countOmittedLines,
} from '../../src/pruner/tuning.ts'
import { effectiveMinReclaim } from '../../src/runtime/ptc-disclosure.ts'
import {
  CODE_MODE_OMNIBUS_TOOL_NAMES,
  PTC_BINDING_NOTE,
  RUNTIME_TOOL_NAMES,
} from '../../src/runtime/tool-names.ts'
import {
  completedTurnsOf,
  eventsOfAgent,
  lastTurnOf,
  registerCommand,
  sessionIdOfAgent,
  type CommandReply,
} from '../../src/runtime/digest/command-port.ts'
import {
  clip,
  registerCompressCommand,
  renderLines,
  runCompressCommand,
  sectionOf,
} from '../../src/tui-command.ts'
import { wireSettingsBridge } from '../../src/settings-bridge.ts'
import { resetHostGenerationCache } from '../../src/compat/host-generation.ts'
import type { Context } from '@deepseek-ai/cordis'

describe('tuning: the pruner constants the rest of the pipeline reads', () => {
  it('counts only positive omissions and says "no data" otherwise', () => {
    expect(BS).toBe(String.fromCharCode(10))
    expect(countOmittedLines('a\nb\nc', 'a')).toBe(2)
    expect(countOmittedLines('a', 'a')).toBeUndefined()
    expect(countOmittedLines('a', 'a\nb')).toBeUndefined()
    expect(countOmittedLines('', '')).toBeUndefined()
    expect(RICH_BLOCK_PRESSURE_COST).toBe(256)
    expect(CAPACITY_PRESSURE_RATIO).toBe(0.7)
  })
})

describe('ptc-disclosure: full disclosure relaxes tool-result aging by 20%', () => {
  it('scales only on full and leaves on-demand/unknown alone', () => {
    expect(effectiveMinReclaim(1_000, 'full')).toBe(1_200)
    expect(effectiveMinReclaim(1_001, 'full')).toBe(1_201)
    expect(effectiveMinReclaim(1_000, 'on-demand')).toBe(1_000)
    expect(effectiveMinReclaim(1_000, undefined)).toBe(1_000)
  })
})

describe('tool-names: one frozen source for registration and judgement', () => {
  it('exposes the four runtime tools and names both omnibus transports', () => {
    expect(Object.values(RUNTIME_TOOL_NAMES)).toEqual([
      'context_compression_retrieve',
      'context_compression_shallow',
      'context_compression_discard',
      'context_compression_probe',
    ])
    expect(Object.isFrozen(RUNTIME_TOOL_NAMES)).toBe(true)
    expect(() => { (RUNTIME_TOOL_NAMES as { RETRIEVE: string }).RETRIEVE = 'renamed' }).toThrow()
    expect([...CODE_MODE_OMNIBUS_TOOL_NAMES]).toEqual(['run_code', 'code_run'])
    expect(PTC_BINDING_NOTE).toContain('run_code')
    expect(PTC_BINDING_NOTE).toContain('code_run')
    expect(PTC_BINDING_NOTE).toContain('tool SDK')
  })
})

describe('command-port: agent faces and the optional command registry', () => {
  const event = (type: string, turn?: number) => ({ seq: 0, type, data: turn === undefined ? {} : { turn } })

  it('reads the session id safe-side and never throws without a session', () => {
    expect(sessionIdOfAgent({ session: { id: 's-1' } })).toBe('s-1')
    expect(sessionIdOfAgent({ session: { id: '' } })).toBeUndefined()
    expect(sessionIdOfAgent({ session: {} })).toBeUndefined()
    expect(sessionIdOfAgent({})).toBeUndefined()
    expect(sessionIdOfAgent(undefined)).toBeUndefined()
    expect(eventsOfAgent(undefined)).toEqual([])
    expect(eventsOfAgent({})).toEqual([])
  })

  it('dedupes and sorts completed turns, and reports the newest one', () => {
    const events = [event('turn/end', 2), event('turn/end', 1), event('turn/end', 2), event('turn/start', 3), event('turn/end')]
    expect(completedTurnsOf(events as never)).toEqual([1, 2])
    expect(lastTurnOf(events as never)).toBe(2)
    expect(lastTurnOf([])).toBeUndefined()
  })

  it('mounts only through the optional commands service and never throws without one', () => {
    const seen: string[][] = []
    const definition = {
      name: 'ctx-digest',
      description: 'digest one turn',
      definitionId: 'test',
      createHandler: () => async (): Promise<CommandReply> => ({ kind: 'success', text: 'digested' }),
    }
    const withService = {
      inject: (names: string[], cb: (svc: Record<string, unknown>) => void): void => {
        seen.push(names)
        cb({ commands: { register: () => {} } })
      },
    }
    expect(() => { registerCommand(withService as unknown as Context, definition) }).not.toThrow()
    expect(seen).toEqual([['commands']])

    // A host without the registry (or with a service that refuses the shape)
    // must leave the plugin's other surfaces untouched: nothing throws.
    const noService = { inject: (names: string[], cb: (svc: Record<string, unknown>) => void): void => { if (names.includes('commands')) cb({}) } }
    expect(() => { registerCommand(noService as unknown as Context, definition) }).not.toThrow()
  })
})

describe('tui-command: a read-only echo with a hard line/width budget', () => {
  const deps = { ns: 'ns', section: () => ({ thresholdPercent: 80, keepTurns: 2 }) }

  it('clips one line to 100 cells and flattens embedded newlines', () => {
    expect(clip('a\nb')).toBe('a b')
    expect(clip('  trailing   ')).toBe('  trailing')
    const clipped = clip('x'.repeat(150))
    expect(clipped.length).toBe(100)
    expect(clipped.endsWith('…')).toBe(true)
  })

  it('caps the reply at the line limit and names the hidden remainder', () => {
    const lines = Array.from({ length: 45 }, (_, i) => 'line-' + i)
    const rendered = renderLines(lines).split('\n')
    expect(rendered.length).toBe(40)
    expect(rendered[39]).toContain('还有 6 行')
    expect(renderLines(['a', 'b'])).toBe('a\nb')
  })

  it('finds the namespace section without a settings service', () => {
    const ctx = { get: (name: string) => name === 'settings' ? { describe: () => [{ ns: 'ns', value: { a: 1 } }] } : undefined }
    expect(sectionOf(ctx as unknown as Context, 'ns')).toEqual({ a: 1 })
    expect(sectionOf({ get: () => ({ describe: () => ({ namespaces: [{ ns: 'ns', value: { b: 2 } }] }) }) } as unknown as Context, 'ns')).toEqual({ b: 2 })
    expect(sectionOf({ get: () => undefined } as unknown as Context, 'ns')).toBeUndefined()
  })

  it('echoes status, refuses unknown subcommands, and wraps --json in one line', () => {
    expect(runCompressCommand('', deps).kind).toBe('success')
    expect(runCompressCommand('', deps).text).toContain('thresholdPercent')
    expect(runCompressCommand('help', deps).text).toContain('/compress status')
    const unknown = runCompressCommand('bogus', deps)
    expect(unknown.kind).toBe('error')
    expect(unknown.text).toContain('未知子命令')
    const missing = runCompressCommand('status', { ns: 'ns', section: () => undefined })
    expect(missing.kind).toBe('error')
    expect(missing.text).toContain('不在 profile 文档里')
    const json = runCompressCommand('status --json', deps)
    expect(json.text.includes('\n')).toBe(false)
    expect(JSON.parse(json.text)).toEqual({ ok: true, cmd: 'compress', data: { thresholdPercent: 80, keepTurns: 2 } })
    const errorJson = runCompressCommand('bogus --json', deps)
    expect(JSON.parse(errorJson.text).ok).toBe(false)
  })

  it('registers the command only when the host exposes a registry', () => {
    const definitions: Array<Record<string, unknown>> = []
    registerCompressCommand({ commands: { register: (definition: Record<string, unknown>) => { definitions.push(definition) } } } as unknown as Context, deps)
    expect(definitions[0]!.name).toBe('compress')
    const handler = definitions[0]!.handler as (i: { rawInput?: string }) => { kind: string }
    expect(handler({ rawInput: 'status' }).kind).toBe('success')
    expect(() => { registerCompressCommand({} as unknown as Context, deps) }).not.toThrow()
  })
})

describe('settings-bridge: GET on both prefixes, POST refused on a modern host', () => {
  it('serves the resolved entry doc and reports the generation', () => {
    resetHostGenerationCache()
    const routes: Array<{ path: string, handler: (req: unknown, res: unknown) => unknown }> = []
    const disposers: Array<() => void> = []
    const webServer = {
      register: (route: { path: string, handler: (req: unknown, res: unknown) => unknown }) => {
        routes.push(route)
        return () => { routes.splice(0, routes.length) }
      },
    }
    const settings = {
      describe: () => [{ ns: 'context-compression-improved-bundle', value: { settings: { profile: 'balanced' } } }],
      get: () => undefined,
    }
    const ctx = {
      get: (name: string): unknown => (name === 'settings' ? settings : name === 'webServer' ? webServer : undefined),
      inject: (names: string[], cb: (svc: Record<string, unknown>) => void): void => {
        if (names.includes('settings')) cb({ settings })
        if (names.includes('webServer')) cb({ webServer })
      },
      effect: (factory: () => unknown): void => {
        const dispose = factory()
        if (typeof dispose === 'function') disposers.push(dispose as () => void)
      },
      logger: { info: () => {}, warn: () => {} },
    }
    wireSettingsBridge(ctx as unknown as Context)
    expect(routes.map(r => r.path)).toEqual([
      '/endpoint/dsh-context-compression-improved/settings',
      '/api/dsh-context-compression-improved/settings',
    ])
    const reply = { code: 0 as number, headers: {} as Record<string, string>, body: '' }
    const res = {
      writeHead: (code: number, headers?: Record<string, string>) => { reply.code = code; reply.headers = headers ?? {} },
      end: (body?: string) => { reply.body = body ?? '' },
    }
    routes[0]!.handler({ method: 'GET' }, res)
    expect(reply.code).toBe(200)
    expect(reply.headers['content-type']).toContain('application/json')
    const payload = JSON.parse(reply.body) as {
      ok: boolean
      doc: unknown
      generation: string
      lean: Record<string, unknown>
    }
    expect(payload.ok).toBe(true)
    expect(payload.doc).toEqual({ profile: 'balanced' })
    expect(payload.generation).toBe('modern')
    // plan cci-breakpoint-hot-compression phase 6: the bridge also answers the
    // lean tier view (`auto` needs the resolved profile, which the client does
    // not know). No sediment section here → defaults, dormant profile.
    expect(payload.lean).toMatchObject({ active: false, surface: 'auto', ratio: 0.25, reason: 'profile-other' })

    const refused = { code: 0 as number, body: '' }
    routes[1]!.handler({ method: 'POST' }, { writeHead: (code: number) => { refused.code = code }, end: (body?: string) => { refused.body = body ?? '' } })
    expect(refused.code).toBe(409)
    expect(JSON.parse(refused.body).error).toContain('configForms')
    expect(disposers.length).toBe(1)
  })
})
