/**
 * The `upcoming` slot and its echo gate (plan cci-forward-task-reference Phase 3+4).
 *
 * Two halves of one change are pinned here: the prompt now receives the board's
 * expectations, and the produced answer is rejected when it recycles them as
 * history. The second half is the reason the first half is allowed to exist.
 */
import { describe, expect, it } from 'vitest'
import { buildDenoisePrompt, CONCLUSIONS_HEADING, FACTS_HEADING } from '../../../src/runtime/denoise/prompt.ts'
import { SegmentDenoiser } from '../../../src/runtime/denoise/incremental.ts'
import { echoesForeign, parseSections } from '../../../src/runtime/denoise/validate.ts'
import { DENOISE_PROMPT_VERSION, type TurnSegment } from '../../../src/runtime/denoise/segment.ts'
import type { DigestAsk } from '../../../src/runtime/digest/summarize.ts'

function segmentOf(body: string, literal: readonly string[], turn = 3): TurnSegment {
  return {
    key: `k-${turn}-${body.slice(0, 8)}-${literal.join('|')}`,
    turn,
    unitIndex: 0,
    messageIds: [`m-${String(turn)}`],
    startSeq: 10,
    endSeq: 12,
    literal,
    body,
    tokens: 120,
    degraded: false,
  }
}

const PENDING_BLOCK = 'Pending: 补 CHANGELOG 双文件镜像 | Next steps: git tag v0.21.0-rc.1 后推 main'

describe('buildDenoisePrompt with upcoming', () => {
  it('adds the expectation section when the board has content', () => {
    const prompt = buildDenoisePrompt(segmentOf('本轮改完 pruner 接线。', ['src/a.ts']), PENDING_BLOCK)
    expect(prompt.user).toContain('Expected next (progress board, do not summarize):')
    expect(prompt.user).toContain(PENDING_BLOCK)
    expect(prompt.user.indexOf('Expected next')).toBeLessThan(prompt.user.indexOf('Material:'))
  })

  it('omits the section for an empty or blank block', () => {
    expect(buildDenoisePrompt(segmentOf('本轮改完 pruner 接线。', ['src/a.ts']), '').user)
      .not.toContain('Expected next')
    expect(buildDenoisePrompt(segmentOf('本轮改完 pruner 接线。', ['src/a.ts']), '   ').user)
      .not.toContain('Expected next')
  })

  it('leaves the system prompt and its version untouched', () => {
    const before = buildDenoisePrompt(segmentOf('x', []))
    const after = buildDenoisePrompt(segmentOf('x', []), PENDING_BLOCK)
    expect(after.system).toBe(before.system)
    expect(DENOISE_PROMPT_VERSION).toBe(2)
  })
})

describe('echoesForeign', () => {
  it('matches a verbatim 24-character run from the expectation', () => {
    const answer = `${FACTS_HEADING}\n- 见 src/a.ts\n${CONCLUSIONS_HEADING}\n- 下一步 git tag v0.21.0-rc.1 后推 main`
    expect(echoesForeign(answer, PENDING_BLOCK)).toBe(true)
  })

  it('survives re-wrapping (whitespace is not a defence)', () => {
    const spaced = 'git  tag   v0.21.0-rc.1\n 后推 main'
    expect(echoesForeign(spaced, 'git tag v0.21.0-rc.1 后推 main 并跑门禁')).toBe(true)
  })

  it('does not fire on unrelated prose or a short block', () => {
    expect(echoesForeign(`${FACTS_HEADING}\n- 修复了 pruner 的空段判定`, PENDING_BLOCK)).toBe(false)
    expect(echoesForeign('anything', '')).toBe(false)
    expect(echoesForeign('', PENDING_BLOCK)).toBe(false)
  })
})

function acceptedAnswer(text: string): string {
  return `${FACTS_HEADING}\n${text}\n${CONCLUSIONS_HEADING}\n- 决定保留该形状`
}

describe('SegmentDenoiser upcoming wiring and echo gate', () => {
  it('passes the block into every prompt of the turn', async () => {
    const seen: string[] = []
    const ask: DigestAsk = async prompt => {
      seen.push(prompt.user)
      return acceptedAnswer('- 改完 pruner.ts')
    }
    const denoiser = new SegmentDenoiser({
      ask,
      model: 'm',
      concurrency: 2,
      upcoming: () => PENDING_BLOCK,
    })
    const segment = segmentOf('本轮改完 pruner 接线。', ['pruner.ts'])
    denoiser.offer(segment)
    const outcome = await denoiser.awaitTurn(3, 500, [segment])
    expect(outcome.lines.length).toBe(1)
    expect(seen[0]).toContain('Expected next')
    denoiser.release()
  })

  it('degrades a segment whose answer echoes the board, without retrying', async () => {
    let calls = 0
    const ask: DigestAsk = async () => {
      calls += 1
      return acceptedAnswer(`- 改完 pruner.ts\n- 按预期推进：${PENDING_BLOCK}`)
    }
    const traced: string[] = []
    const denoiser = new SegmentDenoiser({
      ask,
      model: 'm',
      concurrency: 1,
      upcoming: () => PENDING_BLOCK,
      trace: entry => { traced.push(entry.reason) },
    })
    const segment = segmentOf('本轮改完 pruner 接线。', ['pruner.ts'])
    denoiser.offer(segment)
    const outcome = await denoiser.awaitTurn(3, 500, [segment])
    expect(outcome.failed).toBe(1)
    expect(calls).toBe(1)
    expect(traced).toEqual(['foreign-echo'])
    denoiser.release()
  })

  it('accepts an honest answer that merely shares a filename', async () => {
    const ask: DigestAsk = async () => acceptedAnswer('- 编辑 pruner.ts 与 E:\\work\\b.ts，42/42 通过')
    const traced: string[] = []
    const denoiser = new SegmentDenoiser({
      ask,
      model: 'm',
      concurrency: 1,
      upcoming: () => PENDING_BLOCK,
      trace: entry => { traced.push(entry.reason) },
    })
    const segment = segmentOf('本轮改完 pruner 接线。', ['pruner.ts'])
    denoiser.offer(segment)
    const outcome = await denoiser.awaitTurn(3, 500, [segment])
    expect(outcome.failed).toBe(0)
    expect(traced).toEqual(['accepted'])
    denoiser.release()
  })

  it('records ask-absent when no auxiliary route exists', async () => {
    const traced: string[] = []
    const denoiser = new SegmentDenoiser({
      model: 'm',
      concurrency: 1,
      upcoming: () => PENDING_BLOCK,
      trace: entry => { traced.push(entry.reason) },
    })
    const segment = segmentOf('本轮改完。', [])
    denoiser.offer(segment)
    const outcome = await denoiser.awaitTurn(3, 200, [segment])
    expect(outcome.failed).toBe(1)
    expect(traced).toEqual(['ask-absent'])
    denoiser.release()
  })

  it('traces invalid-section when the answer drops a heading', async () => {
    const traced: string[] = []
    const denoiser = new SegmentDenoiser({
      ask: async () => '只有一段散文，没有分节。',
      model: 'm',
      concurrency: 1,
      trace: entry => { traced.push(entry.reason) },
    })
    const segment = segmentOf('本轮改完。', [])
    denoiser.offer(segment)
    await denoiser.awaitTurn(3, 200, [segment])
    expect(traced).toEqual(['invalid-section'])
    expect(parseSections('只有一段散文，没有分节。').ok).toBe(false)
    denoiser.release()
  })
})
