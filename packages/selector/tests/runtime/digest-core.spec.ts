/**
 * Per-turn digest: config surface, ingestion, denoise, chunking.
 *
 * Locks the six new settings keys (off by default, strict bounds), the
 * lossless id projection the cache key depends on, the noise masking rules
 * (error text NEVER masked), and the "never split a tool call from its result"
 * chunking invariant.
 */
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_CONTEXT_COMPRESSION_SETTINGS,
  DEFAULT_SEDIMENT_SETTINGS,
  parseContextCompressionSettings,
} from '../../src/runtime/config.ts'
import { decodeSedimentSettings } from '../../src/profiles.ts'
import { classifyToolResult } from '../../src/runtime/turn-tail/noise.ts'
import { collectTurnMessages, projectContentText, sliceTurnEvents, type DigestEvent } from '../../src/runtime/digest/ingest.ts'
import { denoiseMessages, hasErrorSignal } from '../../src/runtime/digest/denoise.ts'
import { chunkTurnMessages, DIGEST_MAX_CHUNKS } from '../../src/runtime/digest/chunk.ts'
import { digestKey, estimateTextTokens } from '../../src/runtime/digest/types.ts'
import type { DigestMessage } from '../../src/runtime/digest/types.ts'

function baseDoc(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    profile: 'balanced',
    custom: structuredClone(DEFAULT_CONTEXT_COMPRESSION_SETTINGS.custom),
    ...extra,
  }
}

describe('digest settings (six keys, off by default)', () => {
  it('defaults are neutral', () => {
    const sediment = DEFAULT_SEDIMENT_SETTINGS
    expect(sediment.digestEnabled).toBe(false)
    expect(sediment.digestProviderKind).toBe('aux')
    expect(sediment.digestChunkMaxTokens).toBe(3_500)
    expect(sediment.digestConcurrency).toBe(2)
    expect(sediment.digestCoverageMin).toBe(0.6)
    expect(sediment.digestBudgetMs).toBe(20_000)
  })

  it('a partial section fills the rest from the defaults', () => {
    const parsed = parseContextCompressionSettings(baseDoc({
      sediment: { digestEnabled: true, digestConcurrency: 4 },
    }))
    expect(parsed.sediment?.digestEnabled).toBe(true)
    expect(parsed.sediment?.digestConcurrency).toBe(4)
    expect(parsed.sediment?.digestChunkMaxTokens).toBe(3_500)
    expect(parsed.sediment?.digestProviderKind).toBe('aux')
  })

  it('out-of-range values throw with the field name', () => {
    expect(() => parseContextCompressionSettings(baseDoc({ sediment: { digestChunkMaxTokens: 0 } })))
      .toThrow(/digestChunkMaxTokens/u)
    expect(() => parseContextCompressionSettings(baseDoc({ sediment: { digestConcurrency: 9 } })))
      .toThrow(/digestConcurrency/u)
    expect(() => parseContextCompressionSettings(baseDoc({ sediment: { digestCoverageMin: 2 } })))
      .toThrow(/digestCoverageMin/u)
    expect(() => parseContextCompressionSettings(baseDoc({ sediment: { digestBudgetMs: 100 } })))
      .toThrow(/digestBudgetMs/u)
    expect(() => parseContextCompressionSettings(baseDoc({ sediment: { digestProviderKind: 'other' } })))
      .toThrow(/digestProviderKind/u)
    expect(() => parseContextCompressionSettings(baseDoc({ sediment: { digestEnabled: 'yes' } })))
      .toThrow(/digestEnabled/u)
  })

  it('boundary values are accepted', () => {
    const parsed = parseContextCompressionSettings(baseDoc({
      sediment: {
        digestChunkMaxTokens: 8_000,
        digestConcurrency: 1,
        digestCoverageMin: 0.3,
        digestBudgetMs: 60_000,
      },
    }))
    expect(parsed.sediment?.digestChunkMaxTokens).toBe(8_000)
    expect(parsed.sediment?.digestCoverageMin).toBe(0.3)
    const other = parseContextCompressionSettings(baseDoc({
      sediment: { digestChunkMaxTokens: 1_000, digestConcurrency: 4, digestCoverageMin: 1, digestBudgetMs: 2_000 },
    }))
    expect(other.sediment?.digestCoverageMin).toBe(1)
  })

  it('the browser mirror agrees on defaults and rejects the same values', () => {
    expect(decodeSedimentSettings(undefined)).toEqual({ ...DEFAULT_SEDIMENT_SETTINGS })
    // A partial document inherits the per-field digest defaults.
    expect(decodeSedimentSettings({ enabled: true })?.digestEnabled).toBe(false)
    expect(decodeSedimentSettings({ digestConcurrency: 9 })).toBeUndefined()
    expect(decodeSedimentSettings({ digestCoverageMin: 2 })).toBeUndefined()
    expect(decodeSedimentSettings({ digestProviderKind: 'x' })).toBeUndefined()
    expect(decodeSedimentSettings({ digestEnabled: true })?.digestEnabled).toBe(true)
  })
})

