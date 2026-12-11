/**
 * `/ctx-digest [status|run [n]|pause|resume|clear]` — the "prepare ahead"
 * entry point over the per-turn digest cache.
 *
 * `run` returns as soon as the turns are queued (`< 100ms`), because the whole
 * point of the feature is that summarization happens OFF the critical path; the
 * status numbers always read the durable cache, never a promise.
 *
 * @module runtime/digest-command
 */
import type { Context } from '@deepseek-ai/cordis'
import { buildSessionCommandPorts, registerCommand } from './digest/command-port.ts'
import { collectTurnMessages, type DigestEvent } from './digest/ingest.ts'
import {
  isDigestPaused,
  lastCompactionFor,
  setDigestPaused,
  type DigestConfig,
  type LastCompactionRecord,
} from './digest/runtime.ts'
import { digestQueueDepth, digestSchedulerStats, scheduleTurnDigest } from './digest/scheduler.ts'
import type { DigestStore } from './digest/store.ts'
import type { DigestAsk } from './digest/summarize.ts'

/** Registered command name. */
export const DIGEST_COMMAND_NAME = 'ctx-digest'

/** Usage block for unrecognized invocations. */
export const DIGEST_COMMAND_USAGE = [
  'Usage: /ctx-digest [status|run [n]|pause|resume|clear]',
  '  status    coverage, pre-compressed tokens, failures, hit rate, queue depth',
  '  run [n]   queue the newest n uncovered turns now (returns immediately)',
  '  pause     stop background digesting for this session',
  '  resume    resume background digesting for this session',
  '  clear     drop this session\'s digest cache',
].join('\n')

/** One parsed subcommand. */
export type DigestCommandArgs =
  | { readonly op: 'status' }
  | { readonly op: 'run', readonly count: number }
  | { readonly op: 'pause' }
  | { readonly op: 'resume' }
  | { readonly op: 'clear' }

/** Default number of turns `run` backfills. */
export const DIGEST_RUN_DEFAULT = 5

/** Hard ceiling on one `run` batch. */
export const DIGEST_RUN_MAX = 50

/**
 * Parse the raw argument string.
 * @param rawInput - everything after the command name.
 * @returns the subcommand (`status` when empty), or `undefined` = usage error.
 */
export function parseDigestCommandArgs(rawInput: string): DigestCommandArgs | undefined {
  const tokens = rawInput.trim().toLowerCase().split(/\s+/u).filter(token => token !== '')
  if (tokens.length === 0) return { op: 'status' }
  const [head, ...rest] = tokens
  if (rest.length === 0 && (head === 'status' || head === 'pause' || head === 'resume' || head === 'clear')) {
    return { op: head }
  }
  if (head === 'run') {
    if (rest.length === 0) return { op: 'run', count: DIGEST_RUN_DEFAULT }
    if (rest.length > 1) return undefined
    const count = Number.parseInt(rest[0] ?? '', 10)
    if (!Number.isSafeInteger(count) || count < 1 || count > DIGEST_RUN_MAX) return undefined
    return { op: 'run', count }
  }
  return undefined
}

/** Everything the command needs from the live session. */
export interface DigestCommandDeps {
  readonly sessionId: string
  readonly events: () => readonly DigestEvent[]
  /** Completed turns, oldest first. */
  readonly completedTurns: () => readonly number[]
  readonly store: DigestStore
  readonly config: DigestConfig
  readonly ask: () => { readonly ask?: DigestAsk, readonly model: string }
  readonly lastRecorded?: () => LastCompactionRecord | undefined
}

function percent(value: number): string {
  return `${String(Math.round(value * 100))}%`
}

