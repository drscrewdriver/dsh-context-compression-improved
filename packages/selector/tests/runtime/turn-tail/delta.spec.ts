import { describe, expect, it } from 'vitest'
import {
  computeTurnDelta,
  firstSentence,
  hasRichContentBlocks,
  pathFromArgs,
  readRangeFromArgs,
  visibleTextOf,
} from '../../../src/runtime/turn-tail/delta.ts'
import type { SurfaceEvent } from '../../../src/runtime/sediment-span.ts'

function read(seq: number, path: string, extra: Record<string, unknown> = {}, text = 'line\nline\n'): SurfaceEvent & { hasRichBlocks?: boolean } {
  return {
    seq,
    type: 'tool/result',
    text,
    toolName: 'read',
    argsJson: JSON.stringify({ file_path: path, ...extra }),
  }
}

function write(seq: number, path: string): SurfaceEvent & { hasRichBlocks?: boolean } {
  return { seq, type: 'tool/result', text: 'written', toolName: 'write', argsJson: JSON.stringify({ file_path: path }) }
}

function exec(seq: number, command: string, text = 'ok'): SurfaceEvent & { hasRichBlocks?: boolean } {
  return { seq, type: 'tool/result', text, toolName: 'exec', argsJson: JSON.stringify({ command }) }
}

describe('computeTurnDelta', () => {
  it('folds repeated reads of one path, keeping the last (rule 1)', () => {
    const delta = computeTurnDelta([read(1, 'a.ts'), read(2, 'a.ts', {}, 'x\n')], 1)
    const reads = delta.segments.filter(segment => segment.kind === 'read')
    expect(reads).toHaveLength(1)
    expect(reads[0]?.seqs).toEqual([2])
    expect(delta.redundantSeqs).toEqual([1])
    expect(reads[0]?.merged).toBe(2)
  })

  it('keeps the read before AND after an intervening write (rule 1)', () => {
    const delta = computeTurnDelta([read(1, 'a.ts'), write(2, 'a.ts'), read(3, 'a.ts')], 1)
    const kinds = delta.segments.map(segment => segment.kind)
    expect(kinds).toEqual(['read', 'write', 'read'])
    expect(delta.redundantSeqs).toEqual([])
  })

  it('drops a subset read superseded by a later full read (rule 2)', () => {
    const delta = computeTurnDelta([
      read(1, 'a.ts', { offset: 0, limit: 20 }),
      read(2, 'a.ts'),
    ], 1)
    expect(delta.redundantSeqs).toEqual([1])
    expect(delta.segments.filter(segment => segment.kind === 'read')).toHaveLength(1)
  })

  it('keeps only the last of byte-identical calls (rule 3)', () => {
    const delta = computeTurnDelta([exec(1, 'npm test'), exec(2, 'npm test')], 1)
    expect(delta.segments).toHaveLength(1)
    expect(delta.segments[0]?.seqs).toEqual([2])
    expect(delta.redundantSeqs).toEqual([1])
  })

  it('captures failure lines verbatim and dedupes exact text', () => {
    const delta = computeTurnDelta([
      { seq: 1, type: 'tool/result', text: '[stderr] boom\nall good', toolName: 'exec', argsJson: '{"command":"x"}' },
      { seq: 2, type: 'assistant/message', text: 'Error: boom\nlet me retry', toolCalls: 0 },
    ], 1)
    expect(delta.errorLines.map(entry => entry.line)).toEqual(['[stderr] boom', 'Error: boom'])
    expect(delta.errorLines[1]?.seq).toBe(2)
  })

  it('records the closing assistant body and every omitted seq', () => {
    const delta = computeTurnDelta([
      { seq: 1, type: 'user/message', text: 'do it' },
      read(2, 'a.ts'),
      { seq: 3, type: 'assistant/message', text: 'Done. Next step is optional.', toolCalls: 0 },
      { seq: 4, type: 'turn/end', text: '', reasonKind: 'completed' },
    ], 7)
    expect(delta.turn).toBe(7)
    expect(delta.closingText).toBe('Done. Next step is optional.')
    expect(delta.omittedSeqs).toEqual([2, 3])
  })

  it('flags rich blocks instead of dropping them', () => {
    const delta = computeTurnDelta([
      { seq: 1, type: 'tool/result', text: 'img', toolName: 'read', argsJson: '{}', hasRichBlocks: true },
    ], 1)
    expect(delta.hasRichBlocks).toBe(true)
  })
})

describe('content projection', () => {
  it('treats reasoning blocks as neutral, not as rich content', () => {
    // Real corpus: 521 reasoning blocks across 577 assistant messages. Flagging
    // them as rich skipped every card with reason 'rich-blocks'.
    const assistant = [
      { type: 'reasoning', text: 'let me think about the file' },
      { type: 'text', text: '已修复 X。' },
      { type: 'tool-call', id: 'c1', name: 'read', arguments: '{}' },
    ]
    expect(hasRichContentBlocks(assistant)).toBe(false)
    expect(hasRichContentBlocks([{ type: 'image', source: {} }])).toBe(true)
    expect(hasRichContentBlocks([{ type: 'text', text: 'x' }])).toBe(false)
    expect(hasRichContentBlocks(undefined)).toBe(false)
  })

  it('quotes the answer, not the reasoning scratchpad', () => {
    const content = [
      { type: 'reasoning', text: 'internal monologue' },
      { type: 'text', text: 'visible answer' },
      { type: 'tool-call', id: 'c1', name: 'read', arguments: '{}' },
    ]
    expect(visibleTextOf(content)).toBe('visible answer')
    expect(visibleTextOf('plain')).toBe('plain')
    expect(visibleTextOf(undefined)).toBe('')
  })
})

describe('delta helpers', () => {
  it('reads paths and coverage windows from call arguments', () => {
    expect(pathFromArgs('{"file_path":"src/a.ts"}')).toBe('src/a.ts')
    expect(pathFromArgs('not json')).toBeUndefined()
    expect(readRangeFromArgs('{"offset":10,"limit":40}')).toEqual({ offset: 10, limit: 40 })
    expect(readRangeFromArgs('{"file_path":"a"}')).toBeUndefined()
  })

  it('caps the assistant first sentence', () => {
    expect(firstSentence('已修复 X。还有更多。')).toContain('已修复 X。')
    expect(firstSentence('   ')).toBe('')
  })
})
