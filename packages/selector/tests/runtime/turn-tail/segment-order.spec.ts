/**
 * Phase 0 spike (plan cci-breakpoint-hot-compression task_2): segment card →
 * whole-turn card ordering.
 *
 * A segment card lands mid-turn over a prefix; the turn then closes. The
 * whole-turn card must only shadow what comes AFTER the segment card: its span
 * must not contain the segment card's replacement seq, and its first seq must
 * sort after the segment card's seq. Until the breakpoint work lands, the
 * middle-card case below is RED — that is the recorded failure this spike was
 * written to prove, not a flake.
 */
import { describe, expect, it } from 'vitest'
import { planTurnTail, type TurnTailDeps } from '../../../src/runtime/turn-tail/index.ts'
import { publishTextOverSpan } from '../../../src/runtime/sediment-publish.ts'
import type { TurnDeltaEvent } from '../../../src/runtime/turn-tail/delta.ts'

interface FakeAppend {
  readonly type: string
  readonly data: unknown
  readonly options?: Record<string, unknown>
}

interface FakeSession {
  readonly id: string
  readonly appends: FakeAppend[]
  /** Live surface node seqs (a replacement swaps its shadowed seqs for its own). */
  readonly nodes: number[]
  append(type: never, data: never, options?: never): { seq: number }
}

/** Fake host: appends are recorded and the live surface is mutated like the real one. */
function fakeSession(surface: number[]): FakeSession {
  const appends: FakeAppend[] = []
  const nodes = [...surface]
  let seq = 500
  return {
    id: 'session-spike',
    appends,
    nodes,
    append: (type: never, data: never, options?: never) => {
      seq += 1
      const record = { type: String(type), data, ...(options === undefined ? {} : { options: options as Record<string, unknown> }) }
      appends.push(record)
      const surfaceOp = (options as {
        surfaceOp?: { op?: string; startSeq?: number; endSeq?: number; shadowedSeqs?: number[] }
      } | undefined)?.surfaceOp
      if (surfaceOp?.op === 'replace' && surfaceOp.startSeq !== undefined && surfaceOp.endSeq !== undefined) {
        const first = nodes.indexOf(surfaceOp.startSeq)
        const last = nodes.indexOf(surfaceOp.endSeq)
        if (first >= 0 && last >= first) nodes.splice(first, last - first + 1, seq)
      }
      return { seq }
    },
  }
}

function toolResult(seq: number, turn: number, path: string): TurnDeltaEvent {
  return {
    seq,
    type: 'tool/result',
    text: `read ${path}\n${'x'.repeat(2_000)}`,
    toolName: 'read',
    argsJson: JSON.stringify({ file_path: path }),
    hasRichBlocks: false,
    turn,
  } as unknown as TurnDeltaEvent
}

function userMessage(seq: number, turn: number, text: string): TurnDeltaEvent {
  return {
    seq,
    type: 'user/message',
    text,
    hasRichBlocks: false,
    turn,
    source: { kind: 'user', rpcId: `rpc-${seq}` },
  } as unknown as TurnDeltaEvent
}

function depsOf(
  surface: number[],
  projectedEvents: TurnDeltaEvent[],
  _turn = 1,
  segmentSeqs?: readonly number[],
): TurnTailDeps {
  return {
    settings: { sediment: { enabled: true } },
    projectedEvents,
    ...(segmentSeqs === undefined ? {} : { segmentSeqs }),
    scan: { events: [], surfaceSeqs: surface },
    compactionProbes: [],
    liveTokens: 500_000,
    baselineTokens: 0,
    contextWindow: 1_000_000,
    noise: { progressNotice: false, supersededRead: false, keepRecent: 1 },
  }
}

describe('segment card → whole-turn card ordering', () => {
  it('prefix segment card: whole-turn span starts after the segment card seq', () => {
    // Before the card: the prefix rounds 1..5 are on the live surface.
    const surface = [40, 1, 2, 3, 4, 5, 60, 61, 62, 63, 64, 65]
    const session = fakeSession(surface)
    // The segment card replaced seqs 1..5 (a prefix of this turn's rounds).
    const published = publishTextOverSpan(
      session,
      '[CCI 分段卡] prefix\n'.repeat(50),
      20_000,
      { startSeq: 1, endSeq: 5, shadowedSeqs: [1, 2, 3, 4, 5] },
    )
    expect(published.ok).toBe(true)
    const segmentSeq = published.replacementSeq as number

    const projected = [
      userMessage(40, 1, 'do the thing'),
      toolResult(1, 1, 'a.ts'),
      toolResult(2, 1, 'b.ts'),
      toolResult(3, 1, 'c.ts'),
      toolResult(4, 1, 'd.ts'),
      toolResult(5, 1, 'e.ts'),
      toolResult(60, 1, 'f.ts'),
      toolResult(61, 1, 'g.ts'),
      toolResult(62, 1, 'h.ts'),
      toolResult(63, 1, 'i.ts'),
      toolResult(64, 1, 'j.ts'),
      toolResult(65, 1, 'k.ts'),
    ]
    const plan = planTurnTail(session as never, 1, depsOf([...session.nodes], projected, 1, [segmentSeq]))
    expect(plan.landing).toBeDefined()
    const spanSeqs = plan.landing?.spanSeqs ?? []
    expect(spanSeqs.length).toBeGreaterThan(0)
    // The invariant this plan exists to keep: the turn card never re-shadows
    // the segment card. Ordering is POSITIONAL, not numeric: a card appended
    // later always carries a HIGHER seq than the events it shadows, so
    // `spanSeqs[0] > segmentSeq` is unsatisfiable by construction (spike
    // finding, findings §6). What matters is that the surface position of the
    // span start is after the card's position and the card seq is not in span.
    expect(spanSeqs).not.toContain(segmentSeq)
    expect(session.nodes.indexOf(segmentSeq)).toBeGreaterThanOrEqual(0)
    expect(session.nodes.indexOf(spanSeqs[0] as number)).toBeGreaterThan(session.nodes.indexOf(segmentSeq))
  })

  it('middle segment card: a span that cannot avoid the card is refused (task_20)', () => {
    const surface = [40, 60, 61, 62, 63, 64, 65]
    const session = fakeSession(surface)
    // A segment card over a MIDDLE round group: seqs 61..63 are replaced, the
    // card node sits between 60 and 64 on the live surface.
    const published = publishTextOverSpan(
      session,
      '[CCI 分段卡] middle\n'.repeat(50),
      20_000,
      { startSeq: 61, endSeq: 63, shadowedSeqs: [61, 62, 63] },
    )
    expect(published.ok).toBe(true)
    const segmentSeq = published.replacementSeq as number

    const projected = [
      userMessage(40, 1, 'do the thing'),
      toolResult(60, 1, 'a.ts'),
      toolResult(61, 1, 'b.ts'),
      toolResult(62, 1, 'c.ts'),
      toolResult(63, 1, 'd.ts'),
      toolResult(64, 1, 'e.ts'),
      toolResult(65, 1, 'f.ts'),
    ]
    const plan = planTurnTail(session as never, 1, depsOf([...session.nodes], projected, 1, [segmentSeq]))
    // The card sits BETWEEN the first and last node this turn still owns, and a
    // span is contiguous by contract (#17 pairing), so no narrowing exists:
    // the only honest answer is the fail-open skip. The segment card keeps the
    // text it already saved; the whole-turn card simply does not run.
    expect(plan.landing).toBeUndefined()
    expect(plan.outcome.decision).toBe('skipped')
    expect(plan.outcome.reason).toBe('segment-overlap')
  })
})