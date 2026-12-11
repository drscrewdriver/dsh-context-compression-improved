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
} from './runtime.ts'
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
    input?: { readonly hint: string }
    handler: (invocation: { agent?: unknown, rawInput?: unknown }) => Promise<CommandReply>
  }) => unknown
}

/**
 * Best-effort `CommandDefinitionId` brand; stripped hosts register without it.
 *
 * The brand is a runtime no-op (`CommandDefinitionId(id) => id`), so a missing
 * package must never cost us the whole command. This import fails on the
 * desktop profile — `@deepseek-ai/dsh-commands` resolves to an empty
 * placeholder directory there because the host ships it inside its own bundle —
 * and swallowing that failure with no fallback used to unmount the command
 * silently.
 */
async function loadCommandDefinitionId(): Promise<((id: string) => unknown) | undefined> {
  try {
    const mod = (await import('@deepseek-ai/dsh-commands')) as { CommandDefinitionId?: (id: string) => unknown }
    return typeof mod.CommandDefinitionId === 'function' ? mod.CommandDefinitionId : undefined
  } catch {
    return undefined
  }
}

/** Identity fallback: the brand carries a type, never runtime behaviour. */
function identityDefinitionId(id: string): unknown {
  return id
}

/**
 * Mount one command on the optional `commands` service.
 *
 * A host without the registry simply runs without the command: nothing here
 * throws, so the plugin's other surfaces are never affected. A registry that
 * *rejects* the definition is different — that is reported, because a command
 * that silently does not exist is indistinguishable from a missing feature.
 *
 * `input.hint` is not cosmetic: the composer's enter column treats a host
 * command WITHOUT an input descriptor as bare-only, so `/<name> status` is
 * adjudicated as an ordinary message and never reaches the handler. Declaring
 * the hint is what makes an argument-taking command callable with arguments.
 * @param ctx - host context.
 * @param definition - name, description, input hint, and handler factory.
 */
export function registerCommand(
  ctx: Context,
  definition: {
    readonly name: string
    readonly description: string
    readonly definitionId: string
    /** Argument hint advertised to the composer; without it the command is bare-only. */
    readonly inputHint: string
    readonly createHandler: (ctx: Context) => (invocation: { agent?: unknown, rawInput?: unknown }) => Promise<CommandReply>
  },
): void {
  ctx.inject(['commands'], (injected) => {
    const commands = (injected as { commands?: unknown }).commands as CommandsServiceLike | undefined
    if (commands === undefined || typeof commands.register !== 'function') return
    const handler = definition.createHandler(ctx)
    void (async () => {
      const brand = (await loadCommandDefinitionId()) ?? identityDefinitionId
      try {
        await commands.register({
          name: definition.name,
          description: definition.description,
          input: { hint: definition.inputHint },
          definitionId: brand(definition.definitionId),
          handler: async invocation => await handler(invocation),
        })
      } catch (error) {
        // Registry rejected the definition (shape drift): say so.
        console.warn(
          `context-compression: /${definition.name} registration failed: %s`,
          error instanceof Error ? error.message : String(error),
        )
      }
    })()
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

/** The turn's messages for one command (shared by `dry` and `run`). */
export function messagesForTurn(events: readonly DigestEvent[], turn: number): ReturnType<typeof collectTurnMessages> {
  return collectTurnMessages(events, turn)
}
