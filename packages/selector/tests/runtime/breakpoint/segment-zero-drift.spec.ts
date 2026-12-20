/**
 * Zero-drift assertion for the precompute half (plan
 * cci-breakpoint-hot-compression, task_10).
 *
 * The promise: `segmentPrecompute=false` and `segmentApplyAt='off'` append
 * NOTHING — and neither does a successful pass, because precompute holds no
 * session handle at all. The test drives the real seam method on a real Session
 * and counts every append, so a future refactor that "helpfully" lands the card
 * early fails here.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import {
  ToolCallId as CallId,
  createMessage,
  createUserMessage,
  createToolResultMessage,
} from '@deepseek-ai/dsh-llm'
import SessionStore, {
  Session,
  SessionId,
  canonicalHeader,
} from '@deepseek-ai/dsh-session'
import { type SettingsNamespace } from '@deepseek-ai/dsh-settings'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import TokenMeter from '@deepseek-ai/dsh-token-meter'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import ToolResultPruner, { CONTEXT_COMPRESSION_SETTINGS_NAMESPACE } from '../../../src/pruner.ts'
import { LegacySettingsProvider } from '../../helpers/legacy-settings/index.ts'
import { LegacyNamespaceRegistrar } from '../../helpers/legacy-namespace.ts'
import { sessionEvents } from '../../../src/runtime/session-events.ts'

const MODEL = 'deepseek-v4-flash'
const activeContexts: Context[] = []
const nsBrand = (value: string): SettingsNamespace => value as unknown as SettingsNamespace

class TestSettings extends LegacySettingsProvider {
  readonly writable = true
  private readonly stored: Record<string, unknown> = {}

  protected override load(): Promise<Record<string, unknown>> {
    return Promise.resolve(structuredClone(this.stored))
  }

  protected override persist(namespace: SettingsNamespace, section: Record<string, unknown>): Promise<void> {
    this.stored[namespace] = structuredClone(section)
    return Promise.resolve()
  }
}

async function runtimeContext(): Promise<Context> {
  const ctx = new Context()
  activeContexts.push(ctx)
  await ctx.plugin(SessionStore).await()
  await ctx.plugin(SystemPrompt).await()
  await ctx.plugin(ToolRuntime).await()
  await ctx.plugin(SessionProjectionRegistry).await()
  await ctx.plugin(TokenMeter).await()
  return ctx
}

/** One open turn: human message, a tool call and a large result. */
function appendOpenToolTurn(session: Session, turn: number, text: string): void {
  const callId = CallId(`call-${String(turn)}`)
  session.append('turn/start', { turn })
  if (session.requestHeader() === undefined) {
    session.append('request/header', {
      reason: 'initial',
      header: canonicalHeader({ config: { provider: 'deepseek', model: MODEL } }),
    })
  }
  session.append('user/message', createUserMessage({
    content: [{ type: 'text', text: `请处理第 ${String(turn)} 轮` }],
    source: { kind: 'user' },
  }), { surfaceOp: 'append' })
  session.append('step/start', { turn, step: 1 })
  session.append('assistant/message', {
    stream: [],
    turn,
    step: 1,
    message: createMessage({
      role: 'assistant',
      content: [{ type: 'tool-call', id: callId, name: 'bash', arguments: '{}' }],
      source: { kind: 'model', provider: 'deepseek', model: MODEL },
    }),
  }, { surfaceOp: 'append' })
  session.append('tool/call', { turn, step: 1, callId, name: 'bash', arguments: '{}' })
  session.append('tool/result', {
    turn,
    step: 1,
    message: createToolResultMessage({
      callId,
      content: [{ type: 'text', text }],
      isError: false,
    }),
  }, { surfaceOp: 'append' })
  session.append('step/end', { turn, step: 1 })
}

/** Reach the precompute half without widening the public surface. */
interface PrecomputeHalf {
  precomputeSegmentDraftsFor(session: Session): void
  segmentCaches: Map<string, { size(sessionId: string): number }>
  segmentPrecomputeAt: Map<string, number>
}

function halfOf(pruner: unknown): PrecomputeHalf {
  return pruner as PrecomputeHalf
}

afterEach(async () => {
  for (const ctx of activeContexts.splice(0)) await ctx.fiber.dispose()
})

describe('segment precompute never appends', () => {
  it('a successful pass renders a draft and appends nothing', async () => {
    const ctx = await runtimeContext()
    await ctx.plugin(TestSettings).await()
    await ctx.plugin(LegacyNamespaceRegistrar).await()
    await ctx.settings.update(nsBrand(CONTEXT_COMPRESSION_SETTINGS_NAMESPACE), {
      profile: 'balanced',
      sediment: { enabled: true, segmentMinTokens: 1_000, segmentMaxPerTurn: 2 },
    })
    await ctx.plugin(ToolResultPruner, { profile: 'balanced' }).await()
    const pruner = ctx.toolResultPruner
    const session = Session.create(SessionId('segment-zero-drift-pass'))
    appendOpenToolTurn(session, 1, 'tool output line\n'.repeat(400))
    const before = sessionEvents(session).length

    halfOf(pruner).precomputeSegmentDraftsFor(session)

    expect(sessionEvents(session).length).toBe(before)
    const cache = halfOf(pruner).segmentCaches.get(String(session.id))
    expect(cache?.size(String(session.id))).toBe(1)
  })

  it('segmentPrecompute=false costs nothing and caches nothing', async () => {
    const ctx = await runtimeContext()
    await ctx.plugin(TestSettings).await()
    await ctx.plugin(LegacyNamespaceRegistrar).await()
    await ctx.settings.update(nsBrand(CONTEXT_COMPRESSION_SETTINGS_NAMESPACE), {
      profile: 'balanced',
      sediment: { enabled: true, segmentPrecompute: false, segmentMinTokens: 1_000 },
    })
    await ctx.plugin(ToolResultPruner, { profile: 'balanced' }).await()
    const pruner = ctx.toolResultPruner
    const session = Session.create(SessionId('segment-zero-drift-off'))
    appendOpenToolTurn(session, 1, 'tool output line\n'.repeat(400))
    const before = sessionEvents(session).length

    halfOf(pruner).precomputeSegmentDraftsFor(session)

    expect(sessionEvents(session).length).toBe(before)
    expect(halfOf(pruner).segmentCaches.size).toBe(0)
  })

  it("segmentApplyAt='off' still precomputes but appends nothing", async () => {
    const ctx = await runtimeContext()
    await ctx.plugin(TestSettings).await()
    await ctx.plugin(LegacyNamespaceRegistrar).await()
    await ctx.settings.update(nsBrand(CONTEXT_COMPRESSION_SETTINGS_NAMESPACE), {
      profile: 'balanced',
      sediment: { enabled: true, segmentApplyAt: 'off', segmentMinTokens: 1_000 },
    })
    await ctx.plugin(ToolResultPruner, { profile: 'balanced' }).await()
    const pruner = ctx.toolResultPruner
    const session = Session.create(SessionId('segment-zero-drift-apply-off'))
    appendOpenToolTurn(session, 1, 'tool output line\n'.repeat(400))
    const before = sessionEvents(session).length

    halfOf(pruner).precomputeSegmentDraftsFor(session)

    expect(sessionEvents(session).length).toBe(before)
    const cache = halfOf(pruner).segmentCaches.get(String(session.id))
    expect(cache?.size(String(session.id))).toBe(1)
  })
})