function statusReport(deps: DigestCommandDeps): string {
  const stats = deps.store.stats()
  const scheduler = digestSchedulerStats(deps.sessionId)
  const turns = deps.completedTurns()
  const covered = turns.filter(turn => stats.turns.includes(turn)).length
  const { ask, model } = deps.ask()
  const record = (deps.lastRecorded ?? (() => lastCompactionFor(deps.sessionId)))()
  const hitRate = turns.length === 0 ? 0 : covered / turns.length
  return [
    'ctx-digest status:',
    `  digest: ${deps.config.enabled ? 'on' : 'off'}, 执行者 ${model} (${deps.config.providerKind})${ask === undefined ? ', 无可用辅助端点' : ''}`,
    `  排队: ${isDigestPaused(deps.sessionId) ? 'paused' : 'running'}, 队列深度 ${String(digestQueueDepth(deps.sessionId))} (完成 ${String(scheduler.completed)} / 失败 ${String(scheduler.failed)} / 跳过 ${String(scheduler.skipped)})`,
    `  活跃覆盖: ${String(covered)}/${String(turns.length)} turns (${percent(hitRate)}), 已预压 ${String(stats.activeTokens)} tok, 失败块 ${String(stats.failed)}`,
    `  已归档(被压缩吸收): ${String(stats.archived)} turns`,
    `  最近压缩: ${record === undefined ? 'none' : `${record.route}${record.reason === undefined ? '' : ` (${record.reason})`}`}`,
  ].join('\n')
}

function runReport(deps: DigestCommandDeps, count: number): string {
  const turns = deps.completedTurns()
  const { ask, model } = deps.ask()
  const queued: number[] = []
  const events = deps.events()
  for (let index = turns.length - 1; index >= 0 && queued.length < count; index -= 1) {
    const turn = turns[index]
    if (turn === undefined) continue
    const messages = collectTurnMessages(events, turn)
    if (messages.length === 0) continue
    const accepted = scheduleTurnDigest({
      sessionId: deps.sessionId,
      turn,
      messages,
      config: deps.config,
      ...(ask === undefined ? {} : { ask }),
      model,
      store: deps.store,
    })
    if (accepted) queued.push(turn)
  }
  if (queued.length === 0) {
    return `ctx-digest run: 没有新的可入队 turn (最近 ${String(Math.min(count, turns.length))} 个已覆盖或已在队列)`
  }
  return `ctx-digest run: 已入队 ${String(queued.length)} 个 turn (${queued.join(', ')}) — 后台执行,命令即刻返回`
}

/**
 * Execute one `/ctx-digest` subcommand.
 * @param args - parsed subcommand.
 * @param deps - live session access.
 * @returns command reply.
 */
export function executeDigestCommand(
  args: DigestCommandArgs,
  deps: DigestCommandDeps,
): { readonly kind: 'success' | 'error', readonly text: string } {
  switch (args.op) {
    case 'status':
      return { kind: 'success', text: statusReport(deps) }
    case 'run':
      return { kind: 'success', text: runReport(deps, args.count) }
    case 'pause':
      setDigestPaused(deps.sessionId, true)
      return { kind: 'success', text: 'ctx-digest: 本会话后台预摘要已暂停(压缩时仍会装配已有缓存)' }
    case 'resume':
      setDigestPaused(deps.sessionId, false)
      return { kind: 'success', text: 'ctx-digest: 本会话后台预摘要已恢复' }
    case 'clear': {
      deps.store.clear()
      return { kind: 'success', text: 'ctx-digest: 本会话预摘要缓存已清空(下次压缩回落宿主摘要)' }
    }
  }
}

/**
 * Mount `/ctx-digest`. Never throws; the background path is unaffected by a
 * missing command registry.
 * @param ctx - host context.
 */
export function registerDigestCommand(ctx: Context): void {
  registerCommand(ctx, {
    name: DIGEST_COMMAND_NAME,
    description: 'Per-turn digest: status / run [n] / pause / resume / clear',
    definitionId: 'dsh-context-compression-improved/ctx-digest',
    inputHint: '[status|run [n]|pause|resume|clear]',
    createHandler: scope => async (invocation) => {
      const rawInput = typeof invocation.rawInput === 'string' ? invocation.rawInput : ''
      const args = parseDigestCommandArgs(rawInput)
      if (args === undefined) return { kind: 'error' as const, text: DIGEST_COMMAND_USAGE }
      const ports = buildSessionCommandPorts(scope, invocation.agent)
      if (ports === undefined) {
        return { kind: 'error' as const, text: 'ctx-digest: no session is attached to this invocation' }
      }
      return executeDigestCommand(args, ports.digest)
    },
  })
}
