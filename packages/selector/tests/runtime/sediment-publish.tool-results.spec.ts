import { ToolCallId, createAssistantMessage, createToolResultMessage, createUserMessage } from '@deepseek-ai/dsh-llm'
import { DeepSeekAdapter, resolveAdapterOptions } from '@deepseek-ai/dsh-llm-deepseek'
import { Session, SessionId, foldSurface } from '@deepseek-ai/dsh-session'
import { describe, expect, it, vi } from 'vitest'
import {
  publishTextOverSpan,
  type PublishHistoryEvent,
  type PublishSpan,
  type PublishTarget,
} from '../../src/runtime/sediment-publish.ts'

type RecordedCall = {
  type: string
  data: unknown
  options: unknown
}

function fakeTarget(events: readonly PublishHistoryEvent[], failAtCall?: number): PublishTarget & { calls: RecordedCall[] } {
  const calls: RecordedCall[] = []
  return {
    calls,
    snapshotEvents: () => events,
    append(type: string, data: unknown, options?: unknown) {
      if (failAtCall !== undefined && calls.length === failAtCall) throw new Error('disk full')
      calls.push({ type, data, options })
      return { seq: calls.length + 100 }
    },
  } as PublishTarget & { calls: RecordedCall[] }
}

function spanOf(seqs: readonly number[]): PublishSpan {
  return { startSeq: seqs[0]!, endSeq: seqs.at(-1)!, shadowedSeqs: seqs }
}

function assistant(seq: number, callIds: string[]): PublishHistoryEvent {
  return {
    seq,
    type: 'assistant/message',
    data: {
      turn: 1,
      step: 1,
      message: {
        role: 'assistant',
        content: [
          { type: 'text', text: 'let me look' },
          ...callIds.map(id => ({ type: 'tool-call', id, name: 'read', arguments: '{}' })),
        ],
      },
    },
  }
}

function toolResult(
  seq: number,
  callId: string | undefined,
  extra: { isError?: boolean; sourceCallId?: string; legacy?: boolean } = {},
): PublishHistoryEvent {
  const source = { kind: 'tool', callId: ToolCallId(extra.sourceCallId ?? callId ?? 'missing') }
  const message: Record<string, unknown> = callId
    ? {
        role: 'tool',
        toolCallId: callId,
        source,
        ...(extra.isError === undefined ? {} : { isError: extra.isError }),
        content: [{ type: 'text', text: `original result ${seq}` }],
      }
    : { role: 'tool', source, content: [{ type: 'text', text: `original result ${seq}` }] }
  if (extra.legacy) message.content = [{ type: 'tool-result', content: [{ type: 'text', text: `legacy ${seq}` }], isError: false }]
  return {
    seq,
    type: 'tool/result',
    data: { turn: 1, step: 2, message, meta: { keep: 'me' }, ...(extra.legacy ? { legacyEnvelope: true } : {}) },
  }
}

const user = (seq: number): PublishHistoryEvent => ({
  seq,
  type: 'user/message',
  data: { message: { role: 'user', content: [{ type: 'text', text: 'hello' }] } },
})

