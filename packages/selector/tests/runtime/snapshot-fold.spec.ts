/**
 * Snapshot fold (deploy-level `snapshotFold`): earlier `runtime-context`
 * snapshots are superseded by the newest one, so they are de-duplicated
 * section by section instead of being copied into every later request.
 *
 * Pure planner first (exact rendered text), then the seam-level proof with a
 * real Session: old snapshots become one-line markers on the surface and the
 * newest one keeps every section.
 */
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import SessionStore, { Session, SessionId } from '@deepseek-ai/dsh-session'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import TokenMeter from '@deepseek-ai/dsh-token-meter'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import ToolResultPruner from '../../src/pruner.ts'
import { ContextCompressionSettingsSchema } from '../../src/runtime/config.ts'
import { planSnapshotFolds, renderFoldedSnapshot, snapshotSections } from '../../src/runtime/snapshot-fold.ts'
import { sessionEvents } from '../../src/runtime/session-events.ts'

type Loose = Record<string, unknown>

/** One host-shaped runtime-context snapshot. */
function snapshot(seq: number, sections: { name: string; text: string }[]): Loose {
  return {
    seq,
    type: 'user/message',
    data: {
      content: [{ type: 'text', text: `<system-reminder>\n${sections.map(s => s.text).join('\n\n')}\n</system-reminder>` }],
      source: { kind: 'runtime-context', form: 'snapshot', sections },
    },
  }
}

const staticSections = (): { name: string; text: string }[] => [
  { name: 'working-directory:current', text: 'Current working directory: "E:\\test".' },
  { name: 'sandbox:policy', text: 'Current DSH file policy: danger-full-access.' },
]

describe('snapshotSections', () => {
  it('reads host snapshots and ignores every other message', () => {
    expect(snapshotSections(snapshot(1, staticSections()) as never)?.map(s => s.name)).toEqual([
      'working-directory:current',
      'sandbox:policy',
    ])
    expect(snapshotSections({ seq: 2, type: 'user/message', data: { source: { kind: 'user' } } })).toBeNull()
    expect(snapshotSections({ seq: 3, type: 'tool/result', data: {} })).toBeNull()
  })
})

describe('planSnapshotFolds', () => {
  it('folds every superseded snapshot into a marker; the newest stays untouched', () => {
    const events = [snapshot(1, staticSections()), snapshot(2, staticSections()), snapshot(3, staticSections())]
    const plans = planSnapshotFolds(events as never, [1, 2, 3], { minSavedChars: 0 })
    expect(plans.map(plan => plan.seq)).toEqual([1, 2])
    for (const plan of plans) {
      expect(plan.sectionsKept).toEqual([])
      expect(plan.replacementText).toContain('[superseded runtime-context snapshot · seq')
      expect(plan.savedChars).toBeGreaterThan(0)
    }
  })

  it('keeps a discontinued section exactly once, in its newest snapshot', () => {
    const kickoffText = `<progress-board-kickoff>${'先建板并逐项搬运 tasks.md。'.repeat(40)}</progress-board-kickoff>`
    const kickoff = { name: 'progress-union-kickoff', text: kickoffText }
    const events = [
      snapshot(1, [...staticSections(), kickoff]),
      snapshot(2, [...staticSections(), kickoff]),
      snapshot(3, staticSections()),
      snapshot(4, staticSections()),
    ]
    const plans = planSnapshotFolds(events as never, [1, 2, 3, 4], { minSavedChars: 0 })
    const bySeq = new Map(plans.map(plan => [plan.seq, plan]))
    // seq 1 is fully superseded; seq 2 is the newest carrier of the kickoff.
    expect(bySeq.get(1)?.sectionsKept).toEqual([])
    expect(bySeq.get(2)?.sectionsKept).toEqual(['progress-union-kickoff'])
    expect(bySeq.get(2)?.replacementText).toContain('先建板')
    expect(bySeq.get(3)?.sectionsKept).toEqual([])
    // The kickoff text appears exactly once across all replacements.
    const kickoffCopies = plans.filter(plan => plan.replacementText.includes('先建板'))
    expect(kickoffCopies).toHaveLength(1)
  })

  it('ignores snapshots that are not on the surface and unreadable shapes', () => {
    const events = [
      snapshot(1, staticSections()),
      snapshot(2, staticSections()),
      { seq: 3, type: 'user/message', data: { source: { kind: 'runtime-context', form: 'snapshot' } } },
    ]
    expect(planSnapshotFolds(events as never, [3], { minSavedChars: 0 })).toEqual([])
    expect(planSnapshotFolds(events as never, [1, 2, 3], { minSavedChars: 0 })).toHaveLength(1)
  })

  it('does nothing with a single snapshot or when the batch is below the floor', () => {
    expect(planSnapshotFolds([snapshot(1, staticSections())] as never, [1], { minSavedChars: 0 })).toEqual([])
    const events = [snapshot(1, staticSections()), snapshot(2, staticSections())]
    // Each snapshot is only a few dozen chars; a 10k floor refuses the batch.
    expect(planSnapshotFolds(events as never, [1, 2], { minSavedChars: 10_000 })).toEqual([])
  })

  it('renders the marker plus every kept section body', () => {
    const text = renderFoldedSnapshot(9, [{ name: 'x', text: 'kept body' }])
    expect(text.startsWith('[superseded runtime-context snapshot · seq 9]')).toBe(true)
    expect(text).toContain('kept body')
    expect(renderFoldedSnapshot(9, [])).toBe('[superseded runtime-context snapshot · seq 9]')
  })
})

