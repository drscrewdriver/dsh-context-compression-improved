/**
 * Incremental segment denoiser (plan cci-segment-denoise Phase 3/8).
 *
 * `turn/end` must never wait on a model, so denoising is dispatched the moment
 * a segment lands: `offer()` is fire-and-forget, bounded by `concurrency`, and
 * `awaitTurn()` only ever waits for the RESIDUAL segments under a budget.
 *
 * Three invariants make the seam safe:
 *  1. **dedupe by segment key** — the same unit is never sent twice, and a
 *     restart that finds the key in the store skips it entirely;
 *  2. **append-only** — a produced summary is never rewritten or re-pressed;
 *  3. **fail-open** — a missing ask, a timeout, an abort or a failed validation
 *     degrades that ONE segment to its mechanical rule line. The card is never
 *     dropped for it.
 *
 * @module runtime/denoise/incremental
 */
import type { DigestAsk } from '../digest/summarize.ts'
import type { DigestStore } from '../digest/store.ts'
import { estimateTextTokens } from '../digest/types.ts'
import { buildDenoisePrompt, CONCLUSIONS_HEADING, FACTS_HEADING } from './prompt.ts'
import { ruleLineForSegment, type TurnSegment } from './segment.ts'
import type { SegmentTraceDraft, SegmentTraceReason, SegmentVerdict } from './segment-trace.ts'
import { echoesForeign, missingNegativeFact, validateDenoiseAnswer } from './validate.ts'

/** One finished segment. */
export interface SegmentResult {
  readonly key: string
  readonly turn: number
  readonly unitIndex: number
  readonly text: string
  /** True when the mechanical rule line replaced a model answer. */
  readonly failed: boolean
  readonly startSeq: number
  readonly endSeq: number
  readonly ms: number
}

/** Outcome of one `awaitTurn`. */
export interface AwaitOutcome {
  /** Accepted summaries in (unitIndex) order; mechanical lines included. */
  readonly lines: readonly string[]
  readonly waitedMs: number
  readonly failed: number
  /** Segments that had not finished when the budget expired. */
  readonly missing: readonly string[]
  readonly semanticMs: number
}

/** Options for one denoiser. */
export interface DenoiserOptions {
  /** Auxiliary call; absent = every segment degrades mechanically. */
  readonly ask?: DigestAsk
  readonly model: string
  readonly concurrency: number
  readonly timeoutMs?: number
  /** Optional progress-board expectations per turn ('' keeps the section out). */
  readonly upcoming?: (turn: number) => string | undefined
  /** Immutable per-segment cache (restart reuse). */
  readonly store?: DigestStore
  /**
   * One line per segment terminal state (plan cci-forward-task-reference task_5.4). The
   * draft omits id/timestamp so the wiring site owns them; a throwing sink is
   * swallowed here — tracing must never cost a segment its summary.
   */
  readonly trace?: (entry: SegmentTraceDraft) => void
  readonly now?: () => number
}

/** Bullet lines of one section of an accepted answer. */
function sectionLines(text: string, heading: string): number {
  const from = text.indexOf(heading)
  if (from < 0) return 0
  const rest = text.slice(from + heading.length)
  const next = heading === FACTS_HEADING ? rest.indexOf(CONCLUSIONS_HEADING) : -1
  const body = next >= 0 ? rest.slice(0, next) : rest
  return body.split('\n').filter(line => line.trim().startsWith('-')).length
}

/** Per-chunk call timeout (plan §三.4). */
export const DENOISE_CHUNK_TIMEOUT_MS = 12_000

interface InFlight {
  readonly segment: TurnSegment
  readonly promise: Promise<SegmentResult>
}

function withTimeout(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs)
  if (signal === undefined) return timeout
  return typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, timeout]) : timeout
}

/** Bounded, deduplicating, abortable segment denoiser for one session. */
export class SegmentDenoiser {
  private readonly inFlight = new Map<string, InFlight>()
  private readonly queue: TurnSegment[] = []
  private readonly done = new Map<string, SegmentResult>()
  private readonly controller = new AbortController()
  private readonly now: () => number
  private closed = false
  private readonly options: DenoiserOptions

  // No parameter properties: the replay script imports this module through
  // Node's type-stripping loader, which refuses them.
  constructor(options: DenoiserOptions) {
    this.options = options
    this.now = options.now ?? Date.now
  }

  /** Abort signal shared by every call of this denoiser. */
  get signal(): AbortSignal { return this.controller.signal }

  /** How many calls are in flight right now (tests + status surfaces). */
  get inFlightCount(): number { return this.inFlight.size }

  /** How many segments are queued behind the concurrency ceiling. */
  get queuedCount(): number { return this.queue.length }

