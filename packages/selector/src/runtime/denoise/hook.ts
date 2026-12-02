/**
 * `session/event` wiring for incremental denoising (plan cci-segment-denoise
 * Phase 4).
 *
 * A `tool/result` event is the cheapest dispatch point available: by the time
 * it is durable, the whole atomic unit that produced it is complete, so the
 * segment can be denoised while the turn is still running. The seam performs
 * NO append, so it needs no `deferOutsideAppend` — it only hands work to the
 * denoiser.
 *
 * @module runtime/denoise/hook
 */
import { collectTurnMessages, type DigestEvent } from '../digest/ingest.ts'
import type { SegmentDenoiser } from './incremental.ts'
import { buildSegments, type TurnSegment } from './segment.ts'

/** The minimal session face this seam reads. */
export interface DenoiseSession {
  readonly id: string | number
}

/** Deps of the hook. */
export interface DenoiseHookDeps {
  /** Resolve (or lazily create) the denoiser of one session. */
  readonly denoiserFor: (sessionId: string) => SegmentDenoiser
  /** Read the session's event log. */
  readonly eventsOf: (session: never) => readonly DigestEvent[]
  /** Segment budget per turn (mirrors the config knob). */
  readonly chunkTokens: number
  readonly maxSegments: number
  /** Reasoning budget per unit (0 = drop reasoning entirely). */
  readonly reasoningTokens?: number
  readonly warn?: (reason: string, error: unknown) => void
}

/** One `session/event` observation as this seam reads it. */
export interface DenoiseEvent {
  readonly type: string
  readonly seq?: number
  readonly data?: unknown
}

/** The handler shape the host's `session/event` seam accepts. */
export type DenoiseEventHandler = (session: never, event: DenoiseEvent) => void

/** Install the hook; returns a disposer. */
export function installDenoiseHook(
  on: (name: 'session/event', handler: DenoiseEventHandler) => unknown,
  deps: DenoiseHookDeps,
): void {
  on('session/event', (session, event) => {
    if (event.type !== 'tool/result') return
    try {
      offerForResult(session, event, deps)
    } catch (error: unknown) {
      deps.warn?.('denoise-offer-failed', error)
    }
  })
}

/**
 * Dispatch the atomic unit a `tool/result` belongs to.
 * @param session - the owning session.
 * @param event - the `tool/result` event that just landed.
 * @param deps - hook deps.
 * @returns the segments offered (tests assert the count).
 */
export function offerForResult(
  session: DenoiseSession,
  event: DenoiseEvent,
  deps: DenoiseHookDeps,
): TurnSegment[] {
  const data = typeof event.data === 'object' && event.data !== null
    ? event.data as Record<string, unknown>
    : undefined
  const turn = typeof data?.turn === 'number' ? data.turn : undefined
  if (turn === undefined) return []
  const messages = collectTurnMessages(deps.eventsOf(session as never), turn)
  if (messages.length === 0) return []
  const segments = buildSegments(messages, turn, {
    maxTokens: deps.chunkTokens,
    maxSegments: deps.maxSegments,
    ...(deps.reasoningTokens === undefined ? {} : { reasoningTokens: deps.reasoningTokens }),
  })
  const denoiser = deps.denoiserFor(String(session.id))
  for (const segment of segments) denoiser.offer(segment)
  return segments
}
