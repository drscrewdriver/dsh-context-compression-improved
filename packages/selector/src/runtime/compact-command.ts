/**
 * `/ctx-compact [dry|now|auto|status]` — the "compress now" entry point.
 *
 * Mode ≡ summarizer × moment, so there is no extra `route` switch:
 *  - `dry`  — plan only: denoise + chunk + expected saving, ZERO writes;
 *  - `now`  — ignore the digest cache and summarize the region live;
 *  - `auto` — respect the cache (assembly when covered, Host summarizer otherwise);
 *  - `status` — what the last compaction did.
 *
 * The Host already owns the bare name `compact`, so this surface is prefixed
 * `ctx-` like the published `/ctx-summary`.
 *
 * @module runtime/compact-command
 */
import type { Context } from '@deepseek-ai/cordis'
import { chunkTurnMessages, DIGEST_MAX_CHUNKS } from './digest/chunk.ts'
import { buildSessionCommandPorts, registerCommand } from './digest/command-port.ts'
import { denoiseMessages } from './digest/denoise.ts'
import { collectTurnMessages, type DigestEvent } from './digest/ingest.ts'
import {
  isDigestForceLive,
  lastBandFor,
  lastCompactionFor,
  setDigestForceLive,
  takeoverConfigFor,
  type DigestConfig,
  type LastBandRecord,
  type LastCompactionRecord,
  type TakeoverConfig,
} from './digest/runtime.ts'
import type { DigestStore } from './digest/store.ts'
import { digestMessagesTokens, type DigestMessage } from './digest/types.ts'

/** Registered command name (`name !== 'compact'`: the Host owns that one). */
export const COMPACT_COMMAND_NAME = 'ctx-compact'

/** Usage block returned for every unrecognized invocation. */
export const COMPACT_COMMAND_USAGE = [
  'Usage: /ctx-compact [dry|now|auto|status|takeover on|off]',
  '  dry          plan only: denoise + chunk + expected saving (writes nothing)',
  '  now          ignore the digest cache and summarize this region live',
  '  auto         respect the cache (default; equals the host /compact)',
  '  status       last compaction: route, coverage, saving, fallback reason, band',
  '  takeover on  take over the global compaction band (same document as the settings page)',
  '  takeover off hand the trigger back to the Host engine',
].join('\n')

/** One parsed subcommand. */
export type CompactCommandArgs =
  | { readonly op: 'dry' }
  | { readonly op: 'now' }
  | { readonly op: 'auto' }
  | { readonly op: 'status' }
  | { readonly op: 'takeover', readonly enabled: boolean }

/**
 * Parse the raw argument string.
 * @param rawInput - everything after the command name.
 * @returns the subcommand (`auto` when empty), or `undefined` = usage error.
 */
export function parseCompactCommandArgs(rawInput: string): CompactCommandArgs | undefined {
  const tokens = rawInput.trim().toLowerCase().split(/\s+/u).filter(token => token !== '')
  if (tokens.length === 0) return { op: 'auto' }
  if (tokens.length === 2 && tokens[0] === 'takeover') {
    if (tokens[1] === 'on') return { op: 'takeover', enabled: true }
    if (tokens[1] === 'off') return { op: 'takeover', enabled: false }
    return undefined
  }
  if (tokens.length > 1) return undefined
  const head = tokens[0]
  if (head === 'dry' || head === 'now' || head === 'auto' || head === 'status') return { op: head }
  return undefined
}

/** Everything the command needs from the live session. */
export interface CompactCommandDeps {
  readonly sessionId: string
  readonly events: () => readonly DigestEvent[]
  readonly lastTurn: () => number | undefined
  readonly store: DigestStore
  readonly config: DigestConfig
  readonly lastRecorded?: () => LastCompactionRecord | undefined
  /** Active takeover policy (defaults to the process-wide registry). */
  readonly takeover?: () => TakeoverConfig
  /** Last band one takeover decision was resolved against. */
  readonly lastBand?: () => LastBandRecord | undefined
  /**
   * Persist `compactTakeover` into the same settings document the settings page
   * writes. Absent = observe-only host: the toggle still applies in memory.
   */
  readonly saveTakeover?: (enabled: boolean) => boolean | Promise<boolean>
  /** Hand the request to the Host compaction engine; absent = observe only. */
  readonly requestCompact?: (mode: 'now' | 'auto') => Promise<string> | string
}

function totals(messages: readonly DigestMessage[]): number {
  return digestMessagesTokens(messages)
}