  /**
   * Offer one segment. Returns immediately; never throws.
   * @param segment - the segment to denoise.
   * @returns whether a call was started (false = duplicate, cached, or queued).
   */
  offer(segment: TurnSegment): boolean {
    if (this.closed) return false
    if (this.inFlight.has(segment.key) || this.done.has(segment.key)) return false
    const cached = this.options.store?.entryForMessageId(segment.messageIds[0] ?? '')
    if (cached !== undefined && cached.key === segment.key) {
      this.done.set(segment.key, {
        key: segment.key,
        turn: segment.turn,
        unitIndex: segment.unitIndex,
        text: cached.text,
        failed: false,
        startSeq: segment.startSeq,
        endSeq: segment.endSeq,
        ms: 0,
      })
      return false
    }
    if (segment.degraded) {
      this.done.set(segment.key, this.mechanical(segment, 0))
      return false
    }
    if (this.inFlight.size >= Math.max(1, this.options.concurrency)) {
      this.queue.push(segment)
      return false
    }
    this.start(segment)
    return true
  }

  private start(segment: TurnSegment): void {
    const startedAt = this.now()
    const promise = this.run(segment, startedAt)
      .catch(() => this.mechanical(segment, this.now() - startedAt))
      .then((result) => {
        this.inFlight.delete(segment.key)
        this.done.set(segment.key, result)
        this.drain()
        return result
      })
    this.inFlight.set(segment.key, { segment, promise })
  }

  private drain(): void {
    if (this.closed) return
    const ceiling = Math.max(1, this.options.concurrency)
    while (this.inFlight.size < ceiling && this.queue.length > 0) {
      const next = this.queue.shift()
      if (next === undefined) return
      if (this.done.has(next.key) || this.inFlight.has(next.key)) continue
      this.start(next)
    }
  }

  private mechanical(segment: TurnSegment, ms: number): SegmentResult {
    return {
      key: segment.key,
      turn: segment.turn,
      unitIndex: segment.unitIndex,
      text: ruleLineForSegment(segment),
      failed: true,
      startSeq: segment.startSeq,
      endSeq: segment.endSeq,
      ms,
    }
  }

  /**
   * Emit one trace line. Never throws: a broken sink must not cost a segment
   * its summary, and it must not surface at the seam either.
   */
  private traceOf(
    segment: TurnSegment,
    startedAt: number,
    verdict: SegmentVerdict,
    reason: SegmentTraceReason,
    extra: {
      readonly promptChars?: number
      readonly upcomingChars?: number
      readonly upcomingUsed?: boolean
      readonly factsLines?: number
      readonly conclusionsLines?: number
      readonly retried?: boolean
    } = {},
  ): void {
    const sink = this.options.trace
    if (sink === undefined) return
    try {
      sink({
        turn: segment.turn,
        key: segment.key,
        unitIndex: segment.unitIndex,
        verdict,
        reason,
        ms: this.now() - startedAt,
        upcomingUsed: extra.upcomingUsed === true,
        promptChars: extra.promptChars ?? 0,
        upcomingChars: extra.upcomingChars ?? 0,
        factsLines: extra.factsLines ?? 0,
        conclusionsLines: extra.conclusionsLines ?? 0,
        literalCount: segment.literal.length,
        retried: extra.retried === true,
        startSeq: segment.startSeq,
        endSeq: segment.endSeq,
      })
    } catch {
      // tracing is fire-and-forget by contract
    }
  }

