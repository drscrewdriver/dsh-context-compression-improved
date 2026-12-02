/**
 * Natural-turn gate (plan cci-sediment-natural-turn-gate).
 *
 * Sediment (the A turn card AND the B cross-turn noise fold) may only run for a
 * turn that ended naturally, i.e. `turn/end.reason.kind === 'completed'`.
 * Manual stops and dsh-input-traffic forced stops both log `aborted(user)`;
 * errors, interruptions, max-tokens, forks and blocks are unfinished work too.
 * Folding their tail would throw away context the next step still needs, so the
 * gate lives at the seam entry and lets both executors skip together.
 *
 * Reason matrix is covered through the pure predicate; the seam is exercised
 * end-to-end (real Session + real pruner) to prove that B really does not fold
 * on a non-completed turn and really still folds on a completed one.
 */
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import SessionStore, { Session, SessionId } from '@deepseek-ai/dsh-session'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import TokenMeter from '@deepseek-ai/dsh-token-meter'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import ToolResultPruner, {
  isNaturallyEndedTurnEnd,
  turnEndReasonLabel,
} from '../../../src/pruner.ts'
import { readTurnTailDecisions } from '../../../src/runtime/turntail-index.ts'

type LooseEvent = Readonly<Record<string, unknown>>

/** The decision index is a per-session file under the shared test DSH_HOME:
 *  a unique suffix keeps reruns from appending a second line to the same id. */
const RUN = `${String(process.pid)}-${Date.now().toString(36)}`

function turnEnd(reason?: unknown): LooseEvent {
  return {
    seq: 9,
    type: 'turn/end',
    data: reason === undefined ? { turn: 1 } : { turn: 1, reason },
  }
}

describe('isNaturallyEndedTurnEnd', () => {
  it('accepts ONLY a completed turn', () => {
    expect(isNaturallyEndedTurnEnd(turnEnd({ kind: 'completed' }))).toBe(true)
  })

  it.each([
    ['aborted/user', { kind: 'aborted', reason: { kind: 'user' } }],
    ['aborted/disposed', { kind: 'aborted', reason: { kind: 'disposed' } }],
    ['aborted/hook', { kind: 'aborted', reason: { kind: 'hook', reason: 'nope' } }],
    ['aborted/parent', { kind: 'aborted', reason: { kind: 'parent' } }],
    ['aborted/legacy', { kind: 'aborted', reason: { kind: 'legacy' } }],
    ['error', { kind: 'error', error: { message: 'x', code: 'UNKNOWN' } }],
    ['max-tokens', { kind: 'max-tokens' }],
    ['interrupted', { kind: 'interrupted' }],
    ['forked', { kind: 'forked' }],
    ['blocked', { kind: 'blocked' }],
  ])('rejects %s (fail-closed)', (_label, reason) => {
    expect(isNaturallyEndedTurnEnd(turnEnd(reason))).toBe(false)
  })

  it('treats a missing or unreadable reason as non-natural', () => {
    expect(isNaturallyEndedTurnEnd(turnEnd())).toBe(false)
    expect(isNaturallyEndedTurnEnd(turnEnd({}))).toBe(false)
    expect(isNaturallyEndedTurnEnd(turnEnd({ kind: 'made-up-kind' }))).toBe(false)
    expect(isNaturallyEndedTurnEnd(turnEnd({ kind: 42 }))).toBe(false)
    expect(isNaturallyEndedTurnEnd(undefined)).toBe(false)
    expect(isNaturallyEndedTurnEnd({ seq: 3, type: 'turn/end' })).toBe(false)
  })
})

describe('turnEndReasonLabel', () => {
  it('labels the raw kind, with the nested aborted cause', () => {
    expect(turnEndReasonLabel(turnEnd({ kind: 'completed' }))).toBe('completed')
    expect(turnEndReasonLabel(turnEnd({ kind: 'error', error: { message: 'x' } }))).toBe('error')
    expect(turnEndReasonLabel(turnEnd({ kind: 'max-tokens' }))).toBe('max-tokens')
    expect(turnEndReasonLabel(turnEnd({ kind: 'aborted', reason: { kind: 'user' } }))).toBe('aborted(user)')
    expect(turnEndReasonLabel(turnEnd({ kind: 'aborted', reason: { kind: 'disposed' } }))).toBe('aborted(disposed)')
  })

  it('degrades to `aborted` or `missing` when the shape is incomplete', () => {
    expect(turnEndReasonLabel(turnEnd({ kind: 'aborted' }))).toBe('aborted')
    expect(turnEndReasonLabel(turnEnd())).toBe('missing')
    expect(turnEndReasonLabel(undefined)).toBe('missing')
  })
})

