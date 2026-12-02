/**
 * Reasoning budget (plan cci-segment-denoise task_8.10/task_8.11).
 *
 * Reasoning is the scratchpad: real decisions live there, but it is the first
 * thing worth cutting. Over budget the first line and the conclusion survive and
 * the rest is marked, so a trimmed segment is never silently empty.
 */
import { describe, expect, it } from 'vitest'
import {
  buildSegments,
  REASONING_TRIMMED,
  trimReasoning,
} from '../../../src/runtime/denoise/segment.ts'
import type { DigestMessage } from '../../../src/runtime/digest/types.ts'

function assistant(id: string, seq: number, text: string, reasoning?: string): DigestMessage {
  return { id, role: 'assistant', text, seq, ...(reasoning === undefined ? {} : { reasoning }) }
}

describe('trimReasoning', () => {
  it('passes a within-budget body through untouched', () => {
    expect(trimReasoning('short thought', 2_000)).toBe('short thought')
  })

  it('keeps the first and last line and marks the cut', () => {
    const body = ['first decision', ...Array.from({ length: 200 }, (_, index) => 'filler line ' + String(index)), 'conclusion: ship it'].join('\n')
    const trimmed = trimReasoning(body, 50)
    expect(trimmed).toContain('first decision')
    expect(trimmed).toContain('conclusion: ship it')
    expect(trimmed).toContain('[reasoning-trimmed]')
    expect(trimmed).not.toContain('filler line 150')
  })

  it('drops the channel entirely at budget 0', () => {
    expect(trimReasoning('anything at all', 0)).toBe(REASONING_TRIMMED)
  })
})

describe('buildSegments reasoning budget', () => {
  it('sends at most the budget and marks the product', () => {
    const long = Array.from({ length: 400 }, (_, index) => 'thinking step ' + String(index)).join('\n')
    const messages = [assistant('a1', 1, 'the answer', long)]
    const [segment] = buildSegments(messages, 1, { reasoningTokens: 40 })
    expect(segment?.body).toContain('[reasoning]')
    expect(segment?.body).toContain(REASONING_TRIMMED)
    expect(segment?.body).toContain('the answer')
  })

  it('omits reasoning at budget 0 but keeps the message text', () => {
    const messages = [assistant('a1', 1, 'visible answer', 'hidden scratchpad')]
    const [segment] = buildSegments(messages, 1, { reasoningTokens: 0 })
    expect(segment?.body).toContain('visible answer')
    expect(segment?.body).not.toContain('hidden scratchpad')
    expect(segment?.body).toContain(REASONING_TRIMMED)
  })

  it('leaves the visible message untouched when there is no reasoning', () => {
    const [segment] = buildSegments([assistant('a1', 1, 'plain')], 1)
    expect(segment?.body).toContain('plain')
    expect(segment?.body).not.toContain(REASONING_TRIMMED)
  })
})
