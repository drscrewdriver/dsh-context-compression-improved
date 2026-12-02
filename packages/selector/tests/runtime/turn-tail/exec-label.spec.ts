/**
 * Exec-line field selection (plan cci-segment-denoise task_P4/P5/P6).
 *
 * The measured defect: `run_code`/`code_run` carry only `code` + `description`,
 * so the old classifier printed the same import preamble on every card. The
 * label must come from `description` first, and a `code` fallback must never
 * echo boilerplate.
 */
import { describe, expect, it } from 'vitest'
import {
  computeTurnDelta,
  execCommandLabel,
  isOmnibusToolName,
  meaningfulCodeLine,
} from '../../../src/runtime/turn-tail/delta.ts'
import type { SurfaceEvent } from '../../../src/runtime/sediment-span.ts'

function runCode(seq: number, args: Record<string, unknown>, text = 'ok'): SurfaceEvent {
  return { seq, type: 'tool/result', text, toolName: 'run_code', argsJson: JSON.stringify(args) }
}

describe('execCommandLabel', () => {
  it('prefers description over code', () => {
    expect(execCommandLabel('run_code', JSON.stringify({
      code: "const fs = await import('node:fs');",
      description: 'Probe host HTTP routes',
    }))).toBe('Probe host HTTP routes')
  })

  it('falls back to command, then script', () => {
    expect(execCommandLabel('exec', JSON.stringify({ command: 'npm test' }))).toBe('npm test')
    expect(execCommandLabel('exec', JSON.stringify({ script: 'run.ps1' }))).toBe('run.ps1')
  })

  it('never echoes a code preamble', () => {
    expect(execCommandLabel('run_code', JSON.stringify({
      code: "const fs = await import('node:fs');\nconst x = 1",
    }))).toBe('')
    expect(meaningfulCodeLine("const a = 1\nasync function f() {}\nconsole.log(a)")).toBe('console.log(a)')
  })

  it('is empty when there is nothing meaningful', () => {
    expect(execCommandLabel('run_code', JSON.stringify({ code: "import x from 'y'" }))).toBe('')
    expect(execCommandLabel('exec', undefined)).toBe('')
  })
})

describe('omnibus alignment', () => {
  it('recognises both host lines', () => {
    expect(isOmnibusToolName('run_code')).toBe(true)
    expect(isOmnibusToolName('code_run')).toBe(true)
    expect(isOmnibusToolName('read')).toBe(false)
  })

  it('classifies code_run as an exec segment like run_code', () => {
    for (const name of ['run_code', 'code_run']) {
      const delta = computeTurnDelta([{
        seq: 1,
        type: 'tool/result',
        text: 'done',
        toolName: name,
        argsJson: JSON.stringify({ code: 'x', description: 'Do the thing' }),
      }], 1)
      expect(delta.segments[0]?.kind).toBe('exec')
      expect(delta.segments[0]?.facts[0]).toBe('Do the thing')
    }
  })
})

describe('computeTurnDelta exec lines', () => {
  it('never puts a boilerplate header in the card facts', () => {
    const delta = computeTurnDelta([runCode(1, {
      code: "const fs = await import('node:fs');\nconst path = 1",
      description: 'Grep host source for client manifest handling',
    })], 1)
    const facts = delta.segments[0]?.facts.join(' ') ?? ''
    expect(facts).toContain('Grep host source for client manifest handling')
    expect(facts).not.toContain('await import')
  })

  it('omits the label line entirely when only a preamble exists', () => {
    const delta = computeTurnDelta([runCode(1, { code: "const fs = await import('node:fs');" }, 'ok')], 1)
    expect(delta.segments[0]?.facts[0]).toBe('ok')
  })
})
