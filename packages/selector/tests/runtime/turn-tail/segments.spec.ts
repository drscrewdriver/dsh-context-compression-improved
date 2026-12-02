/**
 * Card line compression for exec segments (plan cci-segment-denoise task_5b.1).
 */
import { describe, expect, it } from 'vitest'
import { compressSegments } from '../../../src/runtime/turn-tail/segments.ts'
import type { TurnDelta } from '../../../src/runtime/turn-tail/delta.ts'

function deltaWith(facts: readonly string[]): TurnDelta {
  return {
    turn: 1,
    segments: [{ kind: 'exec', seqs: [1], toolName: 'run_code', facts, textTokens: 100 }],
    redundantSeqs: [],
    errorLines: [],
    omittedSeqs: [1],
    closingText: '',
    hasRichBlocks: false,
  }
}

describe('compressSegments exec lines', () => {
  it('never echoes a script header as the command', () => {
    const lines = compressSegments(deltaWith(["const fs = await import('node:fs');", 'done'])) ?? []
    expect(lines[0]?.line).not.toContain('await import')
    expect(lines[0]?.line).toContain('run_code')
    expect(lines[0]?.line).toContain('done')
  })

  it('uses a real label when one is present', () => {
    const lines = compressSegments(deltaWith(['Probe host HTTP routes', 'ok'])) ?? []
    expect(lines[0]?.line).toContain('Probe host HTTP routes')
  })

  it('omits the result arrow when there is no result', () => {
    const lines = compressSegments(deltaWith(['npm test'])) ?? []
    expect(lines[0]?.line).toBe('- 命令 npm test')
  })
})