// ── Seam-level proof: real Session, real pruner ────────────────────────────

async function prunerContext(): Promise<Context> {
  const ctx = new Context()
  await ctx.plugin(SessionStore).await()
  await ctx.plugin(SystemPrompt).await()
  await ctx.plugin(ToolRuntime).await()
  await ctx.plugin(SessionProjectionRegistry).await()
  await ctx.plugin(TokenMeter).await()
  await ctx.plugin(ToolResultPruner, { profile: 'balanced' }).await()
  return ctx
}

/** Two identical progress-union notices: keepRecent=1 leaves exactly one foldable. */
function progressNotice(): ReturnType<typeof createUserMessage> {
  return createUserMessage({
    content: [{ type: 'text', text: '任务进度上报协议'.repeat(60) }],
    source: {
      kind: 'plugin:dsh-progress-union',
      form: 'notice',
      summary: '任务进度上报协议',
    } as never,
  })
}

function endingSession(id: string, reason: unknown | undefined): Session {
  const session = Session.create(SessionId(id))
  session.append('turn/start', { turn: 1 })
  session.append('user/message', progressNotice(), { surfaceOp: 'append' })
  session.append('user/message', progressNotice(), { surfaceOp: 'append' })
  const data = reason === undefined ? { turn: 1 } : { turn: 1, reason }
  session.append('turn/end', data as never)
  return session
}

function seamOf(pruner: unknown): (session: Session) => void {
  return (session: Session): void => {
    ;(pruner as { sedimentTurnEnd: (target: Session) => void }).sedimentTurnEnd(session)
  }
}

describe('sedimentTurnEnd natural-turn gate', () => {
  for (const [label, reason] of [
    ['aborted(user)', { kind: 'aborted', reason: { kind: 'user' } }],
    ['aborted(disposed)', { kind: 'aborted', reason: { kind: 'disposed' } }],
    ['error', { kind: 'error', error: { message: 'UNKNOWN_MODEL', code: 'UNKNOWN' } }],
    ['max-tokens', { kind: 'max-tokens' }],
    ['interrupted', { kind: 'interrupted' }],
    ['forked', { kind: 'forked' }],
    ['blocked', { kind: 'blocked' }],
    ['missing reason', undefined],
    ['unknown kind', { kind: 'not-a-host-kind' }],
  ] as const) {
    it(`writes NO surface for ${label} and records the skip`, async () => {
      const ctx = await prunerContext()
      const id = `natural-gate-${label.replace(/[^a-z]/g, '-')}-${RUN}`
      const session = endingSession(id, reason)
      const seqBefore = session.seq
      const nodesBefore = [...session.surface.nodes]

      seamOf(ctx.toolResultPruner)(session)

      // Zero surface writes: no noise stub, no card, no manifest, no append.
      expect(session.seq).toBe(seqBefore)
      expect([...session.surface.nodes]).toEqual(nodesBefore)

      const decisions = readTurnTailDecisions(id, { limit: 5 })
      expect(decisions).toHaveLength(1)
      expect(decisions[0]).toMatchObject({
        turn: 1,
        decision: 'skipped',
        reason: 'non-completed-turn',
        tokensBefore: 0,
        tokensAfter: 0,
        noise: { hits: 0, tokens: 0, rules: [] },
        turnEndReason: turnEndReasonLabel(turnEnd(reason as never)),
      })
    })
  }

  it('still folds cross-turn noise for a completed turn (zero drift)', async () => {
    const ctx = await prunerContext()
    const id = `natural-gate-completed-${RUN}`
    const session = endingSession(id, { kind: 'completed' })
    const seqBefore = session.seq

    seamOf(ctx.toolResultPruner)(session)

    // B ran: one compaction/prune manifest + one one-line replacement marker.
    expect(session.seq).toBeGreaterThan(seqBefore)
    const decisions = readTurnTailDecisions(id, { limit: 5 })
    expect(decisions).toHaveLength(1)
    expect(decisions[0]?.reason).not.toBe('non-completed-turn')
    expect(decisions[0]?.noise?.hits).toBe(1)
    expect(decisions[0]?.turnEndReason).toBeUndefined()
  })
})
