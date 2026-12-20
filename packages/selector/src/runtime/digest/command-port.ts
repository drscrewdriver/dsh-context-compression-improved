/**
 * Command plumbing shared by `/ctx-compact` and `/ctx-digest`.
 *
 * Both surfaces read the same live session (events, completed turns, digest
 * cache, resolved knobs), so the port is built once and handed to the pure
 * command executors — which is also why the executors stay testable without a
 * Host.
 *
 * @module runtime/digest/command-port
 */
import type { Context } from '@deepseek-ai/cordis'
import type { CompactCommandDeps } from '../compact-command.ts'
import type { DigestCommandDeps } from '../digest-command.ts'
import { sessionEvents } from '../session-events.ts'
import { collectTurnMessages, type DigestEvent } from './ingest.ts'
import {
  digestConfigFor,
  sessionSedimentFor,
  setGlobalTakeoverConfig,
  takeoverConfigFromSettings,
  takeoverConfigFor,
} from './runtime.ts'
import { CONTEXT_COMPRESSION_SETTINGS_NAMESPACE } from '../config.ts'
import { buildDigestAsk } from './scheduler.ts'
import { digestStoreFor } from './store.ts'

/** One command reply. */
export interface CommandReply {
  readonly kind: 'success' | 'error'
  readonly text: string
}

/** The minimal `commands` service face these surfaces use. */
export interface CommandsServiceLike {
  register: (definition: {
    definitionId?: unknown
    name: string
    description: string
    handler: (invocation: { agent?: unknown, rawInput?: unknown }) => Promise<CommandReply>
  }) => unknown
}

/** Best-effort `CommandDefinitionId` brand; stripped hosts register without it. */
async function loadCommandDefinitionId(): Promise<((id: string) => unknown) | undefined> {
  try {
    const mod = (await import('@deepseek-ai/dsh-commands')) as { CommandDefinitionId?: (id: string) => unknown }
    return mod.CommandDefinitionId
  } catch {
    return undefined
  }
}

/**
 * Mount one command on the optional `commands` service.
 *
 * A host without the registry (or whose registry rejects the shape) simply runs
 * without the command: nothing here throws, so the plugin's other surfaces are
 * never affected.
 * @param ctx - host context.
 * @param definition - name, description, and handler factory.
 */
export function registerCommand(
  ctx: Context,
  definition: {
    readonly name: string
    readonly description: string
    readonly definitionId: string
    readonly createHandler: (ctx: Context) => (invocation: { agent?: unknown, rawInput?: unknown }) => Promise<CommandReply>
  },
): void {
  ctx.inject(['commands'], (injected) => {
    const commands = (injected as { commands?: unknown }).commands as CommandsServiceLike | undefined
    if (commands === undefined || typeof commands.register !== 'function') return
    void (async () => {
      try {
        const definitionId = await loadCommandDefinitionId()
        const handler = definition.createHandler(ctx)
        await commands.register({
          name: definition.name,
          description: definition.description,
          ...(definitionId === undefined ? {} : { definitionId: definitionId(definition.definitionId) }),
          handler: async invocation => await handler(invocation),
        })
      } catch {
        // Registry rejected the definition (shape drift): the command is absent,
        // everything else keeps working.
      }
    })
  })
}

/** The session id an invocation carries (`undefined` when the host exposes none). */
export function sessionIdOfAgent(agent: unknown): string | undefined {
  const id = (agent as { session?: { id?: unknown } } | undefined)?.session?.id
  if (id === undefined || id === null) return undefined
  const text = String(id)
  return text === '' ? undefined : text
}

/** The agent's session event snapshot (`[]` when unavailable). */
export function eventsOfAgent(agent: unknown): readonly DigestEvent[] {
  const session = (agent as { session?: unknown } | undefined)?.session
  if (session === undefined || session === null) return []
  try {
    return sessionEvents(session as never) as unknown as readonly DigestEvent[]
  } catch {
    return []
  }
}

/** Completed turns, oldest first. */
export function completedTurnsOf(events: readonly DigestEvent[]): number[] {
  const turns: number[] = []
  for (const event of events) {
    if (event.type !== 'turn/end') continue
    const data = event.data as { turn?: unknown } | undefined
    if (typeof data?.turn !== 'number') continue
    if (!turns.includes(data.turn)) turns.push(data.turn)
  }
  return turns.sort((a, b) => a - b)
}

/** The newest completed turn. */
export function lastTurnOf(events: readonly DigestEvent[]): number | undefined {
  const turns = completedTurnsOf(events)
  return turns[turns.length - 1]
}

