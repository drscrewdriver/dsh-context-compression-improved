/**
 * Segment-card apply at the turn-end seam (plan cci-breakpoint-hot-compression,
 * task_16 / task_18 / task_19).
 *
 * The contract under test, all three parts at once:
 *  - the CACHED text is what lands (no recompute at the seam),
 *  - the publication is the standard transaction (one `compaction/prune`
 *    manifest, then ONE `user/message` with `surfaceOp: replace`),
 *  - accounting is written (savings ledger, cut index, rewrite audit with
 *    component `segment-card`), and the seqs go into the registry so the
 *    whole-turn card cannot re-shadow them (task_20).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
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
  SessionSeq,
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
import { COMPRESSION_AUDIT_PREFIX, type CompressionAuditRecord } from '../../../src/runtime/audit.ts'
import { segmentCounters } from '../../../src/runtime/breakpoint/stats.ts'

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

function captureAudit(ctx: Context): { records(): CompressionAuditRecord[] } {
  const info = vi.spyOn(ctx.logger, 'info').mockImplementation(() => ctx.logger)
  return {
    records: () => info.mock.calls.flatMap((call) => {
      const line = String(call[0])
      return line.startsWith(COMPRESSION_AUDIT_PREFIX)
        ? [JSON.parse(line.slice(COMPRESSION_AUDIT_PREFIX.length)) as CompressionAuditRecord]
        : []
    }),
  }
}

/** One OPEN turn with a human message and a large tool round. */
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

/**
 * The seam faces the test needs. Reaching them through a cast keeps the
 * production class from growing a public surface it does not want.
 */
interface PrunerSeams {
  precomputeSegmentDraftsFor(session: Session): void
  applySegmentDrafts(
    session: Session,
    settings: unknown,
    events: unknown,
    seam: 'turn-end' | 'pre-step',
  ): readonly number[]
  segmentCaches: Map<string, { size(sessionId: string): number }>
  segmentRegistry: { read(sessionId: string): ReadonlySet<number> }
}

function seamsOf(pruner: unknown): PrunerSeams {
  return pruner as PrunerSeams
}

/** Minimal settings view: the seam reads `profile` and `sediment` only. */
function settingsWith(sediment: Record<string, unknown>): Record<string, unknown> {
  return { profile: 'balanced', sediment: { enabled: true, segmentMinTokens: 1_000, ...sediment } }
}

afterEach(async () => {
  for (const ctx of activeContexts.splice(0)) await ctx.fiber.dispose()
})

