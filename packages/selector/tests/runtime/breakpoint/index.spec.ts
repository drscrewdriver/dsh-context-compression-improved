/**
 * Breakpoint index unit tests (plan cci-breakpoint-hot-compression Phase 1,
 * tasks 4–9).
 *
 * Every anchor family is pinned to the production predicate it reuses, the
 * segmentation is pinned to complete round groups, and non-plain candidates
 * are shown landing in `dropped` rather than being narrowed.
 */
import { describe, expect, it } from 'vitest'
import {
  BREAKPOINT_STUB_PREFIXES,
  anchorOf,
  breakpointSummary,
  planBreakpoints,
  type BreakpointEvent,
  type BreakpointPlan,
} from '../../../src/runtime/breakpoint/index.ts'
import { closeRounds } from '../../../src/runtime/sediment-span.ts'
import { progressNoticeRule, supersededReadRule } from '../../../src/runtime/turn-tail/noise.ts'
import { tailTrimStub } from '../../../src/runtime/tail-trim.ts'
import { buildTurnTailCard } from '../../../src/runtime/turn-tail/card.ts'
import { computeTurnDelta } from '../../../src/runtime/turn-tail/delta.ts'

/** Raw snapshot assistant message carrying one tool-call block. */
function rawCall(seq: number, callId: string, name = 'read'): unknown {
  return {
    seq,
    type: 'assistant/message',
    data: { message: { content: [{ type: 'tool-call', id: callId, name, arguments: '{}' }] } },
  }
}

/** Raw snapshot tool result for a call id. */
function rawResult(seq: number, callId: string, text = 'ok'): unknown {
  return {
    seq,
    type: 'tool/result',
    data: { message: { toolCallId: callId, content: [{ type: 'text', text }] } },
  }
}

/** Raw snapshot plain assistant text. */
function _rawText(seq: number, text: string): unknown {
  return { seq, type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } }
}

/** Projected assistant message with N tool calls. */
function projCall(seq: number, toolCalls = 1): BreakpointEvent {
  return { seq, type: 'assistant/message', text: '', toolCalls }
}

/** Projected tool result. */
function projResult(seq: number, toolName = 'read', text = 'x'): BreakpointEvent {
  return { seq, type: 'tool/result', text, toolName }
}

/** Projected user message with optional provenance. */
function projUser(seq: number, text: string, source?: BreakpointEvent['source']): BreakpointEvent {
  return { seq, type: 'user/message', text, ...(source === undefined ? {} : { source }) }
}

function planOf(events: BreakpointEvent[], snapshot: unknown[]): BreakpointPlan {
  return planBreakpoints({ events, seqs: events.map(event => event.seq), snapshot })
}

describe('anchorOf — five families', () => {
  it('failure: isError is enough', () => {
    const anchor = anchorOf({ seq: 7, type: 'tool/result', text: 'boom', toolName: 'shell', isError: true })
    expect(anchor).toEqual({ seq: 7, kind: 'failure' })
  })

  it('failure: a verbatim failure line in a "successful" result still anchors', () => {
    const anchor = anchorOf(projResult(8, 'shell', 'ok\nError: cannot open file\n'))
    expect(anchor?.kind).toBe('failure')
  })

  it('failure: a clean result is not an anchor', () => {
    expect(anchorOf(projResult(9, 'shell', 'all good\n'))).toBeNull()
  })

  it('user: a real user message (kind=user + rpcId) anchors', () => {
    const anchor = anchorOf(projUser(10, 'do it', { kind: 'user', rpcId: 'rpc-1' }))
    expect(anchor?.kind).toBe('user')
  })

  it('user: an injected runtime-context message is NOT a user anchor', () => {
    expect(anchorOf(projUser(11, 'snapshot text', { kind: 'runtime-context' }))).toBeNull()
  })

  it('write: write-family results anchor, read results do not', () => {
    expect(anchorOf(projResult(12, 'write', 'written'))?.kind).toBe('write')
    expect(anchorOf(projResult(13, 'edit', 'edited'))?.kind).toBe('write')
    expect(anchorOf(projResult(14, 'read', 'content'))).toBeNull()
  })

  it('board: progress-union non-notice messages anchor, notices do not', () => {
    expect(anchorOf(projUser(15, 'board', { kind: 'plugin:dsh-progress-union', form: 'board' }))?.kind).toBe('board')
    expect(anchorOf(projUser(16, 'notice', { kind: 'plugin:dsh-progress-union', form: 'notice' }))).toBeNull()
  })
})

describe('stub anchors — fixed prefixes stay in sync with their producers', () => {
  it('anchors every fixed prefix', () => {
    for (const [index, prefix] of BREAKPOINT_STUB_PREFIXES.entries()) {
      const anchor = anchorOf(projUser(100 + index, `${prefix}\nrest`))
      expect(anchor?.kind).toBe('stub')
    }
  })

  it('drift guard: noise labels and the TailTrim stub are covered', () => {
    expect(BREAKPOINT_STUB_PREFIXES).toContain(progressNoticeRule(1).label)
    expect(BREAKPOINT_STUB_PREFIXES).toContain(supersededReadRule().label)
    const stub = tailTrimStub('ref-1', ['read'], [1, 2])
    expect(stub).not.toBeNull()
    expect(BREAKPOINT_STUB_PREFIXES.some(prefix => (stub as string).startsWith(prefix))).toBe(true)
  })

  it('drift guard: a freshly built CCI turn card starts with a registered prefix', () => {
    const delta = computeTurnDelta([
      {
        seq: 20,
        type: 'tool/result',
        text: `read src/a.ts\n${'x'.repeat(4_000)}`,
        toolName: 'read',
        argsJson: '{"file_path":"src/a.ts"}',
        hasRichBlocks: false,
        turn: 1,
      } as never,
    ], 1)
    const card = buildTurnTailCard(delta, 'narrative', undefined, 'session-test', null, [])
    expect(card).not.toBeNull()
    expect(BREAKPOINT_STUB_PREFIXES.some(prefix => (card as { text: string }).text.startsWith(prefix))).toBe(true)
  })
})