/** Both commands' dependencies for one invocation. */
export interface SessionCommandPorts {
  readonly sessionId: string
  readonly compact: CompactCommandDeps
  readonly digest: DigestCommandDeps
}

type CompactionFace = { compactNow?: (agent: unknown, signal: AbortSignal) => Promise<unknown> }

/**
 * Build both command ports for one invocation.
 * @param ctx - host context (used for the compaction face and the LLM seam).
 * @param agent - the invoking agent.
 * @returns the ports, or `undefined` when the invocation has no session.
 */
export function buildSessionCommandPorts(ctx: Context, agent: unknown): SessionCommandPorts | undefined {
  const sessionId = sessionIdOfAgent(agent)
  if (sessionId === undefined) return undefined
  const config = digestConfigFor(sessionId)
  const store = digestStoreFor(sessionId)
  const sediment = sessionSedimentFor(sessionId)
  const events = (): readonly DigestEvent[] => eventsOfAgent(agent)
  return {
    sessionId,
    compact: {
      sessionId,
      events,
      lastTurn: () => lastTurnOf(events()),
      store,
      config,
      takeover: () => takeoverConfigFor(sessionId),
      saveTakeover: (enabled: boolean) => writeTakeover(ctx, enabled),
      requestCompact: async (mode: 'now' | 'auto') => {
        let engine: CompactionFace | undefined
        try {
          engine = ctx.get('compaction') as CompactionFace | undefined
        } catch {
          engine = undefined
        }
        if (typeof engine?.compactNow !== 'function') {
          return `ctx-compact: 已置为 ${mode === 'now' ? '忽略缓存' : '尊重缓存'};本宿主未暴露压缩入口,请用宿主 /compact 触发(该设置对下一次压缩生效)`
        }
        try {
          const result = await engine.compactNow(agent, new AbortController().signal)
          return result === null
            ? 'ctx-compact: 宿主没有找到可压缩区间'
            : 'ctx-compact: 宿主压缩已完成'
        } catch (error: unknown) {
          return `ctx-compact: 宿主压缩失败 ${error instanceof Error ? error.message : String(error)}`
        }
      },
    },
    digest: {
      sessionId,
      events,
      completedTurns: () => completedTurnsOf(events()),
      store,
      config,
      ask: () => buildDigestAsk(ctx, sediment, config),
    },
  }
}

/** The settings service face this plugin writes the document through. */
interface SettingsHostLike {
  get?: (ns: unknown) => unknown
  describe?: () => Array<{ ns: unknown, value?: unknown }>
  update?: (ns: unknown, value: unknown) => unknown
}

/** The compression document entry id the Host mirrors under `describe()`. */
const BUNDLE_ENTRY_ID = 'context-compression-improved-bundle'

/**
 * Write ONE `compactTakeover` toggle into the same document the settings page
 * uses, then refresh the in-memory policy so the change is effective now.
 *
 * The section is merged, never replaced: a whole-section write would erase
 * every sibling knob (digest, denoise, fold endpoints). A host without a
 * writable settings service still gets the in-memory policy — the reply then
 * says the document was not written.
 * @param ctx - host context.
 * @param enabled - new `compactTakeover` value.
 * @returns whether the document was actually written.
 */
function writeTakeover(ctx: Context, enabled: boolean): boolean {
  const host = ctx.get('settings') as SettingsHostLike | undefined
  if (host === undefined) {
    setGlobalTakeoverConfig({ ...takeoverConfigFor(undefined), enabled })
    return false
  }
  const current = (host.describe?.().find(entry => String(entry.ns) === BUNDLE_ENTRY_ID)?.value
    ?? host.get?.(CONTEXT_COMPRESSION_SETTINGS_NAMESPACE)) as { readonly sediment?: Record<string, unknown> } | undefined
  const sediment = { ...(current?.sediment ?? {}), compactTakeover: enabled }
  const next = { ...(current ?? {}), sediment }
  // Effective immediately, before/without persistence.
  setGlobalTakeoverConfig(takeoverConfigFromSettings(sediment as never))
  if (typeof host.update !== 'function') return false
  try {
    host.update(CONTEXT_COMPRESSION_SETTINGS_NAMESPACE, next)
    return true
  } catch {
    return false
  }
}

/** The turn's messages for one command (shared by `dry` and `run`). */
export function messagesForTurn(events: readonly DigestEvent[], turn: number): ReturnType<typeof collectTurnMessages> {
  return collectTurnMessages(events, turn)
}
