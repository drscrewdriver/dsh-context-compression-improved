/**
 * A `session://…/event/<seq>` that lands on a call/step boundary must not be a
 * dead end when the body it asked for is provably something else readable.
 *
 * The fixtures below replay the exact shape of real session `session-8929fd39`
 * (the corpus that produced the complaint): one assistant message dispatched
 * TWO calls in the same step, so the two `tool/result`s arrive in call order,
 * not seq order next to the call the model cited.
 *
 *   543 assistant/message   (dispatches A and B)
 *   544 tool/call  call_d08f…   (A)
 *   545 tool/call  call_35f7…   (B)  ← the seq the model guessed
 *   546 tool/result call_d08f…  (A's body — adjacent, WRONG)
 *   547 tool/result call_35f7…  (B's body — the real target)
 *   548 step/end
 *
 * Pinned here: pairing is by call id, never by adjacency; a call with no id is
 * never redirected; a structural boundary falls back to the same turn's
 * nearest readable event, and to nothing at all when that turn has none; a
 * readable seq is served unchanged.
 *
 * @module tests/runtime/retrieve-boundary-redirect
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import {
  SESSION_FORMAT_VERSION,
  Session,
  SessionId,
  type SessionEvent,
} from '@deepseek-ai/dsh-session'
import {
  ToolCallId as CallId,
  createMessage,
  createToolResultMessage,
} from '@deepseek-ai/dsh-llm'
import { ToolRuntime } from '@deepseek-ai/dsh-tools'
import { SystemPrompt } from '@deepseek-ai/dsh-system-prompt'
import {
  installContextCompressionRetrieve,
  resetRecallCounts,
} from '../../src/runtime/retrieve.ts'
import { resolveRecallTarget } from '../../src/runtime/retrieve-redirect.ts'

/** Minimal event face; `seq`, `type` and `data` are the only fields read. */
function ev(seq: number, type: string, data: unknown = {}): SessionEvent {
  return { seq, type, data } as unknown as SessionEvent
}

function assistantMessage(seq: number, turn: number, text: string): SessionEvent {
  return ev(seq, 'assistant/message', {
    turn,
    step: 12,
    message: { role: 'assistant', content: [{ type: 'text', text }] },
  })
}

/** A dispatched call. The real envelope nests the id under `data.message`. */
function toolCall(seq: number, turn: number, callId: string): SessionEvent {
  return ev(seq, 'tool/call', {
    turn,
    step: 12,
    message: { role: 'assistant', content: [], toolCallId: callId },
  })
}

function toolResult(seq: number, turn: number, callId: string, text: string): SessionEvent {
  return ev(seq, 'tool/result', {
    turn,
    message: { role: 'tool', content: [{ type: 'text', text }], toolCallId: callId, isError: false },
  })
}

/** The real 544–548 stretch, preceded by the assistant message of the step. */
function realTurn(): SessionEvent[] {
  return [
    assistantMessage(543, 6, 'running both reads'),
    toolCall(544, 6, 'call_d08f0c2c665a43a6b1ccdc66'),
    toolCall(545, 6, 'call_35f75919a2884e37b0833b99'),
    toolResult(546, 6, 'call_d08f0c2c665a43a6b1ccdc66', 'A body'),
    toolResult(547, 6, 'call_35f75919a2884e37b0833b99', 'B body'),
    ev(548, 'step/end', { turn: 6, step: 12 }),
  ]
}

describe('a call boundary is served by ITS OWN result, matched by call id', () => {
  it('redirects 545 to 547, not to the adjacent 546', () => {
    const target = resolveRecallTarget(realTurn(), 545)
    expect(target).not.toBeNull()
    expect(target?.seq).toBe(547)
    expect(target?.redirect).toBe('same-call')
    expect(target?.fromSeq).toBe(545)
  })

  it('refuses adjacency: the next tool/result belongs to the other call', () => {
    // 546 is the very next tool/result after 545 and carries a DIFFERENT call
    // id. Serving it would hand back the wrong body, which is worse than an
    // error, so the redirect must skip it.
    const events = realTurn()
    const target = resolveRecallTarget(events, 545)
    const adjacency = events.find((event) => Number(event.seq) === 546)
    expect(target?.event).not.toBe(adjacency)
    expect(target?.seq).toBeGreaterThan(546)
  })

  it('redirects 544 to 546 for the sibling call (the mapping is symmetric)', () => {
    const target = resolveRecallTarget(realTurn(), 544)
    expect(target?.seq).toBe(546)
    expect(target?.redirect).toBe('same-call')
  })

  it('takes the smallest seq when one call id has several results', () => {
    const events = [
      toolCall(10, 1, 'call-retry'),
      toolResult(12, 1, 'call-retry', 'first'),
      toolResult(13, 1, 'call-retry', 'duplicate'),
    ]
    expect(resolveRecallTarget(events, 10)?.seq).toBe(12)
  })

  it('accepts the flat 0.2.0 envelope spellings of the call id', () => {
    // The call side keeps the id at `data.callId` on the flat envelope; the
    // result side always states it as `message.toolCallId` (the generation-
    // gated triple view reads it from there). Both spellings must pair.
    const flat = ev(20, 'tool/call', { turn: 3, callId: 'call-flat' })
    const result = ev(21, 'tool/result', {
      turn: 3,
      message: { role: 'tool', content: [{ type: 'text', text: 'body' }], toolCallId: 'call-flat' },
    })
    expect(resolveRecallTarget([flat, result], 20)?.seq).toBe(21)
  })
})

