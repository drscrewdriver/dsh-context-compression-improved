/**
 * Background digest scheduler: one in-flight job per session, deduplicated by
 * turn, aborted when the session goes away.
 *
 * `turn/end` must never wait on an auxiliary model (checklist: the handler's
 * cost delta stays under 50ms), so this module owns the fire-and-forget seam:
 * a queued turn either starts immediately or is dropped, never stacked.
 *
 * @module runtime/digest/scheduler
 */
import type { Context } from '@deepseek-ai/cordis'
import type { SedimentSettings } from '../types.ts'
import { FOLD_TIER_LIMITS } from '../fold-router.ts'
import { SideChannel } from '../tokenpilot/sidechannel.ts'
import { digestConfigFor, type DigestConfig } from './runtime.ts'
import { digestStoreFor, type DigestStore } from './store.ts'
import { digestTurn, type DigestAsk } from './summarize.ts'
import type { DigestMessage } from './types.ts'

/** One queued turn. */
export interface DigestJob {
  readonly sessionId: string
  readonly turn: number
  readonly messages: readonly DigestMessage[]
  readonly config: DigestConfig
  readonly ask?: DigestAsk
  readonly model: string
  readonly now?: () => number
  /** Cache the command/tests already hold; defaults to the session's store. */
  readonly store?: DigestStore
}

interface SessionQueue {
  running: boolean
  pending: DigestJob | undefined
  controller: AbortController | undefined
  /** Turns completed or skipped for this session, for `status`. */
  readonly seen: Set<number>
  completed: number
  failed: number
  skipped: number
}

const queues = new Map<string, SessionQueue>()

function queueOf(sessionId: string): SessionQueue {
  const existing = queues.get(sessionId)
  if (existing !== undefined) return existing
  const created: SessionQueue = {
    running: false,
    pending: undefined,
    controller: undefined,
    seen: new Set<number>(),
    completed: 0,
    failed: 0,
    skipped: 0,
  }
  queues.set(sessionId, created)
  return created
}

/** Whether a digest for this turn is already in flight or queued. */
export function isDigestScheduled(sessionId: string, turn: number): boolean {
  const queue = queues.get(sessionId)
  if (queue === undefined) return false
  if (queue.pending?.turn === turn) return true
  return queue.running && queue.seen.has(turn)
}

/** Queue depth for `/ctx-digest status` (0 or 1). */
export function digestQueueDepth(sessionId: string): number {
  const queue = queues.get(sessionId)
  if (queue === undefined) return 0
  return (queue.running ? 1 : 0) + (queue.pending === undefined ? 0 : 1)
}

/** Per-session scheduler counters. */
export interface DigestSchedulerStats {
  readonly completed: number
  readonly failed: number
  readonly skipped: number
  readonly depth: number
}

/** Counters for one session. */
export function digestSchedulerStats(sessionId: string): DigestSchedulerStats {
  const queue = queues.get(sessionId)
  if (queue === undefined) return { completed: 0, failed: 0, skipped: 0, depth: 0 }
  return {
    completed: queue.completed,
    failed: queue.failed,
    skipped: queue.skipped,
    depth: (queue.running ? 1 : 0) + (queue.pending === undefined ? 0 : 1),
  }
}

/**
 * Queue one turn for background digesting. Returns immediately — the caller is
 * `turn/end`, which must not block.
 * @param job - the turn, its messages, and the auxiliary call.
 * @returns whether the job was accepted (false = duplicate, other turn in flight, or already cached).
 */
export function scheduleTurnDigest(job: DigestJob): boolean {
  const queue = queueOf(job.sessionId)
  const store = job.store ?? digestStoreFor(job.sessionId)
  if (job.messages.length === 0) { queue.skipped += 1; return false }
  if (store.entryForIds(job.messages.map(message => message.id)) !== undefined) {
    queue.skipped += 1
    return false
  }
  if (queue.seen.has(job.turn) || queue.pending?.turn === job.turn) { queue.skipped += 1; return false }
  if (queue.running) {
    // Depth 1: a busy session drops the new turn instead of stacking (the next
    // compaction falls back to the Host summarizer for it).
    queue.pending = job
    queue.seen.add(job.turn)
    return true
  }
  queue.seen.add(job.turn)
  void runQueue(job.sessionId, job, store)
  return true
}

async function runQueue(sessionId: string, job: DigestJob, store: DigestStore): Promise<void> {
  const queue = queueOf(sessionId)
  let current: DigestJob | undefined = job
  while (current !== undefined) {
    queue.running = true
    const controller = new AbortController()
    queue.controller = controller
    try {
      const entry = await digestTurn(current.messages, {
        turn: current.turn,
        chunkMaxTokens: current.config.chunkMaxTokens,
        concurrency: current.config.concurrency,
        budgetMs: current.config.budgetMs,
        model: current.model,
        ...(current.ask === undefined ? {} : { ask: current.ask }),
        ...(current.now === undefined ? {} : { now: current.now }),
      }, controller.signal)
      if (entry !== null && !controller.signal.aborted) {
        store.put(entry)
        queue.completed += 1
      } else {
        queue.skipped += 1
      }
    } catch {
      queue.failed += 1
    } finally {
      queue.running = false
      queue.controller = undefined
    }
    current = queue.pending
    queue.pending = undefined
  }
}