function event(seq: number, type: string, data: unknown): DigestEvent {
  return { seq, type, data }
}

interface FixtureMessage {
  readonly id: string
  readonly role: 'user' | 'assistant' | 'tool'
  readonly text: string
  readonly toolCallIds?: readonly string[]
  readonly toolCallId?: string
  readonly isError?: boolean
}

function messageRecord(message: FixtureMessage): Record<string, unknown> {
  const content: unknown[] = []
  if (message.text !== '') content.push({ type: 'text', text: message.text })
  for (const id of message.toolCallIds ?? []) content.push({ type: 'tool-call', id, name: 'read', arguments: '{"path":"a.ts"}' })
  return {
    id: message.id,
    role: message.role,
    content,
    source: message.role === 'tool' ? { kind: 'tool', callId: message.toolCallId } : { kind: 'human' },
    ...(message.toolCallId === undefined ? {} : { toolCallId: message.toolCallId }),
    ...(message.isError === true ? { isError: true } : {}),
  }
}

const readBody = Array.from({ length: 80 }, (_, index) => `line ${String(index)} of a.ts`).join('\n')

function turnFixture(): DigestEvent[] {
  return [
    event(0, 'turn/start', { turn: 3 }),
    event(1, 'user/message', messageRecord({ id: 'u1', role: 'user', text: '读 a.ts 并修 bug' })),
    event(2, 'assistant/message', {
      turn: 3, step: 1, message: messageRecord({ id: 'a1', role: 'assistant', text: '先读文件', toolCallIds: ['c1'] }),
    }),
    event(3, 'tool/call', { turn: 3, step: 1, callId: 'c1', name: 'read', arguments: '{"path":"a.ts"}' }),
    event(4, 'tool/result', {
      turn: 3, step: 1, message: messageRecord({ id: 't1', role: 'tool', text: readBody, toolCallId: 'c1' }),
    }),
    event(5, 'tool/call', { turn: 3, step: 1, callId: 'c2', name: 'bash', arguments: '{"command":"pnpm test"}' }),
    event(6, 'tool/result', {
      turn: 3,
      step: 1,
      message: messageRecord({ id: 't2', role: 'tool', text: 'error TS2345: bad argument', toolCallId: 'c2', isError: true }),
    }),
    event(7, 'assistant/message', {
      turn: 3, step: 1, message: messageRecord({ id: 'a2', role: 'assistant', text: '修好了' }),
    }),
    event(8, 'turn/end', { turn: 3, reason: 'submit' }),
    event(9, 'turn/start', { turn: 4 }),
    event(10, 'turn/end', { turn: 4, reason: 'submit' }),
  ]
}

