import { describe, expect, it } from 'vitest'
import { computeTurnDelta } from '../../../src/runtime/turn-tail/delta.ts'
import { compressSegments } from '../../../src/runtime/turn-tail/segments.ts'

const readEvent = (seq: number, path: string, text: string) => ({
  seq,
  type: 'tool/result' as const,
  text,
  toolName: 'read',
  argsJson: JSON.stringify({ file_path: path }),
})

describe('compressSegments', () => {
  it('renders a read line with its line count and seq span', () => {
    const delta = computeTurnDelta([readEvent(12, 'src/b.ts', '1: a\n2: b\n3: c\n')], 3)
    const out = compressSegments(delta)
    expect(out).not.toBeNull()
    expect(out?.[0]?.line).toBe('- 读 src/b.ts (3 行, seq 12)')
  })

  it('renders a write line', () => {
    const delta = computeTurnDelta([
      { seq: 4, type: 'tool/result', text: 'ok', toolName: 'write', argsJson: '{"file_path":"src/a.ts"}' },
    ], 1)
    expect(compressSegments(delta)?.[0]?.line).toBe('- 写 src/a.ts (seq 4)')
  })

  it('renders a command line with the result first line', () => {
    const delta = computeTurnDelta([
      { seq: 5, type: 'tool/result', text: '12 passed\n', toolName: 'exec', argsJson: '{"command":"npm test"}' },
    ], 1)
    expect(compressSegments(delta)?.[0]?.line).toBe('- 命令 npm test → 12 passed')
  })

  it('renders an assistant first sentence line', () => {
    const delta = computeTurnDelta([
      { seq: 6, type: 'assistant/message', text: '已修复 X。接着跑测试。', toolCalls: 0 },
    ], 1)
    expect(compressSegments(delta)?.[0]?.line).toBe('- 助手：已修复 X。')
  })

  it('returns null for rich blocks (whole card skipped)', () => {
    const delta = computeTurnDelta([
      { seq: 7, type: 'tool/result', text: 'img', toolName: 'read', argsJson: '{}', hasRichBlocks: true },
    ], 1)
    expect(compressSegments(delta)).toBeNull()
  })
})