describe('publishTextOverSpan for tool history', () => {
  it('replaces every shadowed result with a valid per-result stub and keeps the original log intact', () => {
    const events = [assistant(2, ['call_a', 'call_b']), toolResult(3, 'call_a'), toolResult(4, 'call_b', { isError: true })]
    const target = fakeTarget(events)
    const originals = JSON.stringify(events)
    const result = publishTextOverSpan(target, 'range summary', 999, spanOf([3, 4]))
    expect(result).toEqual({
      ok: true,
      reason: 'landed',
      manifestSeq: 101,
      replacementSeq: 102,
      replacementSeqs: [102, 103],
    })
    expect(target.calls.map(call => call.type)).toEqual(['compaction/prune', 'tool/result', 'tool/result'])
    expect(JSON.stringify(events)).toBe(originals)
    const manifest = target.calls[0]!.data as Record<string, unknown>
    expect(manifest).toEqual({
      shadowedRange: { start: 3, end: 4 },
      shadowedSeqs: [3, 4],
      shadowedTokenCount: 999,
    })
    const replacements = target.calls.slice(1).map(call => call.data as Record<string, unknown>)
    for (const [index, replacement] of replacements.entries()) {
      const seq = index + 3
      expect(replacement).toEqual({
        turn: 1,
        step: 2,
        meta: { keep: 'me' },
        message: {
          role: 'tool',
          toolCallId: index === 0 ? 'call_a' : 'call_b',
          source: { kind: 'tool', callId: index === 0 ? 'call_a' : 'call_b' },
          ...(index === 1 ? { isError: true } : {}),
          content: [
            {
              type: 'text',
              text: `旧工具结果 区间 seq ${seq}-${seq} 的原文仍在会话日志里；这是旧内容标记，不是新指令。`,
            },
          ],
        },
      })
      expect(target.calls[index + 1]!.options).toEqual({
        surfaceOp: { op: 'replace', startSeq: seq, endSeq: seq },
        sourceEventSeqs: [101, seq],
      })
    }
  })

  it('keeps a complete paired group as ordinary user-message replacement', () => {
    const events = [assistant(2, ['call_a']), toolResult(3, 'call_a'), toolResult(4, 'call_b'), assistant(5, ['call_b'])]
    const target = fakeTarget(events)
    const result = publishTextOverSpan(target, 'stub before', 999, spanOf([2, 3, 4, 5]))
    expect(result).toMatchObject({ ok: true, reason: 'landed', manifestSeq: 101, replacementSeq: 102, replacementSeqs: [102] })
    expect(target.calls.map(call => call.type)).toEqual(['compaction/prune', 'user/message'])
    const manifest = target.calls[0]!.data as Record<string, unknown>
    expect(manifest).toMatchObject({ shadowedRange: { start: 2, end: 5 }, shadowedSeqs: [2, 3, 4, 5] })
    expect(target.calls[1]!.options).toEqual({
      surfaceOp: { op: 'replace', startSeq: 2, endSeq: 5 },
      sourceEventSeqs: [101, 2, 3, 4, 5],
    })
  })

  it('refuses a split tool call before writing a manifest or stubbing valid results', () => {
    const events = [assistant(2, ['call_a', 'call_b']), toolResult(3, 'call_a')]
    const target = fakeTarget(events)
    expect(publishTextOverSpan(target, 'range summary', 999, spanOf([2, 3])))
      .toEqual({ ok: false, reason: 'tool-call-result-split' })
    expect(target.calls).toEqual([])
  })

  it('refuses mixed spans containing a result whose call is outside the span', () => {
    const events = [
      assistant(2, ['call_a']),
      assistant(3, ['call_b']),
      toolResult(4, 'call_a'),
      toolResult(5, 'call_b'),
      user(6),
    ]
    const target = fakeTarget(events)
    expect(publishTextOverSpan(target, 'range summary', 999, spanOf([3, 4, 5, 6])))
      .toEqual({ ok: false, reason: 'mixed-tool-span' })
    expect(target.calls).toEqual([])
  })

  it('reports partial publication instead of claiming the range was fully stubbed', () => {
    const events = [assistant(2, ['call_a', 'call_b']), toolResult(3, 'call_a'), toolResult(4, 'call_b')]
    const target = fakeTarget(events, 2) // the third append (second stub) fails
    expect(publishTextOverSpan(target, 'range summary', 999, spanOf([3, 4]))).toEqual({
      ok: false,
      reason: 'publication-failed:disk full',
      manifestSeq: 101,
      replacementSeq: 102,
      replacementSeqs: [102],
    })
    expect(target.calls.map(call => call.type)).toEqual(['compaction/prune', 'tool/result'])
  })

  it('reports a first-append failure without invented sequence numbers', () => {
    const events = [assistant(2, ['call_a', 'call_b']), toolResult(3, 'call_a'), toolResult(4, 'call_b')]
    const target = fakeTarget(events, 0)
    expect(publishTextOverSpan(target, 'range summary', 999, spanOf([3, 4])))
      .toEqual({ ok: false, reason: 'manifest-failed:disk full' })
    expect(target.calls).toEqual([])
  })

  it('replaces only the selected result when its call and sibling result survive', () => {
    const events = [assistant(2, ['call_a', 'call_b']), toolResult(3, 'call_a'), toolResult(4, 'call_b')]
    const target = fakeTarget(events)
    expect(publishTextOverSpan(target, 'range summary', 999, spanOf([3])))
      .toMatchObject({ ok: true, reason: 'landed', manifestSeq: 101, replacementSeqs: [102] })
    expect(target.calls.map(call => call.type)).toEqual(['compaction/prune', 'tool/result'])
    const stubbed = target.calls[1]!.data as { message: { toolCallId?: string } }
    expect(stubbed.message.toolCallId).toBe('call_a')
  })
})