/** Plan-only projection of one turn: what denoise + chunk would do. */
export function planTurn(
  messages: readonly DigestMessage[],
  config: DigestConfig,
): { raw: number, denoised: number, chunks: number, chunkTokens: readonly number[], oversize: number } {
  const denoised = denoiseMessages(messages)
  const chunks = chunkTurnMessages(denoised, {
    maxTokens: config.chunkMaxTokens,
    maxChunks: DIGEST_MAX_CHUNKS,
  })
  return {
    raw: totals(messages),
    denoised: totals(denoised),
    chunks: chunks.length,
    chunkTokens: chunks.map(chunk => chunk.tokens),
    oversize: chunks.filter(chunk => chunk.oversize).length,
  }
}

function dryReport(deps: CompactCommandDeps): string {
  const turn = deps.lastTurn()
  if (turn === undefined) return 'ctx-compact dry: 本会话还没有完成的 turn'
  const messages = collectTurnMessages(deps.events(), turn)
  if (messages.length === 0) return `ctx-compact dry: turn ${String(turn)} 没有可摘要的消息`
  const plan = planTurn(messages, deps.config)
  const saved = plan.raw - plan.denoised
  const pct = plan.raw === 0 ? 0 : Math.round((saved / plan.raw) * 100)
  return [
    `ctx-compact dry (turn ${String(turn)}): 只演算,未写盘`,
    `  消息 ${String(messages.length)} 条,去噪前 ${String(plan.raw)} tok → 去噪后 ${String(plan.denoised)} tok (省 ${String(saved)} tok / ${String(pct)}%)`,
    `  分块 ${String(plan.chunks)} 块 (上限 ${String(DIGEST_MAX_CHUNKS)}), 每块 ${plan.chunkTokens.map(token => String(token)).join('/')} tok, 超预算 ${String(plan.oversize)} 块`,
    `  预算: 单块 ≤${String(deps.config.chunkMaxTokens)} tok, 并发 ${String(deps.config.concurrency)}, 覆盖阈值 ${String(Math.round(deps.config.coverageMin * 100))}%`,
  ].join('\n')
}

/**
 * The `band:` line for `/ctx-compact status` (task_44 / spec E5).
 *
 * Absolute band: `mode=absolute trigger=… urgent=… retain=…` plus the window
 * facts when they are known. Every other mode names its reason instead of
 * printing watermarks it does not have.
 * @param record - last resolved band, when one has been recorded.
 * @param policy - current takeover policy (fallback when no band is recorded).
 * @param lastRoute - route of the last compaction, when it was a takeover.
 * @returns one line, no trailing newline.
 */
export function formatBandLine(
  record: LastBandRecord | undefined,
  policy: TakeoverConfig,
  lastRoute?: string,
): string {
  const suffix = lastRoute === undefined ? '' : ` · last route=${lastRoute}`
  if (record === undefined) {
    return `  band: mode=${policy.enabled ? 'unresolved' : 'delegate'} reason=${policy.enabled ? 'no-decision-yet' : 'takeover-off'}${suffix}`
  }
  if (record.mode !== 'absolute') {
    return `  band: mode=${record.mode} reason=${record.reason}${suffix}`
  }
  const parts = [
    `  band: mode=absolute`,
    `trigger=${String(record.trigger ?? policy.triggerTokens)}`,
    `urgent=${String(record.urgent ?? policy.urgentTokens)}`,
    `retain=${String(record.retain ?? policy.retainTokens)}`,
  ]
  const facts: string[] = []
  if (record.windowTokens !== undefined) facts.push(`window=${String(record.windowTokens)}`)
  if (record.reservedOutputTokens !== undefined) facts.push(`output=${String(record.reservedOutputTokens)}`)
  if (record.pressure !== undefined) facts.push(`pressure=${String(record.pressure)}`)
  return `${parts.join(' ')}${facts.length === 0 ? '' : ` (${facts.join(', ')})`}${suffix}`
}

/** Routes the takeover records: only these render a `last route=` suffix. */
const TAKEOVER_ROUTES: ReadonlySet<string> = new Set(['takeover-early', 'takeover-urgent', 'takeover-deferred'])

