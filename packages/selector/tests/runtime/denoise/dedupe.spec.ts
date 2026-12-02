/**
 * Same-turn content dedupe (plan cci-segment-denoise task_8.6/task_8.7).
 *
 * A repeated identical read is one fact, not three; the message COUNT must not
 * change (the digest key is the turn's id set) and the dropped seqs stay
 * retrievable from the session log.
 */
import { describe, expect, it } from 'vitest'
import { dedupeSameTurn } from '../../../src/runtime/digest/denoise.ts'
import type { DigestMessage } from '../../../src/runtime/digest/types.ts'

function read(id: string, seq: number, path: string, text: string): DigestMessage {
  return { id, role: 'tool', text, toolName: 'read', path, seq }
}

describe('dedupeSameTurn', () => {
  it('keeps only the newest of three identical reads, without changing the count', () => {
    const messages = [
      read('t1', 1, 'a.txt', 'body'),
      read('t2', 2, 'a.txt', 'body'),
      read('t3', 3, 'a.txt', 'body'),
    ]
    const out = dedupeSameTurn(messages)
    expect(out).toHaveLength(3)
    expect(out[0]?.text).toContain('[dedupe: read a.txt')
    expect(out[1]?.text).toContain('[dedupe: read a.txt')
    expect(out[2]?.text).toBe('body')
    // The dropped originals stay addressable by seq.
    expect(out[0]?.text).toContain('seq 1')
    expect(out[1]?.text).toContain('seq 2')
  })

  it('keeps both copies when the body changed between reads', () => {
    const out = dedupeSameTurn([read('t1', 1, 'a.txt', 'v1'), read('t2', 2, 'a.txt', 'v2')])
    expect(out.map(message => message.text)).toEqual(['v1', 'v2'])
  })

  it('never folds a non-read tool', () => {
    const messages: DigestMessage[] = [
      { id: 't1', role: 'tool', text: 'ok', toolName: 'exec', seq: 1 },
      { id: 't2', role: 'tool', text: 'ok', toolName: 'exec', seq: 2 },
    ]
    expect(dedupeSameTurn(messages)).toBe(messages)
  })

  it('is zero-copy when there is nothing to fold', () => {
    const messages = [read('t1', 1, 'a.txt', 'only')]
    expect(dedupeSameTurn(messages)).toBe(messages)
  })
})
