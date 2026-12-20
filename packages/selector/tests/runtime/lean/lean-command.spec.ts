/**
 * `/ctx-lean status` (plan cci-breakpoint-hot-compression, task_63 / spec F6).
 *
 * The contract other surfaces quote verbatim:
 * `profile=savings lean=on ratio=0.25 retain=20000 denied=3/3 promptfree=on ptc=untouched`.
 * The counts must be the REAL mask outcome, so a blocked name shows up as
 * `2/3` plus its own line rather than being rounded up.
 */
import { describe, expect, it } from 'vitest'
import {
  formatLeanStatus,
  LEAN_COMMAND_NAME,
  parseLeanCommandArgs,
} from '../../../src/runtime/lean-command.ts'
import { resolveLeanView } from '../../../src/runtime/lean/active.ts'

const savings = resolveLeanView({ leanSurface: 'auto', leanPromptFree: true }, 'savings')

describe('parseLeanCommandArgs', () => {
  it('defaults to status and rejects anything else', () => {
    expect(parseLeanCommandArgs('')).toEqual({ op: 'status' })
    expect(parseLeanCommandArgs('status')).toEqual({ op: 'status' })
    expect(parseLeanCommandArgs('on')).toBeUndefined()
    expect(LEAN_COMMAND_NAME).toBe('ctx-lean')
  })
})

describe('formatLeanStatus', () => {
  it('prints the spec line with the real mask counts', () => {
    const text = formatLeanStatus({
      sessionId: 'sess-1',
      view: savings,
      profile: 'savings',
      retainTokens: 20_000,
      surface: {
        requested: ['a', 'b', 'c'],
        trimmed: ['a', 'b', 'c'],
        blocked: [],
        skipped: [],
      },
    })
    expect(text).toContain('profile=savings lean=on ratio=0.25 retain=20000 denied=3/3 promptfree=on ptc=untouched')
    expect(text).toContain('why: profile-savings')
  })

  it('reports a blocked name instead of counting it as trimmed', () => {
    const text = formatLeanStatus({
      sessionId: 'sess-1',
      view: savings,
      profile: 'savings',
      retainTokens: 20_000,
      surface: {
        requested: ['a', 'b', 'c'],
        trimmed: ['a', 'b'],
        blocked: ['c'],
        skipped: [],
      },
    })
    expect(text).toContain('denied=2/3')
    expect(text).toContain('untrimmed (agent-plane/reserved): c')
  })

  it('an inactive tier says so and claims nothing about prompts', () => {
    const balanced = resolveLeanView({ leanSurface: 'auto' }, 'balanced')
    const text = formatLeanStatus({
      sessionId: 'sess-2',
      view: balanced,
      profile: 'balanced',
      retainTokens: 20_000,
    })
    expect(text).toContain('lean=off')
    expect(text).toContain('promptfree=off')
    // An inactive tier masks nothing, so the effective list is empty by design.
    expect(text).toContain('denied=0/0')
    expect(text).toContain('ptc=untouched')
  })
})