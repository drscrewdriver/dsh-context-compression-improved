/**
 * Turn ingestion: project one turn's durable events into `DigestMessage`s.
 *
 * The projection is deliberately lossless about `Message.id` — the digest key
 * is derived from those ids, and the compaction side re-finds the digest by
 * the same ids in `SummarizationInput.messages`.
 *
 * @module runtime/digest/ingest
 */
import { pathFromArgs } from '../turn-tail/delta.ts'
import type { DigestMessage } from './types.ts'

/** The minimal event face this module reads (loose on purpose: no Session import). */
export interface DigestEvent {
  readonly seq: number
  readonly type: string
  readonly data?: unknown
}

interface TextBlockLike { readonly type?: unknown, readonly text?: unknown }
interface ToolCallBlockLike { readonly type?: unknown, readonly id?: unknown, readonly name?: unknown, readonly arguments?: unknown }

function blocksOf(record: Record<string, unknown>): readonly unknown[] {
  const content = record.content
  return Array.isArray(content) ? content : []
}

/** Plain-text projection of content blocks (reasoning and binary blocks dropped). */
export function projectContentText(content: readonly unknown[]): string {
  const parts: string[] = []
  for (const block of content) {
    if (typeof block !== 'object' || block === null) continue
    const record = block as Record<string, unknown>
    const type = record.type
    if (type === 'text') {
      const text = (record as TextBlockLike).text
      if (typeof text === 'string' && text !== '') parts.push(text)
      continue
    }
    if (type === 'tool-call') {
      const call = record as ToolCallBlockLike
      const name = typeof call.name === 'string' ? call.name : 'tool'
      const args = typeof call.arguments === 'string' ? call.arguments : ''
      parts.push(`[tool_call ${name} ${truncate(args, 400)}]`)
    }
  }
  return parts.join('\n')
}

/** Concatenated reasoning/thinking blocks (the scratchpad, not the message). */
export function projectReasoningText(content: readonly unknown[]): string {
  const parts: string[] = []
  for (const block of content) {
    if (typeof block !== 'object' || block === null) continue
    const record = block as Record<string, unknown>
    if (record.type !== 'reasoning' && record.type !== 'thinking') continue
    const text = record.text
    if (typeof text === 'string' && text !== '') parts.push(text)
  }
  return parts.join('\n')
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}…`
}

/** Tool call ids carried by one assistant message. */
export function toolCallIdsOf(content: readonly unknown[]): string[] {
  const ids: string[] = []
  for (const block of content) {
    if (typeof block !== 'object' || block === null) continue
    const record = block as ToolCallBlockLike
    if (record.type !== 'tool-call') continue
    if (typeof record.id === 'string') ids.push(record.id)
  }
  return ids
}

function dataOf(event: DigestEvent): Record<string, unknown> | undefined {
  const data = event.data
  return typeof data === 'object' && data !== null ? data as Record<string, unknown> : undefined
}

/**
 * Slice one turn's events: from its `turn/start` up to (excluding) its
 * `turn/end`. A turn whose start is missing falls back to the events after the
 * previous `turn/end`.
 * @param events - the session's event list in seq order.
 * @param turn - the turn to slice.
 * @returns the turn's events (empty when the turn is not in the log).
 */
export function sliceTurnEvents(events: readonly DigestEvent[], turn: number): DigestEvent[] {
  let start = -1
  for (let index = 0; index < events.length; index += 1) {
    const event = events[index]
    if (event?.type !== 'turn/start') continue
    if (dataOf(event)?.turn === turn) { start = index; break }
  }
  if (start === -1) {
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const event = events[index]
      if (event?.type !== 'turn/end') continue
      if (dataOf(event)?.turn === turn) { start = index; break }
    }
    if (start === -1) return []
  }
  const out: DigestEvent[] = []
  for (let index = start; index < events.length; index += 1) {
    const event = events[index]
    if (event === undefined) continue
    if (event.type === 'turn/end' && dataOf(event)?.turn === turn) break
    out.push(event)
  }
  return out
}

function callIndex(events: readonly DigestEvent[]): Map<string, { name: string, args: string }> {
  const index = new Map<string, { name: string, args: string }>()
  for (const event of events) {
    if (event.type !== 'tool/call') continue
    const data = dataOf(event)
    const callId = data?.callId
    if (typeof callId !== 'string') continue
    index.set(callId, {
      name: typeof data?.name === 'string' ? data.name : 'tool',
      args: typeof data?.arguments === 'string' ? data.arguments : '',
    })
  }
  return index
}

/**
 * Project one turn into digest messages.
 *
 * Only surface-bearing events are read: `system/message`, `developer/message`,
 * `user/message`, `assistant/message` and `tool/result`. Tool names and
 * arguments are resolved from the session-wide `tool/call` log so a tool result
 * always carries the name that produced it.
 * @param events - the session's event list in seq order.
 * @param turn - the turn to ingest.
 * @returns the turn's messages in surface order.
 */
export function collectTurnMessages(events: readonly DigestEvent[], turn: number): DigestMessage[] {
  const slice = sliceTurnEvents(events, turn)
  const calls = callIndex(events)
  const out: DigestMessage[] = []
  for (const event of slice) {
    const data = dataOf(event)
    if (data === undefined) continue
    const raw = event.type === 'assistant/message' || event.type === 'tool/result' || event.type === 'system/message'
      ? data.message
      : event.type === 'user/message' ? data : undefined
    if (typeof raw !== 'object' || raw === null) continue
    const message = raw as Record<string, unknown>
    const id = message.id
    if (typeof id !== 'string') continue
    const role = event.type === 'tool/result' ? 'tool'
      : event.type === 'assistant/message' ? 'assistant'
      : event.type === 'user/message' ? 'user'
      : event.type === 'system/message' ? 'system' : 'developer'
    const content = blocksOf(message)
    const text = projectContentText(content)
    const reasoning = projectReasoningText(content)
    const toolCallIds = toolCallIdsOf(content)
    const callId = typeof message.toolCallId === 'string' ? message.toolCallId : undefined
    const call = callId === undefined ? undefined : calls.get(callId)
    const path = call === undefined ? undefined : pathFromArgs(call.args)
    out.push({
      id,
      role,
      text,
      seq: out.length,
      ...(toolCallIds.length === 0 ? {} : { toolCallIds }),
      ...(callId === undefined ? {} : { toolCallId: callId }),
      ...(call === undefined ? {} : { toolName: call.name }),
      ...(message.isError === true ? { isError: true } : {}),
      ...(path === undefined ? {} : { path }),
      ...(reasoning === '' ? {} : { reasoning }),
    })
  }
  return out
}