describe('no call id means no redirect — adjacency is never a guess', () => {
  it('leaves a call without an id unservable', () => {
    const events = [
      ev(545, 'tool/call', { turn: 6, message: { role: 'assistant', content: [] } }),
      toolResult(546, 6, 'call_d08f0c2c665a43a6b1ccdc66', 'someone else'),
    ]
    expect(resolveRecallTarget(events, 545)).toBeNull()
  })

  it('leaves a call unservable when its own result is absent', () => {
    const events = [toolCall(545, 6, 'call-orphan'), toolResult(546, 6, 'call-other', 'body')]
    expect(resolveRecallTarget(events, 545)).toBeNull()
  })

  it('does not redirect a text event whose content is not a block array', () => {
    // A malformed message is a different defect; a redirect would hide it.
    const events = [
      ev(543, 'assistant/message', { turn: 6, message: { role: 'assistant', content: 'flat' } }),
      toolResult(547, 6, 'call-1', 'body'),
    ]
    expect(resolveRecallTarget(events, 543)).toBeNull()
  })
})

describe('a structural boundary falls back to the same turn only', () => {
  it('redirects step/end to the turn\'s nearest readable event', () => {
    const target = resolveRecallTarget(realTurn(), 548)
    expect(target?.redirect).toBe('same-turn')
    // 547 is the closest readable event behind the step boundary.
    expect(target?.seq).toBe(547)
    expect(target?.fromSeq).toBe(548)
  })

  it('prefers the forward side when both sides are readable', () => {
    const events = [
      assistantMessage(600, 7, 'before'),
      ev(601, 'turn/start', { turn: 7 }),
      assistantMessage(602, 7, 'after'),
    ]
    expect(resolveRecallTarget(events, 601)?.seq).toBe(602)
  })

  it('never crosses into another turn', () => {
    const events = [
      toolResult(700, 8, 'call-a', 'previous turn body'),
      ev(701, 'step/end', { turn: 9 }),
      ev(702, 'turn/end', { turn: 9 }),
    ]
    expect(resolveRecallTarget(events, 701)).toBeNull()
  })

  it('needs a turn on both sides', () => {
    const events = [
      ev(800, 'step/end', {}),
      toolResult(801, 8, 'call-a', 'body'),
    ]
    expect(resolveRecallTarget(events, 800)).toBeNull()
  })
})

describe('a readable seq is served unchanged', () => {
  it('returns the requested seq with no redirect marker', () => {
    const target = resolveRecallTarget(realTurn(), 547)
    expect(target?.seq).toBe(547)
    expect(target?.redirect).toBeUndefined()
    expect(target?.fromSeq).toBeUndefined()
  })

  it('returns null for a seq the session never had', () => {
    expect(resolveRecallTarget(realTurn(), 999_999)).toBeNull()
  })
})

