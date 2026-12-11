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
  lastCompactionFor,
  setDigestForceLive,
  type DigestConfig,
  type LastCompactionRecord,
} from './digest/runtime.ts'
import type { DigestStore } from './digest/store.ts'
import { digestMessagesTokens, type DigestMessage } from './digest/types.ts'

/** Registered command name (`name !== 'compact'`: the Host owns that one). */
export const COMPACT_COMMAND_NAME = 'ctx-compact'

/** Usage block returned for every unrecognized invocation. */
export const COMPACT_COMMAND_USAGE = [
  'Usage: /ctx-compact [dry|now|auto|status]',
  '  dry     plan only: denoise + chunk + expected saving (writes nothing)',
  '  now     ignore the digest cache and summarize this region live',
  '  auto    respect the cache (default; equals the host /compact)',
  '  status  last compaction: route, coverage, saving, fallback reason',
].join('\n')

/** One parsed subcommand. */
export type CompactCommandArgs =
  | { readonly op: 'dry' }
  | { readonly op: 'now' }
  | { readonly op: 'auto' }
  | { readonly op: 'status' }

/**
 * Parse the raw argument string.
 * @param rawInput - everything after the command name.
 * @returns the subcommand (`auto` when empty), or `undefined` = usage error.
 */
export function parseCompactCommandArgs(rawInput: string): CompactCommandArgs | undefined {
  const tokens = rawInput.trim().toLowerCase().split(/\s+/u).filter(token => token !== '')
  if (tokens.length === 0) return { op: 'auto' }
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

function statusReport(deps: CompactCommandDeps): string {
  const record = (deps.lastRecorded ?? (() => lastCompactionFor(deps.sessionId)))()
  const stats = deps.store.stats()
  const lines = [
    'ctx-compact status:',
    `  digest: ${deps.config.enabled ? 'on' : 'off'} (${deps.config.providerKind}), 覆盖阈值 ${String(Math.round(deps.config.coverageMin * 100))}%`,
    `  cache: 活跃 ${String(stats.active)} turns / 已归档 ${String(stats.archived)}, 预压 ${String(stats.activeTokens)} tok`,
    `  force-live pending: ${isDigestForceLive(deps.sessionId) ? 'yes' : 'no'}`,
    `  protected-user: ${deps.config.protectedUserEnabled ? 'on (逐字人类消息进摘要, 脱敏)' : 'off'}`,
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
    inputHint: '[dry|now|auto|status]',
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