function statusReport(deps: CompactCommandDeps): string {
  const record = (deps.lastRecorded ?? (() => lastCompactionFor(deps.sessionId)))()
  const stats = deps.store.stats()
  const lines = [
    'ctx-compact status:',
    `  digest: ${deps.config.enabled ? 'on' : 'off'} (${deps.config.providerKind}), 覆盖阈值 ${String(Math.round(deps.config.coverageMin * 100))}%`,
    `  cache: 活跃 ${String(stats.active)} turns / 已归档 ${String(stats.archived)}, 预压 ${String(stats.activeTokens)} tok`,
    `  force-live pending: ${isDigestForceLive(deps.sessionId) ? 'yes' : 'no'}`,
    formatBandLine(
      (deps.lastBand ?? (() => lastBandFor(deps.sessionId)))(),
      (deps.takeover ?? (() => takeoverConfigFor(deps.sessionId)))(),
      record !== undefined && TAKEOVER_ROUTES.has(record.route) ? record.route : undefined,
    ),
  ]
  if (record === undefined) {
    lines.push('  last compaction: none recorded in this process')
    return lines.join('\n')
  }
  lines.push(`  last compaction: ${record.route}${record.reason === undefined ? '' : ` (${record.reason})`}`)
  if (record.route === 'assembled') {
    lines.push(`  coverage ${String(Math.round((record.coverage ?? 0) * 100))}%, 可压 ${String(record.compressibleSourceTokens ?? 0)} tok → ${String(record.compressibleOutTokens ?? 0)} tok, 直通 ${String(record.passthroughTokens ?? 0)} tok`)
    lines.push(`  预摘要 ${String(record.digestRuns ?? 0)} 段 / 现场 ${String(record.liveRuns ?? 0)} / 规则 ${String(record.ruleRuns ?? 0)}`)
  }
  return lines.join('\n')
}

/**
 * Execute one `/ctx-compact` subcommand.
 * @param args - parsed subcommand.
 * @param deps - live session access.
 * @returns command reply (never throws for a legal subcommand).
 */
export async function executeCompactCommand(
  args: CompactCommandArgs,
  deps: CompactCommandDeps,
): Promise<{ readonly kind: 'success' | 'error', readonly text: string }> {
  switch (args.op) {
    case 'dry':
      return { kind: 'success', text: dryReport(deps) }
    case 'status':
      return { kind: 'success', text: statusReport(deps) }
    case 'takeover': {
      const saved = await (deps.saveTakeover?.(args.enabled) ?? false)
      const head = `ctx-compact takeover: ${args.enabled ? 'on' : 'off'}`
      const effect = args.enabled
        ? '触发带即刻生效;行 config(是否换我们的引擎)需重启'
        : '触发带即刻回宿主;行 config 需重启回落'
      return {
        kind: 'success',
        text: saved
          ? `${head} (已写入设置文档;${effect})`
          : `${head} (本进程已生效;设置文档未写入,请在设置页保存;${effect})`,
      }
    }
    case 'now':
    case 'auto': {
      setDigestForceLive(deps.sessionId, args.op === 'now')
      if (deps.requestCompact === undefined) {
        return {
          kind: 'success',
          text: args.op === 'now'
            ? 'ctx-compact: 已置为忽略缓存(下一次压缩现场摘要);本宿主未暴露压缩入口,请用宿主 /compact 触发'
            : 'ctx-compact: 已置为尊重缓存(auto);本宿主未暴露压缩入口,请用宿主 /compact 触发',
        }
      }
      const text = await deps.requestCompact(args.op)
      return { kind: 'success', text }
    }
  }
}

/**
 * Mount `/ctx-compact`. Never throws: a host without the `commands` registry
 * (or one that rejects the definition) simply runs without the command.
 * @param ctx - host context.
 */
export function registerCompactCommand(ctx: Context): void {
  registerCommand(ctx, {
    name: COMPACT_COMMAND_NAME,
    description: 'Compress now: dry plan / ignore cache / respect cache / status (host owns bare /compact)',
    definitionId: 'dsh-context-compression-improved/ctx-compact',
    createHandler: scope => async (invocation) => {
      const rawInput = typeof invocation.rawInput === 'string' ? invocation.rawInput : ''
      const args = parseCompactCommandArgs(rawInput)
      if (args === undefined) return { kind: 'error' as const, text: COMPACT_COMMAND_USAGE }
      const ports = buildSessionCommandPorts(scope, invocation.agent)
      if (ports === undefined) {
        return { kind: 'error' as const, text: 'ctx-compact: no session is attached to this invocation' }
      }
      return await executeCompactCommand(args, ports.compact)
    },
  })
}
