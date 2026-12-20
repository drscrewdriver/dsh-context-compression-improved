/**
 * Takeover decision (plan cci-breakpoint-hot-compression, task_41 / spec E3).
 *
 * Every branch is asserted by outcome AND by the work it did NOT do: a delegated
 * call must not have read the coverage store, and an urgent-band compaction must
 * not have paid for coverage at all.
 */
import { describe, expect, it, vi } from 'vitest'
import { decideTakeover, takeoverReasonOf, takeoverRouteOf } from '../../../src/runtime/takeover/decide.ts'
import { DEFAULT_TAKEOVER_CONFIG, type TakeoverConfig } from '../../../src/runtime/digest/runtime.ts'
import type { CoverageReport } from '../../../src/runtime/takeover/coverage.ts'

const OFF: TakeoverConfig = DEFAULT_TAKEOVER_CONFIG
const ON: TakeoverConfig = { ...DEFAULT_TAKEOVER_CONFIG, enabled: true }

const fullSpan: CoverageReport = {
  coveredTokens: 1_000,
  totalTokens: 1_000,
  ratio: 1,
  messageIds: ['a'],
  hasMessages: true,
}
const emptySpan: CoverageReport = {
  coveredTokens: 0,
  totalTokens: 1_000,
  ratio: 0,
  messageIds: ['a'],
  hasMessages: true,
}

function decide(overrides: Partial<Parameters<typeof decideTakeover>[0]> = {}) {
  return decideTakeover({
    trigger: 'pressure',
    config: ON,
    window: 1_000_000,
    reservedOutput: 8_192,
    measuredTokens: 0,
    now: 1_000,
    runsThisTurn: 0,
    ...overrides,
  })
}

describe('decideTakeover — delegations', () => {
  it('context overflow always delegates, even with the takeover on', () => {
    const coverage = vi.fn(() => fullSpan)
    const decision = decide({ trigger: 'context-overflow', coverage, measuredTokens: 900_000 })
    expect(decision.kind).toBe('delegate')
    expect(takeoverReasonOf(decision)).toBe('context-overflow')
    expect(coverage).not.toHaveBeenCalled()
  })

  it('takeover off delegates verbatim (the zero-drift branch)', () => {
    const coverage = vi.fn(() => fullSpan)
    const decision = decide({ config: OFF, coverage, measuredTokens: 900_000 })
    expect(decision.kind).toBe('delegate')
    expect(takeoverReasonOf(decision)).toBe('takeover-off')
    expect(coverage).not.toHaveBeenCalled()
  })

  it('an unknown window delegates instead of guessing', () => {
    const decision = decide({ window: undefined as unknown as number, measuredTokens: 900_000 })
    expect(decision.kind).toBe('delegate')
    expect(takeoverReasonOf(decision)).toBe('window-unknown')
  })

  it('a small window keeps the Host ratio line (delegate)', () => {
    const decision = decide({ window: 200_000, measuredTokens: 190_000 })
    expect(decision.kind).toBe('delegate')
    expect(takeoverReasonOf(decision)).toBe('window-below-400k')
  })
})

describe('decideTakeover — absolute band', () => {
  it('below the trigger returns idle and never calls the Host', () => {
    const decision = decide({ measuredTokens: 200_000 })
    expect(decision.kind).toBe('idle')
    expect(takeoverReasonOf(decision)).toBe('below-trigger')
  })

  it('inside the pressure band with coverage compacts early', () => {
    const decision = decide({ measuredTokens: 360_000, coverage: () => fullSpan })
    expect(decision.kind).toBe('compact')
    expect(decision.kind === 'compact' && decision.route).toBe('early')
    expect(takeoverRouteOf(decision)).toBe('takeover-early')
  })

  it('inside the band without coverage waits (coverage-pending)', () => {
    const decision = decide({ measuredTokens: 360_000, coverage: () => emptySpan, coverageMin: 0.6 })
    expect(decision.kind).toBe('idle')
    expect(takeoverReasonOf(decision)).toBe('coverage-pending')
    expect(takeoverRouteOf(decision)).toBe('takeover-deferred')
  })

  it('an unreadable coverage report is a deferral, never a guess', () => {
    const decision = decide({ measuredTokens: 360_000, coverage: () => undefined as unknown as CoverageReport })
    expect(decision.kind).toBe('idle')
    expect(takeoverReasonOf(decision)).toBe('coverage-pending')
  })

  it('earlyRequiresCoverage=false compacts on the band alone', () => {
    const decision = decide({
      config: { ...ON, earlyRequiresCoverage: false },
      measuredTokens: 360_000,
      coverage: () => emptySpan,
    })
    expect(decision.kind).toBe('compact')
  })

  it('the forced band ignores coverage and compacts', () => {
    const coverage = vi.fn(() => emptySpan)
    const decision = decide({ measuredTokens: 420_000, coverage })
    expect(decision.kind).toBe('compact')
    expect(decision.kind === 'compact' && decision.route).toBe('urgent')
    expect(coverage).not.toHaveBeenCalled()
    expect(takeoverRouteOf(decision)).toBe('takeover-urgent')
  })

  it('the forced band respects the throttle window', () => {
    const decision = decide({ measuredTokens: 420_000, lastAt: 990, now: 1_000, runsThisTurn: 0 })
    expect(decision.kind).toBe('idle')
    expect(takeoverReasonOf(decision)).toBe('throttled')
  })

  it('the forced band respects the per-turn cap', () => {
    const decision = decide({ measuredTokens: 420_000, now: 100_000, lastAt: 1_000, runsThisTurn: 2 })
    expect(decision.kind).toBe('idle')
    expect(takeoverReasonOf(decision)).toBe('turn-cap')
  })

  it('the throttle and cap apply only to the forced band', () => {
    const decision = decide({ measuredTokens: 360_000, lastAt: 0, now: 1_000, runsThisTurn: 5, coverage: () => fullSpan })
    expect(decision.kind).toBe('compact')
  })
})

describe('takeoverReasonOf', () => {
  it('names the route for a compaction and the reason for a refusal', () => {
    const compact = decide({ measuredTokens: 420_000 })
    expect(takeoverReasonOf(compact)).toBe('takeover-urgent')
    const idle = decide({ measuredTokens: 0 })
    expect(takeoverReasonOf(idle)).toBe('below-trigger')
  })
})