import { describe, expect, it } from 'vitest'
import { planAndPublishTurnTail, type TurnTailDeps } from '../../../src/runtime/turn-tail/index.ts'
import type { TurnDeltaEvent } from '../../../src/runtime/turn-tail/delta.ts'
import type { NoiseEvent } from '../../../src/runtime/turn-tail/noise.ts'
import type { TurnTailDecision } from '../../../src/runtime/turntail-index.ts'

interface FakeAppend {
  readonly type: string
  readonly data: unknown
  readonly options?: Record<string, unknown>
}

function fakeSession(): { appends: FakeAppend[], id: string, append: (type: never, data: never, options?: never) => { seq: number } } {
  const appends: FakeAppend[] = []
  let seq = 100
  return {
    appends,
    id: 'session-test',
    append: (type: never, data: never, options?: never) => {
      seq += 1
      appends.push({ type: String(type), data, ...(options === undefined ? {} : { options: options as Record<string, unknown> }) })
      return { seq }
    },
  }
}

function writeEvent(seq: number, turn = 1): TurnDeltaEvent {
  return {
    seq,
    type: 'tool/result',
    text: 'x'.repeat(4_000),
    toolName: 'write',
    argsJson: JSON.stringify({ file_path: `src/f${seq}.ts` }),
    ...({} as Record<string, never>),
    hasRichBlocks: false,
    ...({ turn } as unknown as Record<string, never>),
  } as TurnDeltaEvent
}

function progressNotice(seq: number): NoiseEvent {
  return {
    seq,
    type: 'user/message',
    text: '任务进度上报协议'.repeat(60),
    source: { kind: 'plugin:dsh-progress-union', form: 'notice', summary: '任务进度上报协议' },
  }
}

function deps(overrides: Partial<TurnTailDeps> = {}): { deps: TurnTailDeps, decisions: TurnTailDecision[] } {
  const decisions: TurnTailDecision[] = []
  const base: TurnTailDeps = {
    settings: { sediment: { enabled: true } },
    projectedEvents: [writeEvent(11), writeEvent(12)],
    scan: { events: [progressNotice(1)], surfaceSeqs: [1, 11, 12] },
    compactionProbes: [],
    liveTokens: 500_000,
    baselineTokens: 0,
    contextWindow: 1_000_000,
    noise: { progressNotice: true, supersededRead: false, keepRecent: 1 },
    record: entry => decisions.push(entry),
    ...overrides,
  }
  return { deps: base, decisions }
}

/** A read result event as the scan projection sees it (CCI#15 fixture). */
function readResult(seq: number, callId: string, path: string): NoiseEvent {
  return {
    seq,
    type: 'tool/result',
    text: 'x'.repeat(2_000),
    toolName: 'read',
    argsJson: JSON.stringify({ file_path: path }),
    data: { turn: 1, step: 1, message: { toolCallId: callId, isError: false, content: [{ type: 'text', text: 'x' }] } },
  }
}

describe('noise folding keeps the tool/result type (CCI#15)', () => {
  it('replaces each superseded read with its own tool/result, never a user/message', () => {
    const session = fakeSession()
    const events = [readResult(1, 'call-1', 'a.ts'), readResult(2, 'call-2', 'a.ts'), readResult(3, 'call-3', 'a.ts')]
    const built = deps({
      projectedEvents: [],
      scan: { events, surfaceSeqs: [1, 2, 3] },
      noise: { progressNotice: false, supersededRead: true, keepRecent: 0 },
      settings: { sediment: { enabled: false } },
    })
    const outcome = planAndPublishTurnTail(session, 1, built.deps)

    // Two older reads are superseded by the last one — one replacement each.
    const replacements = session.appends.filter(append => append.type !== 'compaction/prune')
    expect(replacements).toHaveLength(2)
    expect(replacements.every(append => append.type === 'tool/result')).toBe(true)
    expect(outcome.noise.hits).toBe(2)
    const callIds = replacements.map(append => (append.data as { message: { toolCallId: string } }).message.toolCallId)
    expect(callIds).toEqual(['call-1', 'call-2'])
    for (const append of replacements) {
      const options = append.options as { surfaceOp?: { op: string, startSeq: number, endSeq: number } }
      expect(options.surfaceOp?.op).toBe('replace')
      expect(options.surfaceOp?.startSeq).toBe(options.surfaceOp?.endSeq)
    }
  })
})