/** Abort in-flight work and forget the queue (session dispose / plugin unload). */
export function releaseSessionDigests(sessionId: string): void {
  const queue = queues.get(sessionId)
  if (queue === undefined) return
  queue.controller?.abort()
  queue.pending = undefined
  queue.running = false
  queue.controller = undefined
  queues.delete(sessionId)
}

/** Test seam: abort and forget every queue. */
export function resetDigestScheduler(): void {
  for (const sessionId of [...queues.keys()]) releaseSessionDigests(sessionId)
}

/** Await the in-flight job of one session (tests and `/ctx-digest run`). */
export async function waitForDigestIdle(sessionId: string): Promise<void> {
  for (;;) {
    const queue = queues.get(sessionId)
    if (queue === undefined || (!queue.running && queue.pending === undefined)) return
    await new Promise<void>((resolve) => { setTimeout(resolve, 5) })
  }
}

type LlmLike = {
  stream: (request: {
    provider: string
    model: string
    system?: string
    temperature?: number
    reasoningEffort?: string
    maxTokens?: number
    signal?: AbortSignal
    messages: readonly { readonly role: 'user', readonly content: readonly { readonly type: 'text', readonly text: string }[] }[]
  }) => AsyncIterable<{ readonly type: string, readonly text?: string }>
}

function textOfDeltas(deltas: AsyncIterable<{ readonly type: string, readonly text?: string }>): Promise<string> {
  return (async () => {
    let text = ''
    for await (const delta of deltas) {
      if (typeof delta.text === 'string') text += delta.text
    }
    return text
  })()
}

/**
 * Build the auxiliary call for one session.
 *
 * `aux` routes to the fold endpoints (the same LAN side channel the narrative
 * fold uses); `main` routes to the session's own model through `ctx.llm` when
 * the routed header can be resolved. Any missing piece returns `undefined`,
 * which simply leaves the turn undigested (compaction then falls back).
 * @param ctx - host context (llm + side-channel transport).
 * @param sediment - the folded settings document.
 * @param config - resolved digest knobs.
 * @param route - optional resolved session route for `main`.
 * @returns the ask function and the model identity recorded with the digest.
 */
export function buildDigestAsk(
  ctx: Context,
  sediment: SedimentSettings | undefined,
  config: DigestConfig,
  route?: { readonly provider?: string, readonly model?: string },
  sessionId?: string,
): { readonly ask?: DigestAsk, readonly model: string } {
  if (config.providerKind === 'aux') {
    const mode = sediment?.foldMode
    if (mode !== 'host' && mode !== 'direct') return { model: 'rule-only' }
    const useStrata = config.chunkMaxTokens <= FOLD_TIER_LIMITS.strataMax
    const provider = useStrata ? sediment?.foldStrataProvider : sediment?.foldLocal35Provider
    const model = useStrata ? sediment?.foldStrataModel : sediment?.foldLocal35Model
    // Same per-mode rule as the FoldRouter: an empty tier pair is a VALID host
    // configuration (SideChannel resolves the host's current default model),
    // while a direct call is hopeless without a model of its own.
    if (mode === 'direct' && (model?.trim().length ?? 0) === 0) return { model: 'rule-only' }
    const channel = new SideChannel(ctx, {
      estimatorMode: mode,
      // Absent, not undefined (exactOptionalPropertyTypes): an empty host tier
      // is resolved by the transport against the host default model.
      ...(provider === undefined ? {} : { estimatorProvider: provider }),
      ...(model === undefined ? {} : { estimatorModel: model }),
      ...(sediment?.foldBaseUrl === undefined ? {} : { estimatorBaseUrl: sediment.foldBaseUrl }),
      ...(sediment?.foldBaseUrlKey === undefined ? {} : { estimatorApiKey: sediment.foldBaseUrlKey }),
      ...(sessionId === undefined ? {} : { sessionId }),
    }, { timeoutMs: 12_000, maxTokens: 300 })
    return {
      model: (provider?.trim().length ?? 0) > 0 && (model?.trim().length ?? 0) > 0
        ? `aux:${provider}/${model}`
        : 'aux:host-default',
      ask: (prompt, signal) => channel.ask({ system: prompt.system, user: prompt.user, signal }),
    }
  }
  if (route?.provider === undefined || route.model === undefined) return { model: 'rule-only' }
  const provider = route.provider
  const model = route.model
  return {
    model: `main:${provider}/${model}`,
    ask: async (prompt, signal) => {
      try {
        const llm = ctx.get('llm') as LlmLike | undefined
        if (llm === undefined) return undefined
        const text = await textOfDeltas(llm.stream({
          provider,
          model,
          system: prompt.system,
          temperature: 0,
          maxTokens: 300,
          ...(sessionId === undefined ? {} : { sessionId: sessionId as never }),
          messages: [{ role: 'user', content: [{ type: 'text', text: prompt.user }] }],
          signal,
        }))
        return text
      } catch {
        return undefined
      }
    },
  }
}

/** Resolve the digest ask for a session from its live settings. */
export function digestAskFor(
  ctx: Context,
  sessionId: string,
  sediment: SedimentSettings | undefined,
  route?: { readonly provider?: string, readonly model?: string },
): { readonly ask?: DigestAsk, readonly model: string } {
  return buildDigestAsk(ctx, sediment, digestConfigFor(sessionId), route, sessionId)
}
