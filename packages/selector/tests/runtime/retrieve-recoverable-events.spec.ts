/**
 * Regression: a turn-tail card promises "the original text is still in the
 * log" for a whole TURN, but `retrieve` used to serve only `tool/result`.
 *
 * Real-corpus evidence: a card head read
 *   `CCI turn 尾卡。turn 6，区间 seq 857-925；原文仍在会话日志里。
 *    原文: session://…/event/922`
 * The reader wanted the assistant's CLOSING ANSWER inside that span. The
 * pointer (922) was the newest tool/result, so it resolved — but it answered a
 * different question, and the next attempt guessed `event/923` (the turn's
 * `step/end`). That guess threw
 *   `Error: context_compression_retrieve: event 923 is not a tool/result in
 *    the current session`
 * with no hint about which seqs WERE readable.
 *
 * Two contracts are pinned here:
 *   1. text-bearing message events (`assistant/message`, `user/message`) are
 *      recoverable, so the card's promise is true for the whole turn;
 *   2. a structural seq with no body of its own (turn/start, step/end) still
 *      fails HERE with the nearest readable seqs named, so one retry lands.
 *
 * Contract 2 was narrowed by `cci-retrieve-boundary-redirect`: `tool/call` used
 * to be listed as a third member of that failing set, which locked in the dead
 * end this module's reader complained about. A call's body is not missing — it
 * is the paired `tool/result`, matched by call id — so the redirect layer
 * (`resolveRecallTarget`, see `retrieve-boundary-redirect.spec.ts`) serves it
 * instead of throwing. `recoverableView` itself is unchanged (a `tool/call`
 * still carries no text); what changed is that unreadability at this layer no
 * longer means a failure at the tool layer.
 *
 * @module tests/runtime/retrieve-recoverable-events
 */
import { describe, expect, it } from 'vitest'
import { recoverableView, nearestRecoverableHint } from '../../src/runtime/retrieve.ts'
import { resolveRecallTarget } from '../../src/runtime/retrieve-redirect.ts'
import type { SessionEvent } from '@deepseek-ai/dsh-session'

/** Minimal event face; only `type`, `seq` and `data` are read. */
function ev(seq: number, type: string, data: unknown = {}): SessionEvent {
  return { seq, type, data } as unknown as SessionEvent
}

function assistantMessage(seq: number, text: string): SessionEvent {
  return ev(seq, 'assistant/message', {
    turn: 6,
    step: 12,
    message: { role: 'assistant', content: [{ type: 'text', text }] },
  })
}

function userMessage(seq: number, text: string): SessionEvent {
  return ev(seq, 'user/message', {
    content: [{ type: 'text', text }],
    role: 'user',
    id: 'u-1',
  })
}

function toolResult(seq: number, text: string): SessionEvent {
  return ev(seq, 'tool/result', {
    message: {
      role: 'tool',
      content: [{ type: 'text', text }],
      toolCallId: 'call-1',
      isError: false,
    },
  })
}

describe('recoverableView serves text-bearing events, not only tool/result', () => {
  it('recovers the closing assistant answer of a turn', () => {
    const view = recoverableView(assistantMessage(923, 'The answer is 42.'))
    expect(view).not.toBeNull()
    expect(view?.type).toBe('assistant/message')
    expect(view?.blocks).toEqual([{ type: 'text', text: 'The answer is 42.' }])
    expect(view?.facets).toEqual([{ label: 'role', value: 'assistant' }])
  })

  it('recovers a user message (the card span can start on one)', () => {
    const view = recoverableView(userMessage(857, 'do the thing'))
    expect(view?.type).toBe('user/message')
    expect(view?.blocks).toEqual([{ type: 'text', text: 'do the thing' }])
  })

  it('keeps the tool/result triple view intact', () => {
    const view = recoverableView(toolResult(922, 'command output'))
    expect(view?.type).toBe('tool/result')
    expect(view?.blocks).toEqual([{ type: 'text', text: 'command output' }])
    expect(view?.facets).toEqual([
      { label: 'tool_call_id', value: 'call-1' },
      { label: 'status', value: 'completed' },
    ])
  })

  it('refuses the structural events that carry no message text', () => {
    for (const type of ['turn/start', 'turn/end', 'step/start', 'step/end']) {
      expect(recoverableView(ev(923, type))).toBeNull()
    }
    expect(recoverableView(undefined)).toBeNull()
  })

  it('leaves a tool/call unreadable here but redirectable at the tool layer', () => {
    const call = ev(545, 'tool/call', {
      turn: 6,
      message: { role: 'assistant', content: [], toolCallId: 'call-35f7' },
    })
    // This layer still reports "no text body" — that is what makes the refusal
    // honest for events with genuinely no counterpart.
    expect(recoverableView(call)).toBeNull()
    // The old contract stopped there and made this a hard failure. The body is
    // the paired result, so the redirect layer must find it instead.
    const result = ev(547, 'tool/result', {
      turn: 6,
      message: {
        role: 'tool',
        content: [{ type: 'text', text: 'the paired body' }],
        toolCallId: 'call-35f7',
      },
    })
    const target = resolveRecallTarget([call, result], 545)
    expect(target?.seq).toBe(547)
    expect(target?.redirect).toBe('same-call')
  })

  it('refuses a message event whose content is not a block array', () => {
    expect(recoverableView(ev(1, 'assistant/message', { message: { content: 'flat' } }))).toBeNull()
  })
})

describe('nearestRecoverableHint turns a dead end into one retry', () => {
  const events = [
    ev(920, 'assistant/message', { message: { content: [{ type: 'text', text: 'a' }] } }),
    ev(921, 'tool/call'),
    toolResult(922, 'out'),
    ev(923, 'step/end'),
    assistantMessage(925, 'answer'),
  ]

  it('names the previous and next readable seq around a refused one', () => {
    const hint = nearestRecoverableHint(events, 923)
    expect(hint).toContain('previous recoverable seq 922')
    expect(hint).toContain('next recoverable seq 925')
    expect(hint).toContain('recoverable events in session: 3')
  })

  it('names only the side that exists at the boundary', () => {
    expect(nearestRecoverableHint(events, 0)).toContain('next recoverable seq 920')
    expect(nearestRecoverableHint(events, 0)).not.toContain('previous recoverable')
    expect(nearestRecoverableHint(events, 999)).toContain('previous recoverable seq 925')
    expect(nearestRecoverableHint(events, 999)).not.toContain('next recoverable')
  })

  it('says so when the session has nothing to recover', () => {
    expect(nearestRecoverableHint([ev(1, 'turn/start')], 5))
      .toBe('this session has no recoverable events')
  })
})