describe('planAndPublishTurnTail', () => {
  it('lands one card over the whole turn when the gate passes', () => {
    const session = fakeSession()
    const built = deps()
    const outcome = planAndPublishTurnTail(session, 1, built.deps)
    expect(outcome.decision).toBe('landed')
    expect(outcome.reason).toBe('landed')
    const kinds = session.appends.map(entry => entry.type)
    expect(kinds).toEqual(['compaction/prune', 'user/message'])
    const replaceOptions = session.appends[1]?.options as { surfaceOp?: { op?: string; startSeq?: number; endSeq?: number } }
    expect(replaceOptions.surfaceOp?.op).toBe('replace')
    expect(replaceOptions.surfaceOp?.startSeq).toBe(11)
    expect(replaceOptions.surfaceOp?.endSeq).toBe(12)
    expect(built.decisions[0]?.decision).toBe('landed')
    expect(built.decisions[0]?.tokensAfter).toBeLessThan(built.decisions[0]?.tokensBefore ?? 0)
  })

  it('honours sediment.floorCapTokens instead of the hard-coded 450k floor', () => {
    // Regression: floorFraction/floorCapTokens were parsed and documented but
    // never passed to the gate, so a ~90k session could not lower the floor.
    const session = fakeSession()
    const built = deps({
      settings: { sediment: { enabled: true, floorCapTokens: 60_000 } },
      liveTokens: 90_000,
      baselineTokens: 0,
      contextWindow: 1_000_000,
    })
    const outcome = planAndPublishTurnTail(session, 1, built.deps)
    expect(outcome.decision).toBe('landed')
  })

  it('compresses with no configuration at all — no floor by default', () => {
    // Spec A4 corrected 2026-12-01: 450k is the HOST's global compaction
    // threshold, not a turn-tail trigger. A ~90k session must still get turn
    // cards, and the record must say the gate was OFF (floor 0), not "450k
    // blocked you".
    const session = fakeSession()
    const built = deps({ liveTokens: 90_000, baselineTokens: 0, contextWindow: 1_000_000 })
    const outcome = planAndPublishTurnTail(session, 1, built.deps)
    expect(outcome.decision).toBe('landed')
    expect(built.decisions[0]?.floor).toBe(0)
    expect(built.decisions[0]?.liveTokens).toBe(90_000)
  })

  it('a small context window does not disable turn-tail', () => {
    const session = fakeSession()
    const built = deps({ liveTokens: 12_000, baselineTokens: 0, contextWindow: 32_000 })
    const outcome = planAndPublishTurnTail(session, 1, built.deps)
    expect(outcome.decision).toBe('landed')
  })

  it('an unknown context window does not disable turn-tail', () => {
    const session = fakeSession()
    const built = deps({ liveTokens: 40_000, baselineTokens: 0, contextWindow: undefined })
    const outcome = planAndPublishTurnTail(session, 1, built.deps)
    expect(outcome.decision).toBe('landed')
  })

  it('cites injected user/messages that sit inside the positional span', () => {
    // The host resolves a replacement range POSITIONALLY and requires
    // sourceEventSeqs to cite every node in that slice. An injected
    // user/message (runtime context / goal / protocol notice) between this
    // turn's events is inside the slice even though it is not part of the
    // delta — the host rejects the card if it is not cited.
    const session = fakeSession()
    const built = deps({ scan: { events: [], surfaceSeqs: [10, 11, 20, 12, 30] } })
    const outcome = planAndPublishTurnTail(session, 1, built.deps)
    expect(outcome.decision).toBe('landed')
    const options = session.appends[1]?.options as {
      surfaceOp?: { startSeq?: number; endSeq?: number }
      sourceEventSeqs?: number[]
    }
    expect(options.surfaceOp?.startSeq).toBe(11)
    expect(options.surfaceOp?.endSeq).toBe(12)
    // 20 is the injected message, 10/30 are outside the owned span.
    expect(options.sourceEventSeqs).toContain(20)
    expect(options.sourceEventSeqs).not.toContain(10)
    expect(options.sourceEventSeqs).not.toContain(30)
  })

  it('cites the positional slice when folding a noise run', () => {
    const session = fakeSession()
    const built = deps({
      scan: { events: [progressNotice(1), progressNotice(2)], surfaceSeqs: [1, 50, 2, 60] },
      noise: { progressNotice: true, supersededRead: false, keepRecent: 0 },
    })
    const outcome = planAndPublishTurnTail(session, 1, built.deps)
    expect(outcome.noise.hits).toBe(1)
    const options = session.appends[1]?.options as {
      surfaceOp?: { startSeq?: number; endSeq?: number }
      sourceEventSeqs?: number[]
    }
    expect(options.surfaceOp?.startSeq).toBe(1)
    expect(options.surfaceOp?.endSeq).toBe(2)
    expect(options.sourceEventSeqs).toContain(50)
  })

  it('yields mid-turn compaction with zero surface writes (A1b/MP-11)', () => {
    const session = fakeSession()
    const built = deps({ compactionProbes: [{ seq: 2, type: 'compaction/start' }] })
    const outcome = planAndPublishTurnTail(session, 1, built.deps)
    expect(outcome.decision).toBe('skipped')
    expect(outcome.reason).toBe('yield-mid-turn-compaction')
    expect(session.appends).toHaveLength(0)
  })

  it('still folds noise when no switch is on (spec B6)', () => {
    const session = fakeSession()
    const built = deps({
      settings: {},
      scan: { events: [progressNotice(1), progressNotice(5)], surfaceSeqs: [1, 5] },
      noise: { progressNotice: true, supersededRead: false, keepRecent: 1 },
    })
    const outcome = planAndPublishTurnTail(session, 1, built.deps)
    expect(outcome.decision).toBe('skipped')
    expect(outcome.reason).toBe('mode-off')
    expect(session.appends).toHaveLength(2)
    expect(session.appends[0]?.type).toBe('compaction/prune')
  })

  it('fails open when publication throws (MP-8)', () => {
    const session = {
      id: 'session-throw',
      append: () => { throw new Error('host refused') },
    }
    const built = deps()
    const outcome = planAndPublishTurnTail(session, 1, built.deps)
    expect(outcome.decision).toBe('skipped')
    expect(outcome.reason).toMatch(/(manifest|publication)-failed/)
    expect(built.decisions.at(-1)?.decision).toBe('skipped')
  })

  it('writes nothing at all when every switch and every noise rule is off (MP-9)', () => {
    const session = fakeSession()
    const built = deps({
      settings: {},
      noise: { progressNotice: false, supersededRead: false, keepRecent: 1 },
    })
    const outcome = planAndPublishTurnTail(session, 1, built.deps)
    expect(outcome.reason).toBe('mode-off')
    expect(session.appends).toHaveLength(0)
  })

  it('delegates to the tail-trim executor without building a card (MP-9)', () => {
    const session = fakeSession()
    const built = deps({
      settings: { tailTrim: { enabled: true } },
      noise: { progressNotice: false, supersededRead: false, keepRecent: 1 },
    })
    const outcome = planAndPublishTurnTail(session, 1, built.deps)
    expect(outcome.mode).toBe('tail-trim')
    expect(outcome.reason).toBe('delegated-tail-trim')
    expect(session.appends).toHaveLength(0)
  })

  it('opt-in brake: skips below the configured floor but still records why', () => {
    const session = fakeSession()
    const built = deps({
      settings: { sediment: { enabled: true, floorCapTokens: 450_000 } },
      liveTokens: 120_000,
    })
    const outcome = planAndPublishTurnTail(session, 1, built.deps)
    expect(outcome.decision).toBe('skipped')
    expect(outcome.reason).toBe('below-floor')
    expect(session.appends).toHaveLength(0)
    expect(built.decisions[0]?.reason).toBe('below-floor')
  })
})