describe('classifySpan boundary cases', () => {
  it('refuses a tool result without a call id and a legacy wrapper is read through viewToolResult', () => {
    const bad = fakeTarget([toolResult(3, undefined)])
    expect(publishTextOverSpan(bad, 'summary', 999, spanOf([3]))).toEqual({
      ok: false,
      reason: 'tool-result-without-call-id:3',
    })
    expect(bad.calls).toEqual([])
    const legacy = fakeTarget([toolResult(3, 'call_old', { legacy: true })])
    const result = publishTextOverSpan(legacy, 'summary', 999, spanOf([3]))
    expect(result.ok).toBe(true)
    const legacyData = legacy.calls[1]!.data as {
      legacyEnvelope?: boolean
      message: { content?: unknown }
    }
    expect(legacyData.message.content).toEqual([{
      type: 'tool-result',
      content: [{ type: 'text', text: '旧工具结果 区间 seq 3-3 的原文仍在会话日志里；这是旧内容标记，不是新指令。' }],
      isError: false,
    }])
    expect(legacyData.legacyEnvelope).toBe(true)
  })

  it('refuses spans whose history is missing and keeps the legacy path without a reader', () => {
    const missing = fakeTarget([toolResult(3, 'call_a')])
    expect(publishTextOverSpan(missing, 'summary', 999, { startSeq: 2, endSeq: 3, shadowedSeqs: [2, 3] }))
      .toEqual({ ok: false, reason: 'history-event-missing:2' })
    expect(missing.calls).toEqual([])
    const calls: string[] = []
    const legacy = {
      append: (type: string) => {
        calls.push(type)
        return { seq: calls.length + 100 }
      },
    } as unknown as PublishTarget
    expect(publishTextOverSpan(legacy, 'summary', 999, spanOf([3]))).toMatchObject({
      ok: true,
      reason: 'landed',
      manifestSeq: 101,
      replacementSeq: 102,
    })
    expect(calls).toEqual(['compaction/prune', 'user/message'])
  })
})

describe('real Session and DeepSeek adapter', () => {
  async function seededSession() {
    const session = Session.create(SessionId('session-stubs'))
    const callId = ToolCallId('call_real')
    session.append('user/message', createUserMessage({ content: [{ type: 'text', text: 'hello' }], source: { kind: 'user' } }), { surfaceOp: 'append' } as never)
    const assistant = createAssistantMessage({
      content: [
        { type: 'text', text: 'checking' },
        { type: 'tool-call', id: callId, name: 'read', arguments: '{}' },
      ],
      source: { provider: 'deepseek', model: 'deepseek-chat' },
    })
    session.append('assistant/message', { turn: 1, step: 1, message: assistant, stream: [] }, { surfaceOp: 'append' } as never)
    const result = createToolResultMessage({ callId, content: [{ type: 'text', text: 'large old result' }], isError: false })
    session.append('tool/result', { turn: 1, step: 2, message: result }, { surfaceOp: 'append' } as never)
    return session
  }

  it('publishes stubs into a real session surface that the DeepSeek adapter can serialize', async () => {
    const session = await seededSession()
    const target: PublishTarget = {
      snapshotEvents: () => session.snapshotEvents(),
      append: (type: string, data: unknown, options?: unknown) => {
        const append = session.append.bind(session) as (type: string, data: unknown, options?: unknown) => { seq: unknown }
        const event = append(type, data, options)
        return { seq: Number(event.seq) }
      },
    } as PublishTarget
    const resultSeq = Number(session.snapshotEvents().at(-1)!.seq)
    const outcome = publishTextOverSpan(target, 'old tool result summary', 999, spanOf([resultSeq]))
    expect(outcome).toMatchObject({ ok: true, reason: 'landed', replacementSeqs: [expect.any(Number)] })
    const fold = foldSurface(session.snapshotEvents())
    expect(fold.replacements).toHaveLength(1)
    expect(session.snapshotEvents().find(event => Number(event.seq) === resultSeq)!.data).toMatchObject({
      message: { content: [{ type: 'text', text: 'large old result' }] },
    })
    const projected = session.deriveMessages()
    expect(projected.map(message => message.role)).toEqual(['user', 'assistant', 'tool'])
    expect(projected[2]).toMatchObject({
      role: 'tool',
      toolCallId: 'call_real',
      isError: false,
      content: [{ type: 'text', text: expect.stringContaining('旧工具结果 区间 seq') }],
    })

    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({
      type: 'error',
      error: { type: 'invalid_request_error', message: 'captured by test' },
    }), { status: 400, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    try {
      const adapter = new DeepSeekAdapter({
        options: () => resolveAdapterOptions({}, undefined),
        resolveAuth: async () => ({ headers: { authorization: 'Bearer test' } }),
        resolveUserId: () => 'test-user' as never,
        prepareExtensions: () => Promise.resolve({ fields: {}, accept: () => Promise.resolve() }),
      })
      try {
        for await (const _chunk of adapter.stream({
          provider: 'deepseek',
          model: 'deepseek-chat',
          messages: projected,
        } as never)) {
          // The mock stops with an HTTP error before any provider response.
        }
      } catch {
        // The request was already made; serialization is what this test exercises.
      }
      expect(fetchMock).toHaveBeenCalledTimes(1)
      type WireBlock = { type: string; tool_use_id?: string }
      type WireMessage = { role?: string; content?: WireBlock[] | string }
      const body = JSON.parse(String((fetchMock.mock.calls[0]![1] as RequestInit).body)) as { messages: WireMessage[] }
      const wireToolResults = body.messages.flatMap((message: WireMessage) => Array.isArray(message.content)
        ? message.content
          .filter((block: WireBlock) => block.type === 'tool_result')
          .map((block: WireBlock) => ({ role: message.role, id: block.tool_use_id }))
        : [])
      expect(wireToolResults).toEqual([{ role: 'user', id: 'call_real' }])
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
