/**
 * Forward section in the turn-tail card (plan cci-forward-task-reference Phase 2).
 *
 * The contract under test is the ADDITIVE one: with no forward view the card is
 * byte-identical to the pre-0.21 mechanical card, and with one the section lands
 * between the error block and the semantic block.
 */
import { describe, expect, it } from 'vitest'
import {
  buildTurnTailCard,
  cardSectionsOf,
  FORWARD_HEADING,
  renderTurnTailCard,
} from '../../../src/runtime/turn-tail/card.ts'
import { computeTurnDelta } from '../../../src/runtime/turn-tail/delta.ts'
import { planAndPublishTurnTail } from '../../../src/runtime/turn-tail/index.ts'
import { buildForwardPlan, readForwardPlan, type ForwardPlan } from '../../../src/runtime/forward/forward-plan.ts'

function deltaOf(size: number) {
  return computeTurnDelta([
    { seq: 1, type: 'tool/result', text: '[stderr] boom\n' + 'x'.repeat(size), toolName: 'exec', argsJson: '{"command":"npm test"}' },
    { seq: 2, type: 'tool/result', text: 'ok'.repeat(size / 2), toolName: 'write', argsJson: '{"file_path":"src/a.ts"}' },
    { seq: 3, type: 'assistant/message', text: 'Done.', toolCalls: 0 },
  ], 7)
}

function forwardOf(cardLines: readonly string[]): ForwardPlan | null {
  return buildForwardPlan(
    {
      version: 1,
      revision: 12,
      board: {
        enabled: true,
        summary: { total: 8, done: 5, doing: 1, todo: 2, blocked: 0, percent: 62 },
        inFlight: [{ id: 'a', title: '发正式 0.21.0', status: 'doing', percent: 40, current: '', next: '跑全量门禁' }],
      },
      time: { startedAt: 0, steps: 4, etaBasis: 'none' },
    },
    { nextItems: [...cardLines], inFlight: [], filesTouched: [] },
  )
}