describe('segment apply at turn/end', () => {
  it('lands the cached text through the standard transaction and books it', async () => {
    const ctx = await runtimeContext()
    await ctx.plugin(TestSettings).await()
    await ctx.plugin(LegacyNamespaceRegistrar).await()
    await ctx.settings.update(nsBrand(CONTEXT_COMPRESSION_SETTINGS_NAMESPACE), {
      profile: 'balanced',
      sediment: { enabled: true, segmentMinTokens: 1_000 },
    })
    const audit = captureAudit(ctx)
    await ctx.plugin(ToolResultPruner, { profile: 'balanced' }).await()
    const pruner = ctx.toolResultPruner
    const seams = seamsOf(pruner)
    const session = Session.create(SessionId('segment-apply'))
    appendOpenToolTurn(session, 1, 'tool output line\n'.repeat(400))

    seams.precomputeSegmentDraftsFor(session)
    const cache = seams.segmentCaches.get(String(session.id))
    expect(cache?.size(String(session.id))).toBe(1)
    const draftText = (cache as unknown as { list(id: string, now: number): { text: string, startSeq: number, endSeq: number }[] })
      .list(String(session.id), Date.now())[0]
    expect(draftText).toBeDefined()
    const before = sessionEvents(session).length

    const landed = seams.applySegmentDrafts(
      session,
      settingsWith({}) as never,
      sessionEvents(session),
      'turn-end',
    )

    expect(landed.length).toBe(2)
    const events = sessionEvents(session)
    expect(events.length).toBe(before + 2)
    expect(events.at(-2)?.type).toBe('compaction/prune')
    const replacement = events.at(-1)
    expect(replacement?.type).toBe('user/message')
    expect(replacement?.surfaceOp).toEqual({
      op: 'replace',
      startSeq: draftText?.startSeq,
      endSeq: draftText?.endSeq,
    })
    // Cached text, not a recompute: the card body and pointer are the draft's.
    // A real Session normalizes `user/message` data to the message itself.
    const landedData = replacement?.data as { content?: Array<{ type: string, text?: string }> }
    expect(landedData.content?.[0]).toMatchObject({ type: 'text', text: draftText?.text })
    expect(cache?.size(String(session.id))).toBe(0)
    const registered = seams.segmentRegistry.read(String(session.id))
    for (const seq of landed) expect(registered.has(seq)).toBe(true)
    expect(segmentCounters(String(session.id)).applied).toBe(1)
    expect(segmentCounters(String(session.id)).precomputed).toBe(1)
    expect(audit.records()).toContainEqual(expect.objectContaining({
      kind: 'rewrite',
      component: 'segment-card',
      reducer: 'mechanical-segment-card',
      measurementBasis: 'characters',
    }))
  })

  it("applyAt='pre-step' does nothing at the turn-end seam", async () => {
    const ctx = await runtimeContext()
    await ctx.plugin(TestSettings).await()
    await ctx.plugin(LegacyNamespaceRegistrar).await()
    await ctx.settings.update(nsBrand(CONTEXT_COMPRESSION_SETTINGS_NAMESPACE), {
      profile: 'balanced',
      sediment: { enabled: true, segmentMinTokens: 1_000 },
    })
    await ctx.plugin(ToolResultPruner, { profile: 'balanced' }).await()
    const seams = seamsOf(ctx.toolResultPruner)
    const session = Session.create(SessionId('segment-apply-pre-step'))
    appendOpenToolTurn(session, 1, 'tool output line\n'.repeat(400))
    seams.precomputeSegmentDraftsFor(session)
    const before = sessionEvents(session).length

    const landed = seams.applySegmentDrafts(
      session,
      settingsWith({ segmentApplyAt: 'pre-step' }) as never,
      sessionEvents(session),
      'turn-end',
    )

    expect(landed).toEqual([])
    expect(sessionEvents(session).length).toBe(before)
  })

  it('a draft whose span left the surface is dropped, never published (fail-open)', async () => {
    const ctx = await runtimeContext()
    await ctx.plugin(TestSettings).await()
    await ctx.plugin(LegacyNamespaceRegistrar).await()
    await ctx.settings.update(nsBrand(CONTEXT_COMPRESSION_SETTINGS_NAMESPACE), {
      profile: 'balanced',
      sediment: { enabled: true, segmentMinTokens: 1_000 },
    })
    await ctx.plugin(ToolResultPruner, { profile: 'balanced' }).await()
    const seams = seamsOf(ctx.toolResultPruner)
    const session = Session.create(SessionId('segment-apply-stale'))
    appendOpenToolTurn(session, 1, 'tool output line\n'.repeat(400))
    seams.precomputeSegmentDraftsFor(session)
    // Simulate another cut having swallowed the unit before the seam ran.
    const cache = seams.segmentCaches.get(String(session.id)) as unknown as {
      list(id: string, now: number): { startSeq: number, endSeq: number, text: string }[]
    }
    const draft = cache.list(String(session.id), Date.now())[0]
    if (draft === undefined) throw new Error('no draft to make stale')
    session.append('compaction/prune', {
      shadowedRange: { start: SessionSeq(draft.startSeq), end: SessionSeq(draft.endSeq) },
      shadowedSeqs: [SessionSeq(draft.startSeq), SessionSeq(draft.endSeq)],
      shadowedTokenCount: 1,
    })
    // Replace the unit's nodes with the prune's own node so they leave the surface.
    session.append('user/message', createUserMessage({
      content: [{ type: 'text', text: '已折叠' }],
      source: { kind: 'user' },
    }), {
      surfaceOp: {
        op: 'replace',
        startSeq: SessionSeq(draft.startSeq),
        endSeq: SessionSeq(draft.endSeq),
      },
      sourceEventSeqs: [SessionSeq(draft.startSeq), SessionSeq(draft.endSeq)],
    })
    const before = sessionEvents(session).length

    const landed = seams.applySegmentDrafts(
      session,
      settingsWith({}) as never,
      sessionEvents(session),
      'turn-end',
    )

    expect(landed).toEqual([])
    expect(sessionEvents(session).length).toBe(before)
    expect(segmentCounters(String(session.id)).expired).toBe(1)
  })
})