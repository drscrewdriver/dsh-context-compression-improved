/**
 * `/ctx-lean status` — what the savings tier actually costs right now
 * (plan cci-breakpoint-hot-compression Phase 6, task_63; spec §五 F6).
 *
 * The command exists because the tier is only honest if its state can be read
 * back: which trigger policy is in force (`lean` or the takeover bands), what the
 * ratio watermark and retained tail are, how many tools were really masked
 * (`trimmed/requested` — a name that could not be trimmed must show), whether the
 * standing prompt prose is gone, and whether PTC presentation was touched (it
 * never is).
 *
 * @module runtime/lean-command
 */
import type { Context } from '@deepseek-ai/cordis'
import { registerCommand, sessionIdOfAgent } from './digest/command-port.ts'
import { profileForSession, sessionSedimentFor, takeoverConfigFor } from './digest/runtime.ts'
import { resolveLeanView, type LeanView } from './lean/active.ts'
import { leanSurfaceForId } from './lean/surface.ts'

/** Registered command name. */
export const LEAN_COMMAND_NAME = 'ctx-lean'

/** Usage block for an unrecognized invocation. */
export const LEAN_COMMAND_USAGE = [
  'Usage: /ctx-lean [status]',
  '  status   savings tier: trigger policy, ratio watermark, tool mask, prompt cost',
].join('\n')

/** One parsed invocation. */
export type LeanCommandArgs = { readonly op: 'status' }

/**
 * Parse the raw argument string (`status` is the default).
 * @param rawInput - everything after the command name.
 * @returns the subcommand, or `undefined` = usage error.
 */
export function parseLeanCommandArgs(rawInput: string): LeanCommandArgs | undefined {
  const tokens = rawInput.trim().toLowerCase().split(/\s+/u).filter(token => token !== '')
  if (tokens.length === 0) return { op: 'status' }
  if (tokens.length === 1 && tokens[0] === 'status') return { op: 'status' }
  return undefined
}

/** The surface fields the status line reads. */
export interface LeanSurfaceLike {
  readonly requested: readonly string[]
  readonly trimmed: readonly string[]
  readonly blocked: readonly string[]
  readonly skipped: readonly string[]
}

/** Everything the status line needs. */
export interface LeanCommandDeps {
  readonly sessionId: string
  /** Effective lean view for this session. */
  readonly view: LeanView
  /** Resolved profile (`profileForSession`). */
  readonly profile: string
  /** `compactRetainTokens` — the retained tail the row/engine asks for. */
  readonly retainTokens: number
  /** The live tool-mask outcome, when one has been installed this session. */
  readonly surface?: LeanSurfaceLike
}

/**
 * Build the one-line state report (the contract other tests assert on).
 *
 * Format (spec F6):
 * `profile=savings lean=on ratio=0.25 retain=20000 denied=3/3 promptfree=on ptc=untouched`
 * @param deps - resolved session state.
 * @returns the multi-line report.
 */
export function formatLeanStatus(deps: LeanCommandDeps): string {
  const view = deps.view
  const requested = deps.surface?.requested.length ?? view.deny.length
  const trimmed = deps.surface === undefined ? (view.active ? requested : 0) : deps.surface.trimmed.length
  const line = [
    `profile=${deps.profile}`,
    `lean=${view.active ? 'on' : 'off'}`,
    `ratio=${view.ratio.toFixed(2)}`,
    `retain=${String(deps.retainTokens)}`,
    `denied=${String(trimmed)}/${String(requested)}`,
    `promptfree=${view.active && view.promptFree ? 'on' : 'off'}`,
    // This plugin never calls `tools.presentAs`: the deployment presentation is
    // the Host's decision, which is what "not forcing PTC" means (spec F5).
    'ptc=untouched',
  ].join(' ')
  const lines = ['ctx-lean status:', `  ${line}`]
  if (deps.surface !== undefined) {
    const blocked = deps.surface.blocked
    const skipped = deps.surface.skipped
    if (blocked.length > 0) lines.push(`  untrimmed (agent-plane/reserved): ${blocked.join(', ')}`)
    if (skipped.length > 0) lines.push(`  unknown (skipped): ${skipped.join(', ')}`)
  }
  lines.push(`  why: ${view.reason}`)
  lines.push('  timing: 阈值/行 config 重启生效；工具面/提示词在下一次装配即时生效')
  return lines.join('\n')
}

/**
 * Mount `/ctx-lean`. Never throws: a host without the `commands` registry simply
 * runs without the command.
 * @param ctx - host context.
 */
export function registerLeanCommand(ctx: Context): void {
  registerCommand(ctx, {
    name: LEAN_COMMAND_NAME,
    description: 'Savings tier (lean) state: trigger policy, ratio watermark, tool mask, prompt cost',
    definitionId: 'dsh-context-compression-improved/ctx-lean',
    createHandler: () => async (invocation) => {
      const rawInput = typeof invocation.rawInput === 'string' ? invocation.rawInput : ''
      const args = parseLeanCommandArgs(rawInput)
      if (args === undefined) return { kind: 'error' as const, text: LEAN_COMMAND_USAGE }
      const sessionId = sessionIdOfAgent(invocation.agent)
      if (sessionId === undefined) {
        return { kind: 'error' as const, text: 'ctx-lean: no session is attached to this invocation' }
      }
      const profile = profileForSession(sessionId)
      const view = resolveLeanView(sessionSedimentFor(sessionId), profile)
      const policy = takeoverConfigFor(sessionId)
      return {
        kind: 'success' as const,
        text: formatLeanStatus({
          sessionId,
          view,
          profile,
          retainTokens: policy.retainTokens,
          ...(leanSurfaceForId(sessionId) === undefined ? {} : { surface: leanSurfaceForId(sessionId) as LeanSurfaceLike }),
        }),
      }
    },
  })
}