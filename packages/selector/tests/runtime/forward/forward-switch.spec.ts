/**
 * `sediment.forwardEnabled` — the cci-side switch for the progress-board
 * forward view (plan cci-forward-task-reference).
 *
 * The feature used to have no switch of its own: it was gated only by whether
 * the `progressAnchor` service existed and the session board was enabled. This
 * suite pins the switch's three obligations:
 *
 *  1. default ON, so an unconfigured host keeps the behaviour it had;
 *  2. OFF means the board is never READ (spy count 0), not merely ignored;
 *  3. OFF is recorded as its own skip reason (`disabled`), so the decision index
 *     never misattributes the absence to the provider.
 */
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import {
  ToolCallId as CallId,
  createMessage,
  createUserMessage,
  createToolResultMessage,
} from '@deepseek-ai/dsh-llm'
import SessionStore, { Session, SessionId, canonicalHeader } from '@deepseek-ai/dsh-session'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import TokenMeter from '@deepseek-ai/dsh-token-meter'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import ToolResultPruner from '../../../src/pruner.ts'
import { DEFAULT_CONTEXT_COMPRESSION_SETTINGS } from '../../../src/runtime/config.ts'
import { readTurnTailDecisions } from '../../../src/runtime/turntail-index.ts'

const MODEL = 'deepseek-v4-flash'
const RUN = `${String(process.pid)}-${Date.now().toString(36)}`

/** Minimal anchor service: counts `get` calls so "never read" is observable. */
function anchorService(counter: { reads: number }): Record<string, unknown> {
  return {
    version: 1,
    get: (sid: string) => {
      counter.reads += 1
      return {
        version: 1,
        revision: 3,
        sessionId: sid,
        board: {
          enabled: true,
          summary: { total: 2, done: 0, doing: 1, todo: 1, blocked: 0, percent: 0 },
          inFlight: [{ id: 'a', title: '补齐开关', status: 'doing', percent: 10, current: '', next: '跑门禁' }],
        },
        time: { startedAt: 0, steps: 1, etaBasis: 'none' },
      }
    },
    list: () => [],
  }
}

interface Harness {
  readonly ctx: Context
  readonly counter: { reads: number }
}

/**
 * Mount a real pruner whose frozen settings document carries `forwardEnabled`.
 * @param forwardEnabled - the persisted switch value.
 * @returns the context and the anchor read counter.
 */
async function harness(forwardEnabled: boolean): Promise<Harness> {
  const ctx = new Context()
  await ctx.plugin(SessionStore).await()
  await ctx.plugin(SystemPrompt).await()
  await ctx.plugin(ToolRuntime).await()
  await ctx.plugin(SessionProjectionRegistry).await()
  await ctx.plugin(TokenMeter).await()
  const counter = { reads: 0 }
  const service = anchorService(counter)
  // A COMPLETE document: `parseContextCompressionSettings` rejects a thin one
  // and the pruner then freezes the session losslessly off, which would make
  // this suite test the fallback instead of the switch.
  const doc = {
    ...structuredClone(DEFAULT_CONTEXT_COMPRESSION_SETTINGS),
    sediment: {
      ...structuredClone(DEFAULT_CONTEXT_COMPRESSION_SETTINGS.sediment),
      enabled: true,
      mode: 'mechanical' as const,
      forwardEnabled,
    },
  }
  await ctx.plugin({
    name: 'test/fake-settings',
    apply(settingsCtx) {
      settingsCtx.provide('settings', {
        describe: () => [{ ns: 'context-compression-improved-bundle', value: doc }],
        get: () => doc,
      })
    },
  }).await()
  await ctx.plugin({
    name: 'test/fake-progress-union',
    apply(anchorCtx) {
      anchorCtx.provide('progressAnchor', service)
    },
  }).await()
  await ctx.plugin(ToolResultPruner, { profile: 'balanced' }).await()
  return { ctx, counter }
}

/** A completed turn with one oversized tool result, so a card can land. */
function endingSession(ctx: Context, id: string): Session {
  // A LIVE session (`sessions.create`): the card's onLanded flush is a no-op on
  // a detached `Session.create` instance and the run rejects as an unhandled
  // error, which would mask the assertion this suite is about.
  const session = ctx.sessions.create(SessionId(id))
  const callId = CallId('call-1')
  session.append('turn/start', { turn: 1 })
  session.append('request/header', {
    reason: 'initial',
    header: canonicalHeader({ config: { provider: 'deepseek', model: MODEL } }),
  })
  session.append('user/message', createUserMessage({
    content: [{ type: 'text', text: '把开关补上' }],
    source: { kind: 'user' },
  }), { surfaceOp: 'append' })
  session.append('step/start', { turn: 1, step: 1 })
  session.append('assistant/message', {
    stream: [],
    turn: 1,
    step: 1,
    message: createMessage({
      role: 'assistant',
      content: [{ type: 'tool-call', id: callId, name: 'bash', arguments: '{}' }],
      source: { kind: 'model', provider: 'deepseek', model: MODEL },
    }),
  }, { surfaceOp: 'append' })
  session.append('tool/call', { turn: 1, step: 1, callId, name: 'bash', arguments: '{}' })
  session.append('tool/result', {
    turn: 1,
    step: 1,
    message: createToolResultMessage({
      callId,
      content: [{ type: 'text', text: 'x'.repeat(6_000) }],
      isError: false,
    }),
  }, { surfaceOp: 'append' })
  session.append('step/end', { turn: 1, step: 1 })
  session.append('step/start', { turn: 1, step: 2 })
  session.append('assistant/message', {
    stream: [],
    turn: 1,
    step: 2,
    message: createMessage({
      role: 'assistant',
      content: [{ type: 'text', text: 'Done.' }],
      source: { kind: 'model', provider: 'deepseek', model: MODEL },
    }),
  }, { surfaceOp: 'append' })
  session.append('turn/end', { turn: 1, reason: { kind: 'completed' } } as never)
  return session
}

function seamOf(pruner: unknown): (session: Session) => void {
  return (session: Session): void => {
    ;(pruner as { sedimentTurnEnd: (target: Session) => void }).sedimentTurnEnd(session)
  }
}

describe('sediment.forwardEnabled', () => {
  it('reads the board and records a forward block when the switch is on (default)', async () => {
    const { ctx, counter } = await harness(true)
    const id = `forward-on-${RUN}`
    const session = endingSession(ctx, id)
    seamOf(ctx.toolResultPruner)(session)

    expect(counter.reads).toBeGreaterThan(0)
    const decisions = readTurnTailDecisions(id, { limit: 1 })
    expect(decisions).toHaveLength(1)
    expect(decisions[0]?.forward?.skipped).toBeUndefined()
    expect(decisions[0]?.cardSections ?? []).toContain('forward')
  })

  it('never reads the board when the switch is off, and records `disabled`', async () => {
    const { ctx, counter } = await harness(false)
    const id = `forward-off-${RUN}`
    const session = endingSession(ctx, id)
    seamOf(ctx.toolResultPruner)(session)

    expect(counter.reads).toBe(0)
    const decisions = readTurnTailDecisions(id, { limit: 1 })
    expect(decisions).toHaveLength(1)
    expect(decisions[0]?.forward?.skipped).toBe('disabled')
    expect(decisions[0]?.cardSections ?? []).not.toContain('forward')
  })
})