describe('the tool serves the paired body and discloses the swap', () => {
  let cwd: string
  const contexts: Context[] = []

  beforeEach(async () => {
    resetRecallCounts()
    cwd = await mkdtemp(join(tmpdir(), 'cci-redirect-'))
  })

  afterEach(async () => {
    for (const ctx of contexts.splice(0)) await ctx.fiber.dispose?.()
    await rm(cwd, { recursive: true, force: true })
  })

  /**
   * A real append-only session shaped like the corpus: ONE assistant message
   * dispatches two calls, so the results come back in call order rather than
   * next to the call a reader would cite.
   */
  function twoCallsOneStep(id: string): {
    readonly session: Session
    readonly callA: number
    readonly callB: number
    readonly resultA: number
    readonly resultB: number
  } {
    const sessionId = SessionId(id)
    const session = Session.create(sessionId, undefined, {
      version: SESSION_FORMAT_VERSION,
      id: sessionId,
      createdAt: Date.now(),
      cwd,
      isSeeded: false,
    })
    const callA = CallId('call_d08f0c2c665a43a6b1ccdc66')
    const callB = CallId('call_35f75919a2884e37b0833b99')
    session.append('turn/start', { turn: 6 })
    session.append('step/start', { turn: 6, step: 12 })
    session.append('assistant/message', {
      stream: [],
      turn: 6,
      step: 12,
      message: createMessage({
        role: 'assistant',
        content: [
          { type: 'tool-call', id: callA, name: 'bash', arguments: '{}' },
          { type: 'tool-call', id: callB, name: 'bash', arguments: '{}' },
        ],
        source: { kind: 'model', provider: 'deepseek', model: 'deepseek-v4-flash' },
      }),
    }, { surfaceOp: 'append' })
    const callASeq = session.append('tool/call', {
      turn: 6, step: 12, callId: callA, name: 'bash', arguments: '{}',
    })
    const callBSeq = session.append('tool/call', {
      turn: 6, step: 12, callId: callB, name: 'bash', arguments: '{}',
    })
    const resultA = session.append('tool/result', {
      turn: 6,
      step: 12,
      message: createToolResultMessage({
        callId: callA,
        content: [{ type: 'text', text: 'A body' }],
        isError: false,
      }),
    }, { surfaceOp: 'append' })
    const resultB = session.append('tool/result', {
      turn: 6,
      step: 12,
      message: createToolResultMessage({
        callId: callB,
        content: [{ type: 'text', text: 'B body' }],
        isError: false,
      }),
    }, { surfaceOp: 'append' })
    return {
      session,
      callA: Number(callASeq.seq),
      callB: Number(callBSeq.seq),
      resultA: Number(resultA.seq),
      resultB: Number(resultB.seq),
    }
  }

  async function runtimeWithTool(): Promise<Context> {
    const ctx = new Context()
    contexts.push(ctx)
    await ctx.plugin(SystemPrompt).await()
    await ctx.plugin(ToolRuntime).await()
    installContextCompressionRetrieve(ctx, {})
    return ctx
  }

  function stubAgent(ctx: Context, session: Session): never {
    return {
      id: session.id,
      options: {},
      session,
      inbox: undefined,
      status: 'idle',
      ctx,
      send: () => {},
      followup: () => {},
      steer: () => ({ outcome: Promise.resolve({ status: 'rejected' as const }) }),
      inject: () => {},
      cancel() {},
      runMaintenance: (task: (signal: AbortSignal) => Promise<unknown>) => task(new AbortController().signal),
      whenIdle: () => Promise.resolve(),
    } as never
  }

  async function call(ctx: Context, session: Session, args: Record<string, unknown>): Promise<string> {
    const result = await ctx.tools.execute({
      name: 'context_compression_retrieve',
      arguments: args,
      callId: CallId(`recall-${String(Math.random())}`),
      signal: new AbortController().signal,
      agent: stubAgent(ctx, session),
    })
    const text = result.content.map(block => block.type === 'text' ? block.text : '').join('\n')
    if (result.isError) throw new Error(text)
    return text
  }

  it('serves call B its OWN body and never the adjacent call A result', async () => {
    const ctx = await runtimeWithTool()
    const fx = twoCallsOneStep('redirect-b')
    const text = await call(ctx, fx.session, {
      ref: `session://redirect-b/event/${String(fx.callB)}`,
    })
    expect(text).toContain('B body')
    expect(text).not.toContain('A body')
    expect(text).toContain(`redirected-from: event/${String(fx.callB)} (tool/call, no text body)`)
    expect(text).toContain(`redirected-to: event/${String(fx.resultB)} (tool/result, same call)`)
    expect(text).toContain('the requested seq is a call/step boundary; served the paired readable event')
  })

  it('names the served seq in the event line so the head never lies', async () => {
    const ctx = await runtimeWithTool()
    const fx = twoCallsOneStep('redirect-head')
    const text = await call(ctx, fx.session, {
      ref: `session://redirect-head/event/${String(fx.callB)}`,
    })
    expect(text).toContain(`event: tool/result (seq ${String(fx.resultB)})`)
    expect(text).not.toContain(`event: tool/result (seq ${String(fx.callB)})`)
  })

  it('keeps query / start_line / max_lines behaviour on the redirect path', async () => {
    const ctx = await runtimeWithTool()
    const fx = twoCallsOneStep('redirect-query')
    const ref = `session://redirect-query/event/${String(fx.callB)}`
    const queried = await call(ctx, fx.session, { ref, query: 'B body' })
    expect(queried).toContain('match: phrase')
    expect(queried).toContain('B body')
    const sliced = await call(ctx, fx.session, { ref, max_lines: 1 })
    expect(sliced).toContain('lines:')
    expect(sliced).toContain('B body')
  })

  it('renders a readable seq exactly as before — no redirected lines', async () => {
    const ctx = await runtimeWithTool()
    const fx = twoCallsOneStep('redirect-plain')
    const text = await call(ctx, fx.session, {
      ref: `session://redirect-plain/event/${String(fx.resultB)}`,
    })
    expect(text).not.toContain('redirected-')
    expect(text).not.toContain('call/step boundary')
    expect(text).toContain(`event: tool/result (seq ${String(fx.resultB)})`)
    expect(text).toContain('tool_call_id: call_35f75919a2884e37b0833b99')
    expect(text).toContain('B body')
  })

  it('keeps the accounting key on the seq the caller cited', async () => {
    // A redirect must not move `fileStem`/`savingsSeq` onto the served seq, or
    // the same body gets booked twice under two different refs.
    const ctx = await runtimeWithTool()
    const fx = twoCallsOneStep('redirect-file')
    const text = await call(ctx, fx.session, {
      ref: `session://redirect-file/event/${String(fx.callB)}`,
      to_file: true,
    })
    expect(text).toContain(`event-${String(fx.callB)}-`)
    expect(text).not.toContain(`event-${String(fx.resultB)}-`)
  })
})