  private async run(segment: TurnSegment, startedAt: number): Promise<SegmentResult> {
    const ask = this.options.ask
    if (ask === undefined) {
      this.traceOf(segment, startedAt, 'mechanical', 'ask-absent')
      return this.mechanical(segment, this.now() - startedAt)
    }
    const upcoming = this.options.upcoming?.(segment.turn) ?? ''
    const prompt = buildDenoisePrompt(segment, upcoming === '' ? undefined : upcoming)
    const size = {
      promptChars: prompt.user.length,
      upcomingChars: upcoming.length,
      upcomingUsed: upcoming !== '',
    }
    const signal = withTimeout(this.controller.signal, this.options.timeoutMs ?? DENOISE_CHUNK_TIMEOUT_MS)
    let answer: string | undefined
    let threw = false
    try {
      answer = await ask(prompt, signal)
    } catch {
      answer = undefined
      threw = true
    }
    const ms = this.now() - startedAt
    if (typeof answer !== 'string' || answer.trim() === '') {
      this.traceOf(segment, startedAt, 'mechanical', threw ? 'timeout' : 'empty', size)
      return this.mechanical(segment, ms)
    }
    let verdict = validateDenoiseAnswer(answer, segment.literal)
    if (!verdict.ok && verdict.reason === 'missing-sections') {
      this.traceOf(segment, startedAt, 'mechanical', 'invalid-section', size)
    } else if (!verdict.ok) {
      this.traceOf(segment, startedAt, 'mechanical', 'literal-missing', size)
    }
    // task_5b.3: one retry when a negative fact was dropped, then mechanical.
    if (verdict.ok && missingNegativeFact(segment.body, verdict.text) !== undefined) {
      let retried: string | undefined
      try {
        retried = await ask(prompt, withTimeout(this.controller.signal, this.options.timeoutMs ?? DENOISE_CHUNK_TIMEOUT_MS))
      } catch {
        retried = undefined
      }
      const retryVerdict = typeof retried === 'string' && retried.trim() !== ''
        ? validateDenoiseAnswer(retried, segment.literal)
        : verdict
      const stillMissing = retryVerdict.ok
        ? missingNegativeFact(segment.body, retryVerdict.text)
        : undefined
      if (!retryVerdict.ok || stillMissing !== undefined) {
        this.traceOf(segment, startedAt, 'mechanical', 'negative-missing', { ...size, retried: true })
        return this.mechanical(segment, ms)
      }
      verdict = retryVerdict
    }
    if (!verdict.ok) return this.mechanical(segment, ms)
    // Phase 4 gate: an answer that recycles the forward board as history is
    // worse than the mechanical line, because the next turn will read the
    // plan as a log. Degrade immediately — a retry would only re-roll the
    // same hallucination and cost the seam another round trip.
    if (upcoming !== '' && echoesForeign(verdict.text, upcoming)) {
      this.traceOf(segment, startedAt, 'mechanical', 'foreign-echo', size)
      return this.mechanical(segment, ms)
    }
    this.options.store?.putImmutable({
      key: segment.key,
      turn: segment.turn,
      messageIds: [...segment.messageIds],
      text: verdict.text,
      tokens: estimateTextTokens(verdict.text),
      model: this.options.model,
      version: 1,
      createdAt: this.now(),
      startSeq: segment.startSeq,
      endSeq: segment.endSeq,
    })
    this.traceOf(segment, startedAt, 'accepted', 'accepted', {
      ...size,
      factsLines: sectionLines(verdict.text, FACTS_HEADING),
      conclusionsLines: sectionLines(verdict.text, CONCLUSIONS_HEADING),
    })
    return {
      key: segment.key,
      turn: segment.turn,
      unitIndex: segment.unitIndex,
      text: verdict.text,
      failed: false,
      startSeq: segment.startSeq,
      endSeq: segment.endSeq,
      ms,
    }
  }

  /** Finished results of one turn, ordered by unit index. */
  results(turn: number): SegmentResult[] {
    return [...this.done.values()]
      .filter(result => result.turn === turn)
      .sort((left, right) => left.unitIndex - right.unitIndex)
  }

  /**
   * Wait for one turn's residual segments under a budget.
   * @param turn - the turn whose results are wanted.
   * @param budgetMs - maximum wait (0 = take whatever is already done).
   * @param expected - every segment the turn dispatched (so `missing` is exact).
   * @returns the accepted lines plus the wait/failure counters.
   */
  async awaitTurn(turn: number, budgetMs: number, expected: readonly TurnSegment[] = []): Promise<AwaitOutcome> {
    const startedAt = this.now()
    const deadline = startedAt + Math.max(0, budgetMs)
    // A QUEUED segment has no promise yet, so waiting on the in-flight set
    // alone would report it missing while it is merely behind the concurrency
    // ceiling. Re-collect on every turn of the loop instead: each settled
    // promise drains the queue and starts the next segment.
    for (;;) {
      const pending = expected
        .map(segment => this.inFlight.get(segment.key)?.promise)
        .filter((promise): promise is Promise<SegmentResult> => promise !== undefined)
      const done = expected.every(segment => this.done.has(segment.key))
      if (done || pending.length === 0) break
      const remaining = deadline - this.now()
      if (remaining <= 0) break
      await Promise.race([
        Promise.allSettled(pending),
        new Promise<void>((resolve) => { setTimeout(resolve, remaining) }),
      ])
      if (this.now() >= deadline) break
    }
    const waitedMs = this.now() - startedAt
    const finished = this.results(turn)
    const missing = expected
      .filter(segment => !this.done.has(segment.key))
      .map(segment => segment.key)
    return {
      lines: finished.map(result => result.text),
      waitedMs,
      failed: finished.filter(result => result.failed).length + missing.length,
      missing,
      semanticMs: finished.reduce((sum, result) => sum + result.ms, 0),
    }
  }

  /** Abort every in-flight call and forget all state (session dispose). */
  release(): void {
    this.closed = true
    this.queue.length = 0
    this.controller.abort()
    this.inFlight.clear()
    this.done.clear()
  }
}