describe('turn-tail forward section', () => {
  it('inserts the heading after errors and before semantics', () => {
    const card = buildTurnTailCard(deltaOf(4_000), undefined, '- 决定采用双通道', 'sess-1', forwardOf(['发正式 0.21.0', '跑全量门禁']))
    expect(card).not.toBeNull()
    const text = renderTurnTailCard(card!)
    expect(text).toContain(FORWARD_HEADING)
    expect(text).toContain('- 发正式 0.21.0')
    expect(text.indexOf('错误特征（逐字）:')).toBeLessThan(text.indexOf(FORWARD_HEADING))
    expect(text.indexOf(FORWARD_HEADING)).toBeLessThan(text.indexOf('语义要点（LLM）:'))
    expect(card!.forwardLines).toEqual(['- 发正式 0.21.0', '- 跑全量门禁'])
    expect(cardSectionsOf(card!)).toEqual(['head', 'errors', 'forward', 'semantics', 'segments'])
  })

  it('counts the section inside retainedTokens', () => {
    const plain = buildTurnTailCard(deltaOf(4_000))!
    const withForward = buildTurnTailCard(deltaOf(4_000), undefined, undefined, undefined, forwardOf(['发正式 0.21.0']))!
    expect(withForward.retainedTokens).toBeGreaterThan(plain.retainedTokens)
    expect(withForward.sourceTokens).toBe(plain.sourceTokens)
  })

  it('is byte-identical when no forward view exists', () => {
    const baseline = renderTurnTailCard(buildTurnTailCard(deltaOf(4_000), undefined, '- 决定采用双通道', 'sess-1')!)
    expect(renderTurnTailCard(buildTurnTailCard(deltaOf(4_000), undefined, '- 决定采用双通道', 'sess-1', null)!)).toBe(baseline)
    expect(renderTurnTailCard(buildTurnTailCard(deltaOf(4_000), undefined, '- 决定采用双通道', 'sess-1', undefined)!)).toBe(baseline)
  })

  it('never stands up a card on its own', () => {
    const empty = computeTurnDelta([], 1)
    expect(buildTurnTailCard(empty, undefined, undefined, undefined, forwardOf(['发正式 0.21.0']))).toBeNull()
  })

  it('caps at four lines so the section cannot bloat the card', () => {
    const plan = forwardOf(Array.from({ length: 9 }, (_, index) => `待办 ${String(index)}`))
    expect((plan as NonNullable<typeof plan>).cardLines.length).toBeLessThanOrEqual(4)
  })

  it('labels a borrowed cross-session plan and still counts as a forward section', () => {
    const closed = (sid: string) => ({
      version: 1,
      sessionId: sid,
      revision: 0,
      updatedAt: 0,
      board: { enabled: false, summary: { total: 0, done: 0, percent: 0 }, inFlight: [] },
      time: { startedAt: 0, steps: 0, etaBasis: 'none' },
    })
    const borrowed = {
      version: 1,
      sessionId: 'session-4566b3e2-aaaa-bbbb',
      revision: 3,
      updatedAt: 5,
      board: {
        enabled: true,
        summary: { total: 4, done: 1, doing: 1, todo: 2, blocked: 0, percent: 25 },
        inFlight: [{ id: 'a', title: '发正式 0.22.1', status: 'doing', percent: 40, current: '', next: '跑全量门禁' }],
      },
      time: { startedAt: 0, steps: 2, etaBasis: 'none' },
    }
    const plan = readForwardPlan({
      get: () => ({
        version: 1,
        get: (sid: string) => closed(sid),
        handoff: () => ({ nextItems: ['发正式 0.22.1'], inFlight: [], filesTouched: [] }),
        list: () => [borrowed],
      }),
    }, 'session-own') as ForwardPlan
    expect(plan.provenance.fromSessionId).toBe('session-4566b3e2-aaaa-bbbb')

    const card = buildTurnTailCard(deltaOf(4_000), undefined, undefined, 'session-own', plan)!
    const text = renderTurnTailCard(card)
    expect(card.forwardLines[0]).toBe('- 来自会话 session-4566b3e2 的进度板（当前会话未开板）')
    expect(cardSectionsOf(card)).toContain('forward')
    expect(text).toContain(FORWARD_HEADING)
    expect(text).toContain('来自会话 session-4566b3e2')
  })

  it('cannot buy its own way in: a section that outgrows its span is refused', () => {
    // The shortening proof is the safety valve named in spec §风险识别 3, and it
    // lives in the PLANNER, not in buildTurnTailCard: the builder only counts the
    // section into retainedTokens, planTurnTail is the one that refuses to land.
    // A 4-line board block against a 1-word turn must therefore produce no card.
    const appends: unknown[] = []
    const decisions: Array<{ decision: string, reason?: string, cardSections?: readonly string[] }> = []
    const outcome = planAndPublishTurnTail(
      { id: 'session-fwd-budget', append: () => { appends.push(1); return { seq: 50 } } },
      1,
      {
        settings: { sediment: { enabled: true } },
        projectedEvents: [{ seq: 11, type: 'assistant/message', text: 'Done.', toolCalls: 0 }],
        scan: { events: [], surfaceSeqs: [11] },
        compactionProbes: [],
        liveTokens: 500_000,
        baselineTokens: 0,
        contextWindow: 1_000_000,
        noise: { progressNotice: true, supersededRead: false, keepRecent: 1 },
        record: entry => decisions.push(entry),
        forward: forwardOf(Array.from({ length: 4 }, () => `后续任务标题 ${'续'.repeat(70)}`)),
      },
    )
    expect(outcome.decision).toBe('skipped')
    expect(outcome.reason).toBe('no-gain')
    expect(appends).toHaveLength(0)
    expect(decisions[0]?.cardSections).toContain('forward')
  })
})