// ── Seam-level proof: real Session, real pruner ────────────────────────────

async function prunerContext(minSavedChars = 0): Promise<Context> {
  const ctx = new Context()
  await ctx.plugin(SessionStore).await()
  await ctx.plugin(SystemPrompt).await()
  await ctx.plugin(ToolRuntime).await()
  await ctx.plugin(SessionProjectionRegistry).await()
  await ctx.plugin(TokenMeter).await()
  await ctx.plugin(ToolResultPruner, { profile: 'balanced', snapshotFoldMinSavedChars: minSavedChars }).await()
  return ctx
}

function snapshotMessage(sections: { name: string; text: string }[]): ReturnType<typeof createUserMessage> {
  return createUserMessage({
    content: [{ type: 'text', text: `<system-reminder>\n${sections.map(s => s.text).join('\n\n')}\n</system-reminder>` }],
    source: { kind: 'runtime-context', form: 'snapshot', sections } as never,
  })
}

function openTurnSession(id: string): Session {
  const session = Session.create(SessionId(id))
  session.append('turn/start', { turn: 1 })
  session.append('step/start', { turn: 1, step: 1 })
  session.append('user/message', snapshotMessage(staticSections()), { surfaceOp: 'append' })
  session.append('user/message', snapshotMessage([...staticSections(), { name: 'progress-union-observer', text: '<progress-observer revision="1">…</progress-observer>' }]), { surfaceOp: 'append' })
  session.append('user/message', snapshotMessage([...staticSections(), { name: 'progress-union-observer', text: '<progress-observer revision="2">…</progress-observer>' }]), { surfaceOp: 'append' })
  return session
}

describe('foldSupersededSnapshots (seam)', () => {
  it('replaces the superseded snapshots on the surface and leaves the newest verbatim', async () => {
    const ctx = await prunerContext()
    const id = `snapshot-fold-${String(process.pid)}-${Date.now().toString(36)}`
    const session = openTurnSession(id)
    const snapshotsInside = [...session.surface.nodes].map(Number)
    expect(snapshotsInside).toHaveLength(3)
    const seqBefore = session.seq

    ;(ctx as unknown as { toolResultPruner: { foldSupersededSnapshots: (s: Session, p: { profile: string }) => void } })
      .toolResultPruner.foldSupersededSnapshots(session, { profile: 'balanced' })

    expect(session.seq).toBe(seqBefore + 2)
    const events = sessionEvents(session) as unknown as { seq: number; type: string; data?: Loose }[]
    const bySeq = new Map(events.map(event => [event.seq, event]))
    const visible = [...session.surface.nodes].map(seq => bySeq.get(Number(seq)))
    // Newest snapshot still carries revision=2 verbatim.
    const texts = visible.map(event => JSON.stringify(event)).join('\n')
    expect(texts).toContain('revision=\\"2\\"')
    expect(texts).not.toContain('revision=\\"1\\"')
    expect(texts.match(/\[superseded runtime-context snapshot/g) ?? []).toHaveLength(2)
  })

  it('writes nothing below the character floor', async () => {
    const ctx = await prunerContext(10_000)
    const session = openTurnSession(`snapshot-floor-${String(process.pid)}-${Date.now().toString(36)}`)
    const seqBefore = session.seq
    ;(ctx as unknown as { toolResultPruner: { foldSupersededSnapshots: (s: Session, p: { profile: string }) => void } })
      .toolResultPruner.foldSupersededSnapshots(session, { profile: 'balanced' })
    expect(session.seq).toBe(seqBefore)
  })

  /**
   * Two doors, one owner. The request boundary must NOT fold while a tail
   * executor owns the turn-end seam (double rewrite in one turn = two cache
   * breaks for one saving); it must still fold when no executor runs, which is
   * the only seam such a session has. Reverting either branch turns one of
   * these two red.
   */
  it('folds at the request boundary only when no tail executor runs', async () => {
    // The REAL seam, not a re-implementation: runRequestBoundary is what the
    // host calls before every model request.
    const foldedAtRequest = async (settings: Record<string, unknown>): Promise<number> => {
      const ctx = new Context()
      await ctx.plugin(SessionStore).await()
      await ctx.plugin(SystemPrompt).await()
      await ctx.plugin(ToolRuntime).await()
      await ctx.plugin(SessionProjectionRegistry).await()
      await ctx.plugin(TokenMeter).await()
      await ctx.plugin(ToolResultPruner, { profile: 'balanced', snapshotFoldMinSavedChars: 0 }).await()
      const tag = settings.sediment === undefined ? 'plain' : 'sediment'
      const session = openTurnSession(`snapshot-door-${String(process.pid)}-${Date.now().toString(36)}-${tag}`)
      const pruner = (ctx as unknown as {
        toolResultPruner: {
          state: { sessionSettings: WeakMap<Session, Record<string, unknown>> }
          runRequestBoundary: (s: Session, turn: number, step: number, signal: AbortSignal) => void
        }
      }).toolResultPruner
      pruner.state.sessionSettings.set(session, ContextCompressionSettingsSchema({ profile: 'balanced', ...settings } as never) as unknown as Record<string, unknown>)
      const before = session.seq
      pruner.runRequestBoundary(session, 1, 1, new AbortController().signal)
      return session.seq - before
    }
    // No executor → the request boundary is the only seam, so the fold lands (2 rewrites).
    expect(await foldedAtRequest({})).toBeGreaterThanOrEqual(2)
    // Sediment executor active → the turn-end seam owns the fold; nothing here.
    expect(await foldedAtRequest({ sediment: { enabled: true } })).toBe(0)
  })
})
