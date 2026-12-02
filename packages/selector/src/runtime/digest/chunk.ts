/**
 * Chunking: cut a turn into auxiliary-model-sized pieces WITHOUT splitting a
 * tool call from its result.
 *
 * A chunk is the unit one auxiliary call summarises. The pairing rule is hard:
 * an assistant message carrying `tool-call` blocks starts an atomic unit that
 * absorbs the tool results answering those calls; a unit is never divided.
 *
 * @module runtime/digest/chunk
 */
import { digestMessagesTokens } from './types.ts'
import type { DigestMessage } from './types.ts'

/** One summarizable piece of a turn. */
export interface DigestChunk {
  readonly index: number
  readonly messages: readonly DigestMessage[]
  readonly tokens: number
  /** True when the atomic unit alone already exceeds the budget. */
  readonly oversize: boolean
}

/** One atomic call/result group. */
export interface AtomicUnit {
  readonly messages: DigestMessage[]
  readonly tokens: number
}

/**
 * Group messages into atomic units: an assistant message carrying tool calls
 * absorbs the tool results answering them. A unit is NEVER divided — that is
 * the hard pairing rule the denoise segmenter inherits (plan
 * cci-segment-denoise: segments are cut on unit boundaries, never inside one).
 * @param messages - one turn in surface order.
 * @returns the units in order.
 */
export function atomicUnits(messages: readonly DigestMessage[]): AtomicUnit[] {
  const units: AtomicUnit[] = []
  let index = 0
  while (index < messages.length) {
    const head = messages[index]
    if (head === undefined) { index += 1; continue }
    const group: DigestMessage[] = [head]
    index += 1
    const callIds = new Set(head.toolCallIds ?? [])
    while (index < messages.length && callIds.size > 0) {
      const next = messages[index]
      if (next === undefined || next.role !== 'tool' || next.toolCallId === undefined) break
      if (!callIds.has(next.toolCallId)) break
      group.push(next)
      index += 1
    }
    units.push({ messages: group, tokens: digestMessagesTokens(group) })
  }
  return units
}

/**
 * Split one turn into at most `maxChunks` chunks of at most `maxTokens` each.
 * @param messages - one denoised turn in surface order.
 * @param options - token budget per chunk and the chunk count ceiling.
 * @returns chunks; an indivisible over-budget unit becomes its own `oversize` chunk.
 */
export function chunkTurnMessages(
  messages: readonly DigestMessage[],
  options: { readonly maxTokens: number, readonly maxChunks: number },
): DigestChunk[] {
  const maxTokens = Math.max(1, options.maxTokens)
  const maxChunks = Math.max(1, options.maxChunks)
  const chunks: Array<{ messages: DigestMessage[], tokens: number, oversize: boolean }> = []
  for (const unit of atomicUnits(messages)) {
    const last = chunks[chunks.length - 1]
    const fits = last !== undefined && !last.oversize && last.tokens + unit.tokens <= maxTokens
    if (fits && last !== undefined) {
      last.messages.push(...unit.messages)
      last.tokens += unit.tokens
      continue
    }
    chunks.push({ messages: [...unit.messages], tokens: unit.tokens, oversize: unit.tokens > maxTokens })
  }
  // Merging only ever JOINS neighbours, so pairing can never be broken.
  while (chunks.length > maxChunks) {
    let bestIndex = 0
    let bestCost = Number.POSITIVE_INFINITY
    for (let index = 0; index + 1 < chunks.length; index += 1) {
      const left = chunks[index]
      const right = chunks[index + 1]
      if (left === undefined || right === undefined) continue
      const cost = left.tokens + right.tokens
      if (cost < bestCost) { bestCost = cost; bestIndex = index }
    }
    const left = chunks[bestIndex]
    const right = chunks[bestIndex + 1]
    if (left === undefined || right === undefined) break
    left.messages.push(...right.messages)
    left.tokens += right.tokens
    left.oversize = left.tokens > maxTokens
    chunks.splice(bestIndex + 1, 1)
  }
  return chunks.map((chunk, index) => ({
    index,
    messages: chunk.messages,
    tokens: chunk.tokens,
    oversize: chunk.oversize,
  }))
}

/** Default ceiling on chunks per turn (plan §三.3). */
export const DIGEST_MAX_CHUNKS = 6
