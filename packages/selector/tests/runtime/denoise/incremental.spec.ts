/**
 * Incremental dispatcher contract (plan cci-segment-denoise Phase 3 / Phase 8).
 *
 * Concurrency is bounded, a key is sent once, `awaitTurn` honours its budget,
 * and release aborts everything.
 */
import { describe, expect, it } from 'vitest'
import { SegmentDenoiser } from '../../../src/runtime/denoise/incremental.ts'
import type { TurnSegment } from '../../../src/runtime/denoise/segment.ts'
import { CONCLUSIONS_HEADING, FACTS_HEADING } from '../../../src/runtime/denoise/prompt.ts'

function segment(index: number, literal: readonly string[] = []): TurnSegment {
  return {
    key: `k${String(index)}`,
    turn: 1,
    unitIndex: index,
    messageIds: [`m${String(index)}`],
    startSeq: index,
    endSeq: index,
    literal,
    body: `body ${String(index)}`,
    tokens: 5,
    degraded: false,
  }
}

function answerFor(literal: readonly string[]): string {
  const facts = literal.length === 0 ? '- 事实一条' : literal.map(token => `- ${token}`).join('\n')
  return `${FACTS_HEADING}\n${facts}\n${CONCLUSIONS_HEADING}\n- （无）`
}

describe('SegmentDenoiser', () => {
  it('never exceeds the concurrency ceiling', async () => {
    let inFlight = 0
    let peak = 0
    const denoiser = new SegmentDenoiser({
      model: 'test',
      concurrency: 2,
      ask: async (_prompt, _signal) => {
        inFlight += 1
        peak = Math.max(peak, inFlight)
        await new Promise<void>(resolve => { setTimeout(resolve, 20) })
        inFlight -= 1
        return answerFor([])
      },
    })
    for (let index = 0; index < 6; index += 1) denoiser.offer(segment(index))
    await denoiser.awaitTurn(1, 500, Array.from({ length: 6 }, (_, index) => segment(index)))
    expect(peak).toBeLessThanOrEqual(2)
  })

  it('sends the same key only once', async () => {
    let calls = 0
    const denoiser = new SegmentDenoiser({
      model: 'test',
      concurrency: 2,
      ask: async () => {
        calls += 1
        return answerFor([])
      },
    })
    const one = segment(0)
    denoiser.offer(one)
    denoiser.offer(one)
    await denoiser.awaitTurn(1, 200, [one])
    expect(calls).toBe(1)
  })

  it('waits for QUEUED segments, not just the in-flight ones', async () => {
    const denoiser = new SegmentDenoiser({
      model: 'test',
      concurrency: 2,
      ask: async () => {
        await new Promise<void>(resolve => { setTimeout(resolve, 20) })
        return answerFor([])
      },
    })
    const offered = Array.from({ length: 6 }, (_, index) => segment(index))
    for (const one of offered) denoiser.offer(one)
    const outcome = await denoiser.awaitTurn(1, 1_000, offered)
    expect(outcome.missing).toEqual([])
    expect(outcome.lines).toHaveLength(6)
  })

  it('returns within the budget and names the missing segments', async () => {
    const denoiser = new SegmentDenoiser({
      model: 'test',
      concurrency: 2,
      ask: async () => {
        await new Promise<void>(resolve => { setTimeout(resolve, 500) })
        return answerFor([])
      },
    })
    const offered = [segment(0), segment(1)]
    for (const one of offered) denoiser.offer(one)
    const startedAt = Date.now()
    const outcome = await denoiser.awaitTurn(1, 60, offered)
    const elapsed = Date.now() - startedAt
    expect(elapsed).toBeLessThan(300)
    expect(outcome.missing).toHaveLength(2)
    denoiser.release()
  })

  it('degrades to a mechanical line when the ask throws', async () => {
    const denoiser = new SegmentDenoiser({
      model: 'test',
      concurrency: 1,
      ask: async () => { throw new Error('boom') },
    })
    const one = segment(0, ['E:/a/b.ts'])
    denoiser.offer(one)
    const outcome = await denoiser.awaitTurn(1, 200, [one])
    expect(outcome.failed).toBe(1)
    expect(outcome.lines[0]).toContain('E:/a/b.ts')
  })

  it('degrades when the answer drops a literal', async () => {
    const denoiser = new SegmentDenoiser({
      model: 'test',
      concurrency: 1,
      ask: async () => `${FACTS_HEADING}\n- nothing\n${CONCLUSIONS_HEADING}\n- （无）`,
    })
    const one = segment(0, ['E:/a/b.ts'])
    denoiser.offer(one)
    const outcome = await denoiser.awaitTurn(1, 200, [one])
    expect(outcome.failed).toBe(1)
    expect(outcome.lines[0]).toContain('E:/a/b.ts')
  })

  it('retries once when a negative fact is dropped, then degrades', async () => {
    let calls = 0
    const denoiser = new SegmentDenoiser({
      model: 'test',
      concurrency: 1,
      ask: async () => {
        calls += 1
        return `${FACTS_HEADING}\n- 读了一个文件\n${CONCLUSIONS_HEADING}\n- （无）`
      },
    })
    const one = segment(0, [])
    const withNegative = { ...one, body: 'grep returned 0 matches for foo' }
    denoiser.offer(withNegative)
    const outcome = await denoiser.awaitTurn(1, 500, [withNegative])
    expect(calls).toBe(2)
    expect(outcome.failed).toBe(1)
  })

  it('accepts the retry when it states the negative fact', async () => {
    let calls = 0
    const denoiser = new SegmentDenoiser({
      model: 'test',
      concurrency: 1,
      ask: async () => {
        calls += 1
        return calls === 1
          ? `${FACTS_HEADING}\n- 读了一个文件\n${CONCLUSIONS_HEADING}\n- （无）`
          : `${FACTS_HEADING}\n- grep 返回 0 matches\n${CONCLUSIONS_HEADING}\n- （无）`
      },
    })
    const one = { ...segment(0, []), body: 'grep returned 0 matches for foo' }
    denoiser.offer(one)
    const outcome = await denoiser.awaitTurn(1, 500, [one])
    expect(calls).toBe(2)
    expect(outcome.failed).toBe(0)
    expect(outcome.lines[0]).toContain('0 matches')
  })

  it('aborts in-flight work on release', async () => {
    let aborted = false
    const denoiser = new SegmentDenoiser({
      model: 'test',
      concurrency: 1,
      ask: async (_prompt, signal) => {
        await new Promise<void>(resolve => { setTimeout(resolve, 30) })
        aborted = signal.aborted
        return answerFor([])
      },
    })
    denoiser.offer(segment(0))
    denoiser.release()
    await new Promise<void>(resolve => { setTimeout(resolve, 80) })
    expect(aborted).toBe(true)
    expect(denoiser.inFlightCount).toBe(0)
  })
})
