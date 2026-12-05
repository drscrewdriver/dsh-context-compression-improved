/**
 * Regression: recall ("回取") must resolve event refs BY SEQ, never by array
 * index.
 *
 * Real-corpus evidence (user screenshot): three consecutive
 * `Error: context_compression_retrieve: event 42 is not a tool/result in th…`
 * failures. Root cause was `sessionEvents(session)[seq]` in retrieve.ts — the
 * host snapshot's array index is not guaranteed to equal the event's `seq`
 * (a seq-less session header at index 0 shifts everything by one), so a bare
 * subscript read a NEIGHBOURING event and the type check then refused a ref
 * that was perfectly valid.
 *
 * The same defect class existed in TailTrim validation, shallow discard,
 * root-tool-result tracing, TokenPilot locator/read-state and the turn-tail
 * card pointer. These tests pin the seq-resolution contract at the lowest
 * level (a synthetic shifted snapshot), which is exactly the shape the host
 * may hand us.
 *
 * @module tests/runtime/retrieve-shifted-snapshot
 */
import { describe, expect, it } from 'vitest'
import { eventBySeq, sessionEvents } from '../../src/runtime/session-events.ts'
import { buildTurnTailCard } from '../../src/runtime/turn-tail/card.ts'
import type { TurnDelta } from '../../src/runtime/turn-tail/delta.ts'

/** A minimal event face: only `seq` and `type` matter for seq resolution. */
interface ProbeEvent {
  readonly seq?: number
  readonly type: string
}

/**
 * Build the shifted snapshot the host can produce: a seq-less header first,
 * then the real events in log order. `events[seq]` is off by one here, so any
 * caller that subscripts by seq reads the wrong event.
 */
function shiftedSnapshot(events: readonly ProbeEvent[]): readonly ProbeEvent[] {
  return [{ type: 'session/header' }, ...events]
}

function denseSnapshot(events: readonly ProbeEvent[]): readonly ProbeEvent[] {
  return [...events]
}

describe('eventBySeq resolves by seq on every snapshot shape', () => {
  const events: ProbeEvent[] = [
    { seq: 0, type: 'turn/start' },
    { seq: 1, type: 'tool/call' },
    { seq: 2, type: 'tool/result' },
    { seq: 3, type: 'assistant/message' },
  ]

  it('finds the exact event on a dense snapshot (seq === index)', () => {
    const snapshot = denseSnapshot(events)
    for (const event of events) {
      expect(eventBySeq(snapshot, event.seq as number)?.type).toBe(event.type)
    }
  })

  it('finds the exact event on a shifted snapshot (seq-less header at index 0)', () => {
    const snapshot = shiftedSnapshot(events)
    // The defect being guarded: a bare subscript is WRONG on this shape.
    expect(snapshot[2]?.type).toBe('tool/call')
    // …while seq resolution is exact.
    for (const event of events) {
      expect(eventBySeq(snapshot, event.seq as number)?.type).toBe(event.type)
    }
    expect(eventBySeq(snapshot, 2)?.type).toBe('tool/result')
  })

  it('returns undefined for a seq the snapshot does not contain', () => {
    const snapshot = shiftedSnapshot(events)
    expect(eventBySeq(snapshot, 99)).toBeUndefined()
    expect(eventBySeq(snapshot, -1)).toBeUndefined()
    expect(eventBySeq(snapshot, Number.NaN)).toBeUndefined()
  })

  it('accepts bigint and numeric-wrapper seqs', () => {
    const snapshot = shiftedSnapshot(events)
    expect(eventBySeq(snapshot, BigInt(2))?.type).toBe('tool/result')
    expect(eventBySeq(snapshot, { valueOf: () => 3 })?.type).toBe('assistant/message')
  })

  it('sessionEvents prefers snapshotEvents() over the legacy events accessor', () => {
    const snapshot = shiftedSnapshot(events)
    const modern = { snapshotEvents: () => snapshot, events: [] as readonly ProbeEvent[] }
    expect(sessionEvents(modern as never)).toEqual(snapshot)
    const legacy = { events: snapshot }
    expect(sessionEvents(legacy as never)).toEqual(snapshot)
    expect(sessionEvents({} as never)).toEqual([])
  })
})

describe('turn-tail card recall pointer cites a recoverable event', () => {
  /**
   * The card's `原文: session://…/event/N` pointer is the ONLY handle a reader
   * has on the shadowed original. It used to be `min(omittedSeqs)`, which is
   * normally the turn's `turn/start` event — not servable, so every recall
   * attempt threw. It then pointed at the newest tool result, which is servable
   * but answers the wrong question: a real corpus run opened `event/922` (a
   * tool result), then guessed `event/923` hoping for the closing answer and
   * hit a `step/end`. The pointer is now the LAST recoverable seq the card
   * stands for, and retrieve serves assistant/user text as well.
   */
  function deltaWith(omittedSeqs: readonly number[], segmentSeqs: readonly number[]): TurnDelta {
    return {
      turn: 7,
      segments: segmentSeqs.map(seq => ({
        kind: 'exec' as const,
        seqs: [seq],
        toolName: 'shell',
        facts: ['npm test'],
        textTokens: 400,
      })),
      redundantSeqs: [],
      errorLines: [],
      omittedSeqs,
      closingText: '',
      hasRichBlocks: false,
    }
  }

  it('points at the newest segment, not the span start', () => {
    // omittedSeqs[0] is the turn/start event; the tool results are 41 and 43.
    const card = buildTurnTailCard(deltaWith([40, 41, 42, 43], [41, 43]), undefined, undefined, 'sess-1')
    expect(card).not.toBeNull()
    const pointer = /session:\/\/sess-1\/event\/(\d+)/u.exec(card?.text ?? '')
    expect(pointer?.[1]).toBe('43')
    expect(card?.startSeq).toBe(40)
    expect(card?.endSeq).toBe(43)
  })

  it('prefers the closing assistant message over an earlier tool result', () => {
    // The reader of a turn card wants the turn's answer; assistant text is now
    // recoverable, so the pointer can cite it directly.
    const delta: TurnDelta = {
      turn: 8,
      segments: [
        { kind: 'exec', seqs: [12], toolName: 'shell', facts: ['build'], textTokens: 300 },
        { kind: 'assistant', seqs: [20], facts: ['done'], textTokens: 40 },
      ],
      redundantSeqs: [],
      errorLines: [],
      omittedSeqs: [10, 12, 20],
      closingText: 'done',
      hasRichBlocks: false,
    }
    const card = buildTurnTailCard(delta, undefined, undefined, 'sess-2')
    expect(/session:\/\/sess-2\/event\/(\d+)/u.exec(card?.text ?? '')?.[1]).toBe('20')
  })

  it('emits no pointer without a session id', () => {
    const card = buildTurnTailCard(deltaWith([40, 41], [41]), undefined, undefined, undefined)
    expect(card?.text).not.toContain('session://')
  })

  it('phrases the pointer as a callable recall sentence, not a bare handle', () => {
    const card = buildTurnTailCard(deltaWith([40, 41], [41]), undefined, undefined, 'sess-3')
    // The ref alone was read but never opened; the sentence names the tool and
    // the exact call shape so the next step is unambiguous.
    expect(card?.text).toContain('context_compression_retrieve(ref="session://sess-3/event/41"')
    expect(card?.head.startsWith('CCI turn 尾卡')).toBe(true)
  })
})