describe('planBreakpoints — unit segmentation', () => {
  it('joins consecutive complete round groups into one unit', () => {
    const events = [projCall(30), projResult(31), projCall(32), projResult(33)]
    const snapshot = [rawCall(30, 'c1'), rawResult(31, 'c1'), rawCall(32, 'c2'), rawResult(33, 'c2')]
    const plan = planOf(events, snapshot)
    expect(plan.units).toHaveLength(1)
    expect(plan.units[0]?.startSeq).toBe(30)
    expect(plan.units[0]?.endSeq).toBe(33)
    expect(plan.units[0]?.rounds).toBe(2)
    expect(plan.dropped).toHaveLength(0)
  })

  it('a user anchor between groups splits the unit and is not inside either span', () => {
    const events = [projCall(40), projResult(41), projUser(42, 'next', { kind: 'user', rpcId: 'r' }), projCall(43), projResult(44)]
    const snapshot = [rawCall(40, 'c1'), rawResult(41, 'c1'), rawUser(42, 'next'), rawCall(43, 'c2'), rawResult(44, 'c2')]
    const plan = planOf(events, snapshot)
    expect(plan.anchors.map(anchor => anchor.seq)).toEqual([42])
    expect(plan.units.map(unit => [unit.startSeq, unit.endSeq])).toEqual([[40, 41], [43, 44]])
  })

  it('a round group that contains an anchor is itself skipped', () => {
    const events = [projCall(50), projResult(51, 'write', 'written'), projCall(52), projResult(53)]
    const snapshot = [rawCall(50, 'w1', 'write'), rawResult(51, 'w1', 'written'), rawCall(52, 'c2'), rawResult(53, 'c2')]
    const plan = planOf(events, snapshot)
    expect(plan.units.map(unit => [unit.startSeq, unit.endSeq])).toEqual([[52, 53]])
  })

  it('only surface seqs take part; shadowed events stay out', () => {
    const events = [projCall(60), projResult(61), projCall(62), projResult(63)]
    const snapshot = [rawCall(60, 'c1'), rawResult(61, 'c1'), rawCall(62, 'c2'), rawResult(63, 'c2')]
    const plan = planBreakpoints({ events, seqs: [62, 63], snapshot })
    expect(plan.units).toHaveLength(1)
    expect(plan.units[0]?.seqs).toEqual([62, 63])
  })

  it('drops split / mixed / orphan-results instead of narrowing them', () => {
    const events = [projCall(70), projResult(71), projCall(72), projResult(73)]
    const snapshot = [rawCall(70, 'c1'), rawResult(71, 'c1'), rawCall(72, 'c2'), rawResult(73, 'c2')]
    for (const shape of ['split', 'mixed', 'orphan-results'] as const) {
      const plan = planBreakpoints(
        { events, seqs: events.map(event => event.seq), snapshot },
        { classify: () => shape },
      )
      expect(plan.units).toHaveLength(0)
      expect(plan.dropped.map(drop => drop.shape)).toEqual([shape])
    }
  })

  it('real orphan result: a result whose call is outside the span is dropped', () => {
    // The orphan result (seq 92, call c0 lives outside this surface) sits in the
    // gap between two complete groups, so it is inside the positional span and
    // classifySpan refuses the unit as `mixed`.
    const events = [projCall(90), projResult(91), projResult(92, 'read', 'orphan'), projCall(93), projResult(94)]
    const snapshot = [rawCall(90, 'c1'), rawResult(91, 'c1'), rawResult(92, 'c0'), rawCall(93, 'c2'), rawResult(94, 'c2')]
    const plan = planOf(events, snapshot)
    expect(plan.units).toHaveLength(0)
    expect(plan.dropped.map(drop => drop.shape)).toEqual(['mixed'])
  })

  it('exposes a stable one-line summary', () => {
    const events = [projCall(90), projResult(91)]
    const plan = planOf(events, [rawCall(90, 'c1'), rawResult(91, 'c1')])
    expect(breakpointSummary(plan)).toMatch(/^anchors=\d+ units=\d+ unitTokens=\d+ dropped=\d+$/)
  })
})

describe('closeRounds export (reused, not re-implemented)', () => {
  it('closes a two-call round only after both results', () => {
    const rounds = closeRounds([
      { seq: 1, type: 'assistant/message', text: '', toolCalls: 2 },
      { seq: 2, type: 'tool/result', text: '' },
      { seq: 3, type: 'tool/result', text: '' },
      { seq: 4, type: 'assistant/message', text: '', toolCalls: 1 },
      { seq: 5, type: 'tool/result', text: '' },
    ])
    expect(rounds).toEqual([{ start: 0, end: 2 }, { start: 3, end: 4 }])
  })
})

/** Raw snapshot user message (human or injected). */
function rawUser(seq: number, text: string): unknown {
  return { seq, type: 'user/message', data: { content: [{ type: 'text', text }] } }
}