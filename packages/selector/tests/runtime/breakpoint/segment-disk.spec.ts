/**
 * Opt-in disk mirror, wired (plan cci-breakpoint-hot-compression, task_22).
 *
 * Two claims beyond the pure store's own tests: a real precompute pass WRITES
 * the mirror when `segmentDiskCache=true`, and a later pruner instance MERGES
 * the surviving drafts back before it computes, so a restart-resumed long turn
 * keeps what it already rendered.
 */
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import {
  ToolCallId as CallId,
  createMessage,
  createUserMessage,
  createToolResultMessage,
} from '@deepseek-ai/dsh-llm'
import SessionStore, { Session, SessionId, canonicalHeader } from '@deepseek-ai/dsh-session'
import { type SettingsNamespace } from '@deepseek-ai/dsh-settings'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import TokenMeter from '@deepseek-ai/dsh-token-meter'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import ToolResultPruner, { CONTEXT_COMPRESSION_SETTINGS_NAMESPACE } from '../../../src/pruner.ts'
import { LegacySettingsProvider } from '../../helpers/legacy-settings/index.ts'
import { LegacyNamespaceRegistrar } from '../../helpers/legacy-namespace.ts'
import { segmentStorePath } from '../../../src/runtime/breakpoint/disk-cache.ts'

const MODEL = 'deepseek-v4-flash'
const SESSION_ID = 'segment-disk'
const activeContexts: Context[] = []
const nsBrand = (value: string): SettingsNamespace => value as unknown as SettingsNamespace

let previousHome: string | undefined
let home = ''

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

async function prunerWithDiskCache(): Promise<{ seams: {
  precomputeSegmentDraftsFor(session: Session): void
  segmentCaches: Map<string, { size(sessionId: string): number }>
} }> {
  const ctx = await runtimeContext()
  await ctx.plugin(TestSettings).await()
  await ctx.plugin(LegacyNamespaceRegistrar).await()
  await ctx.settings.update(nsBrand(CONTEXT_COMPRESSION_SETTINGS_NAMESPACE), {
    profile: 'balanced',
    sediment: { enabled: true, segmentDiskCache: true, segmentMinTokens: 1_000 },
  })
  await ctx.plugin(ToolResultPruner, { profile: 'balanced' }).await()
  return { seams: ctx.toolResultPruner as unknown as {
    precomputeSegmentDraftsFor(session: Session): void
    segmentCaches: Map<string, { size(sessionId: string): number }>
  } }
}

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

beforeEach(() => {
  previousHome = process.env.DSH_HOME
  home = mkdtempSync(join(tmpdir(), 'cci-segment-disk-'))
  process.env.DSH_HOME = home
})

afterEach(async () => {
  for (const ctx of activeContexts.splice(0)) await ctx.fiber.dispose()
  if (previousHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previousHome
  rmSync(home, { recursive: true, force: true })
})

describe('segmentDiskCache', () => {
  it('a precompute pass writes the mirror, and a later instance merges it back', async () => {
    const first = await prunerWithDiskCache()
    const session = Session.create(SessionId(SESSION_ID))
    appendOpenToolTurn(session, 1, 'tool output line\n'.repeat(400))
    first.seams.precomputeSegmentDraftsFor(session)

    const path = segmentStorePath(SESSION_ID)
    expect(existsSync(path)).toBe(true)
    const rows = readFileSync(path, 'utf8').trim().split(/\r?\n/u)
    expect(rows).toHaveLength(1)
    expect(JSON.parse(rows[0] as string)).toMatchObject({ sessionId: SESSION_ID, shape: 'plain' })

    // A NEW pruner (i.e. a restarted host) rehydrates before it computes; this
    // session has no open turn, so nothing is recomputed — the one draft can
    // only come from the mirror.
    const second = await prunerWithDiskCache()
    const resumed = Session.create(SessionId(SESSION_ID))
    second.seams.precomputeSegmentDraftsFor(resumed)
    expect(second.seams.segmentCaches.get(SESSION_ID)?.size(SESSION_ID)).toBe(1)
  })
})