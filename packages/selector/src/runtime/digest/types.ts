/**
 * Per-turn digest value types (plan turntail-compaction-takeover).
 *
 * A digest is the PRE-computed summary of one turn: produced after `turn/end`
 * by an auxiliary model, stored under a key derived from the turn's stable
 * `Message.id` set, and `assemble`d at compaction time so the durable lock
 * only pays for memory work.
 *
 * @module runtime/digest/types
 */
import { createHash } from 'node:crypto'

/** One conversation message reduced to what a digest prompt needs. */
export interface DigestMessage {
  /** Stable `Message.id`: the cache key component that survives every boundary. */
  readonly id: string
  readonly role: 'system' | 'developer' | 'user' | 'assistant' | 'tool'
  /** Plain-text projection of the message's content blocks. */
  readonly text: string
  /** Tool call ids carried by an assistant message (pairing boundary markers). */
  readonly toolCallIds?: readonly string[]
  /** The call id an assistant tool call answers (tool role only). */
  readonly toolCallId?: string
  /** Name of the tool that produced this result (tool role only). */
  readonly toolName?: string
  /** Whether the tool invocation failed; failed results are never masked. */
  readonly isError?: boolean
  /** Resolved read path, when the tool call arguments named one. */
  readonly path?: string
  /** 1-based surface position inside the turn (assembly ordering). */
  readonly seq: number
  /**
   * The model's scratchpad for this message (plan cci-segment-denoise task_8.10).
   * Never part of `text`: the visible message must stay the answer, but the
   * reasoning carries real decisions and is trimmed to `denoiseReasoningTokens`
   * at the denoise seam instead of being silently dropped.
   */
  readonly reasoning?: string
}

/** One stored digest row (one JSONL line). */
export interface DigestEntry {
  /** `sha256(messageIds.join(','))` + version — the cache key. */
  readonly key: string
  readonly turn: number
  readonly messageIds: readonly string[]
  readonly text: string
  readonly tokens: number
  readonly model: string
  readonly version: number
  readonly createdAt: number
  readonly startSeq: number
  readonly endSeq: number
  /** Set once a later compaction absorbed the turn: no longer a hit. */
  readonly consumed?: boolean
  /** Chunks that fell back to a mechanical rule line. */
  readonly failedChunks?: number
}

/** Bump to invalidate every stored key. */
export const DIGEST_VERSION = 1

/** Exact same meter the replay corpus estimator uses (CJK-aware). */
export function estimateTextTokens(text: string): number {
  if (text === '') return 0
  const cjk = (text.match(/[\u4e00-\u9fff]/g) ?? []).length
  return Math.ceil(cjk / 1.5 + (text.length - cjk) / 4)
}

/** Meter for a message batch. */
export function digestMessagesTokens(messages: readonly DigestMessage[]): number {
  return messages.reduce((sum, message) => sum + estimateTextTokens(message.text), 0)
}

/** Stable cache key for an exact message-id set. */
export function digestKey(messageIds: readonly string[], version = DIGEST_VERSION): string {
  return `v${String(version)}:${createHash('sha256').update(messageIds.join(',')).digest('hex')}`
}
