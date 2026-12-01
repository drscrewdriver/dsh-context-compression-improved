/**
 * Pass-through recognition: messages that are already a compaction checkpoint.
 *
 * `buildSummarizationInput` derives a message for EVERY surface node in the
 * shadowed span, including a checkpoint a previous compaction wrote. That
 * checkpoint is already framed prose; re-summarising it spends a call, washes
 * out exact identifiers, and double-counts the previous round's saving. It is
 * therefore copied verbatim — in the numbered-input order — by both the
 * assembled path and the `/ctx-compact now` path (one shared predicate).
 *
 * @module runtime/digest/passthrough
 */
import type { DigestEntry } from './types.ts'

/** The minimal message face this module needs. */
export interface PassThroughMessage {
  readonly id?: unknown
  readonly role?: unknown
  readonly source?: unknown
  readonly content?: readonly unknown[]
}

type CheckpointPredicate = (source: unknown) => boolean

let hostPredicate: CheckpointPredicate | undefined

/**
 * Resolve the Host's public `isCompactCheckpointSource`; a stripped host (or a
 * host whose compaction package is absent) falls back to the marker shape.
 */
export async function loadCheckpointPredicate(): Promise<CheckpointPredicate | undefined> {
  try {
    const mod = (await import('@deepseek-ai/dsh-compaction')) as { isCompactCheckpointSource?: CheckpointPredicate }
    if (typeof mod.isCompactCheckpointSource === 'function') hostPredicate = mod.isCompactCheckpointSource
  } catch {
    hostPredicate = undefined
  }
  return hostPredicate
}

/** Synchronous readiness hook for tests. */
export function setCheckpointPredicate(predicate: CheckpointPredicate | undefined): void {
  hostPredicate = predicate
}

function markerShape(source: unknown): boolean {
  return typeof source === 'object' && source !== null
    && (source as { kind?: unknown }).kind === 'compact-checkpoint'
}

/**
 * Whether one message is an already-compacted checkpoint.
 * @param message - a message from `SummarizationInput.messages`.
 * @returns true when the source carries the backend-independent marker.
 */
export function isPassThrough(message: PassThroughMessage): boolean {
  const source = message.source
  if (source === undefined) return false
  const predicate = hostPredicate
  if (predicate !== undefined) {
    try {
      if (predicate(source)) return true
    } catch {
      // fall through to the marker-shape check
    }
  }
  return markerShape(source)
}

/** One measured segment of the summarization input. */
export interface SplitSegment {
  readonly kind: 'system' | 'passthrough' | 'compressible'
  readonly start: number
  readonly end: number
  readonly messages: readonly PassThroughMessage[]
}

/**
 * Split the input into system / pass-through / compressible segments, preserving
 * surface order. The system head is kept out of BOTH coverage sides: it is not
 * content being compressed, so counting it would dilute every ratio.
 * @param messages - `SummarizationInput.messages`.
 * @returns ordered segments covering the input exactly once.
 */
export function splitPassThrough(messages: readonly PassThroughMessage[]): SplitSegment[] {
  const segments: SplitSegment[] = []
  const push = (kind: SplitSegment['kind'], index: number): void => {
    const last = segments[segments.length - 1]
    if (last !== undefined && last.kind === kind) {
      segments[segments.length - 1] = { ...last, end: index + 1, messages: [...last.messages, messages[index] as PassThroughMessage] }
      return
    }
    segments.push({ kind, start: index, end: index + 1, messages: [messages[index] as PassThroughMessage] })
  }
  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index]
    if (message === undefined) continue
    if (message.role === 'system') push('system', index)
    else if (isPassThrough(message)) push('passthrough', index)
    else push('compressible', index)
  }
  return segments
}

/** Digest entries that a pass-through span made obsolete, by message id. */
export function consumedIdsFor(entries: readonly DigestEntry[]): string[] {
  return entries.flatMap(entry => [...entry.messageIds])
}