describe('ingestion', () => {
  it('projects the turn in surface order with stable ids', () => {
    const messages = collectTurnMessages(turnFixture(), 3)
    expect(messages.map(message => message.id)).toEqual(['u1', 'a1', 't1', 't2', 'a2'])
    expect(messages[1]?.toolCallIds).toEqual(['c1'])
    expect(messages[2]?.toolName).toBe('read')
    expect(messages[2]?.path).toBe('a.ts')
    expect(messages[3]?.isError).toBe(true)
    expect(messages[3]?.toolName).toBe('bash')
  })

  it('slices exactly one turn', () => {
    expect(sliceTurnEvents(turnFixture(), 3).map(entry => entry.seq)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(sliceTurnEvents(turnFixture(), 4).map(entry => entry.seq)).toEqual([9])
    expect(sliceTurnEvents(turnFixture(), 99)).toEqual([])
  })

  it('projects content blocks to text without reasoning', () => {
    expect(projectContentText([
      { type: 'thinking', text: 'secret' },
      { type: 'text', text: 'visible' },
      { type: 'tool-call', id: 'x', name: 'grep', arguments: '{}' },
    ])).toBe('visible\n[tool_call grep {}]')
  })

  it('the cache key is stable and order-sensitive', () => {
    expect(digestKey(['a', 'b'])).toBe(digestKey(['a', 'b']))
    expect(digestKey(['a', 'b'])).not.toBe(digestKey(['b', 'a']))
    expect(digestKey(['a', 'b'])).toContain('v1:')
  })
})

describe('denoise', () => {
  it('returns the very same array when nothing is noise (zero copy)', () => {
    const messages = collectTurnMessages(turnFixture(), 3)
    // t1 is a bulk read → noise; strip it first so the rest is clean.
    const small = messages.map(message => (message.id === 't1' ? { ...message, text: 'one line' } : message))
    expect(denoiseMessages(small)).toBe(small)
  })

  it('masks a bulk read body but keeps the message count and order', () => {
    const messages = collectTurnMessages(turnFixture(), 3)
    const masked = denoiseMessages(messages, { bulkTokens: 100 })
    expect(masked).not.toBe(messages)
    expect(masked).toHaveLength(messages.length)
    expect(masked.map(message => message.id)).toEqual(messages.map(message => message.id))
    const read = masked.find(message => message.id === 't1')
    expect(read?.text).toMatch(/^\[noise: read a\.ts ±80 行\]$/u)
  })

  it('never masks an error result (verbatim diff is empty)', () => {
    const messages = collectTurnMessages(turnFixture(), 3)
    const masked = denoiseMessages(messages, { bulkTokens: 100 })
    const errorBefore = messages.find(message => message.id === 't2')
    const errorAfter = masked.find(message => message.id === 't2')
    expect(errorAfter?.text).toBe('error TS2345: bad argument')
    expect(errorAfter).toBe(errorBefore)
    expect(hasErrorSignal({ ...(errorBefore as DigestMessage) })).toBe(true)
  })

  it('keeps the LAST read of a path and masks the superseded one', () => {
    const messages: DigestMessage[] = [
      { id: 'r1', role: 'tool', text: 'short body', seq: 0, toolName: 'read', path: 'b.ts' },
      { id: 'r2', role: 'tool', text: 'short body 2', seq: 1, toolName: 'read', path: 'b.ts' },
    ]
    const masked = denoiseMessages(messages)
    expect(masked[0]?.text).toMatch(/^\[noise: read b\.ts/u)
    expect(masked[1]?.text).toBe('short body 2')
  })

  it('the shared classifier agrees with the turn-tail rules', () => {
    expect(classifyToolResult('read', 'x'.repeat(10)).noise).toBe(false)
    expect(classifyToolResult('read', 'x'.repeat(10), { superseded: true }).reason).toBe('superseded-read')
    expect(classifyToolResult('read', 'x'.repeat(20_000)).reason).toBe('bulk-read')
    expect(classifyToolResult('bash', 'x'.repeat(20_000)).noise).toBe(false)
  })
})

describe('chunking', () => {
  it('never splits a call from its result', () => {
    const messages = collectTurnMessages(turnFixture(), 3)
    const chunks = chunkTurnMessages(messages, { maxTokens: 40, maxChunks: DIGEST_MAX_CHUNKS })
    const callChunk = chunks.find(chunk => chunk.messages.some(message => message.id === 'a1'))
    expect(callChunk?.messages.map(message => message.id)).toEqual(['a1', 't1'])
    const secondCall = chunks.find(chunk => chunk.messages.some(message => message.id === 't2'))
    expect(secondCall?.messages.map(message => message.id).includes('a2')).toBe(true)
  })

  it('respects the chunk-count ceiling', () => {
    const messages: DigestMessage[] = Array.from({ length: 40 }, (_, index) => ({
      id: `m${String(index)}`,
      role: 'user' as const,
      text: 'y'.repeat(400),
      seq: index,
    }))
    const chunks = chunkTurnMessages(messages, { maxTokens: 100, maxChunks: 3 })
    expect(chunks.length).toBeLessThanOrEqual(3)
    expect(chunks.flatMap(chunk => chunk.messages).map(message => message.id))
      .toEqual(messages.map(message => message.id))
  })

  it('marks an indivisible oversized unit instead of splitting it', () => {
    const messages: DigestMessage[] = [
      { id: 'a1', role: 'assistant', text: 'call', seq: 0, toolCallIds: ['c1'] },
      { id: 't1', role: 'tool', text: 'z'.repeat(40_000), seq: 1, toolCallId: 'c1', toolName: 'read' },
    ]
    const chunks = chunkTurnMessages(messages, { maxTokens: 100, maxChunks: 6 })
    expect(chunks).toHaveLength(1)
    expect(chunks[0]?.oversize).toBe(true)
    expect(chunks[0]?.messages.map(message => message.id)).toEqual(['a1', 't1'])
  })

  it('meters text the same way the corpus estimator does', () => {
    expect(estimateTextTokens('')).toBe(0)
    expect(estimateTextTokens('abcd')).toBe(1)
    expect(estimateTextTokens('中文')).toBe(2)
  })
})
