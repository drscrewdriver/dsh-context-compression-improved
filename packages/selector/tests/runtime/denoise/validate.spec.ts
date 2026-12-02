/**
 * Prompt + validation contract (plan cci-segment-denoise Phase 2).
 *
 * The v2 contract is two sections; anything else is a failed segment, and a
 * literal miss is never repaired by a retry.
 */
import { describe, expect, it } from 'vitest'
import { buildDenoisePrompt, CONCLUSIONS_HEADING, DENOISE_SYSTEM, FACTS_HEADING } from '../../../src/runtime/denoise/prompt.ts'
import { missingNegativeFact, parseSections, validateDenoiseAnswer, validateLiteral } from '../../../src/runtime/denoise/validate.ts'
import type { TurnSegment } from '../../../src/runtime/denoise/segment.ts'

function segment(overrides: Partial<TurnSegment> = {}): TurnSegment {
  return {
    key: 'k',
    turn: 1,
    unitIndex: 0,
    messageIds: ['m1'],
    startSeq: 1,
    endSeq: 1,
    literal: ['E:/a/b.ts', '[exit code: 1]'],
    body: 'narrative material only',
    tokens: 10,
    degraded: false,
    ...overrides,
  }
}

describe('DENOISE_SYSTEM', () => {
  it('is the v2 two-section contract', () => {
    expect(DENOISE_SYSTEM).toContain(FACTS_HEADING)
    expect(DENOISE_SYSTEM).toContain(CONCLUSIONS_HEADING)
    expect(DENOISE_SYSTEM).toContain('- （无）')
  })
})

describe('buildDenoisePrompt', () => {
  it('sends only this segment literal list and never leaks it into the material', () => {
    const prompt = buildDenoisePrompt(segment())
    expect(prompt.user).toContain('Must keep verbatim:')
    expect(prompt.user).toContain('E:/a/b.ts')
    expect(prompt.user).toContain('narrative material only')
  })

  it('omits the upcoming section when the progress board is empty', () => {
    expect(buildDenoisePrompt(segment()).user).not.toContain('Expected next')
    expect(buildDenoisePrompt(segment(), 'next step').user).toContain('Expected next')
  })
})

describe('parseSections', () => {
  it('accepts the two-section answer', () => {
    const parsed = parseSections(`${FACTS_HEADING}\n- a\n${CONCLUSIONS_HEADING}\n- b`)
    expect(parsed.ok).toBe(true)
    expect(parsed.facts).toContain('- a')
    expect(parsed.conclusions).toContain('- b')
  })

  it('fails when either section is missing', () => {
    expect(parseSections('just prose').ok).toBe(false)
    expect(parseSections(FACTS_HEADING).ok).toBe(false)
    expect(parseSections(FACTS_HEADING + '\n- a').ok).toBe(false)
  })
})

describe('validateLiteral', () => {
  it('reports every missing token, case sensitive', () => {
    const verdict = validateLiteral('saw E:/a/b.ts once', ['E:/a/b.ts', 'E:/a/C.ts'])
    expect(verdict.ok).toBe(false)
    expect(verdict.missing).toEqual(['E:/a/C.ts'])
  })

  it('passes when every token survives verbatim', () => {
    expect(validateLiteral('E:/a/b.ts and [exit code: 1]', ['E:/a/b.ts', '[exit code: 1]']).ok).toBe(true)
  })
})

describe('validateDenoiseAnswer', () => {
  it('accepts a complete answer that keeps the literals', () => {
    const answer = `${FACTS_HEADING}\n- E:/a/b.ts 缺文件\n- [exit code: 1]\n${CONCLUSIONS_HEADING}\n- （无）`
    const verdict = validateDenoiseAnswer(answer, ['E:/a/b.ts', '[exit code: 1]'])
    expect(verdict.ok).toBe(true)
    expect(verdict.text).toContain(FACTS_HEADING)
  })

  it('fails a dropped literal and names it', () => {
    const answer = `${FACTS_HEADING}\n- E:/a/b.ts 缺文件\n${CONCLUSIONS_HEADING}\n- （无）`
    const verdict = validateDenoiseAnswer(answer, ['E:/a/b.ts', '[exit code: 1]'])
    expect(verdict.ok).toBe(false)
    expect(verdict.reason).toBe('missing-literal')
    expect(verdict.missing).toEqual(['[exit code: 1]'])
  })

  it('fails a one-section answer', () => {
    const verdict = validateDenoiseAnswer(`${FACTS_HEADING}\n- E:/a/b.ts`, ['E:/a/b.ts'])
    expect(verdict.ok).toBe(false)
    expect(verdict.reason).toBe('missing-sections')
  })
})

describe('missingNegativeFact (task_5b.3)', () => {
  it('flags a dropped negative fact', () => {
    expect(missingNegativeFact('grep returned 0 matches for foo', '【事实】\n- foo 搜过')).toBe('0 matches')
    expect(missingNegativeFact('文件未找到 E:/a/b.ts', '【事实】\n- 读文件')).toBe('未找到')
  })

  it('passes when the product states it', () => {
    expect(missingNegativeFact('grep returned 0 matches', '- grep 返回 0 matches')).toBeUndefined()
  })

  it('is inert when the material has no negative fact', () => {
    expect(missingNegativeFact('wrote the file fine', 'anything')).toBeUndefined()
  })
})
