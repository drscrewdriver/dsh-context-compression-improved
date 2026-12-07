/**
 * Forward plan reader tests (plan cci-forward-task-reference Phase 1).
 *
 * Fixtures mirror live archives under
 * `$DSH_HOME/dsh-progress-archive/` (sample A rev 34 and
 * sample B rev 13) so the dirty-value contract is tested against what the
 * provider really emits, not against a sanitised idea of it. Only the
 * identity is replaced — machine root, plugin names, session ids and the
 * username are fictional (CONTRIBUTING rule 5); every dirty value SHAPE is
 * verbatim: the trailing separator, the four-fold escapes, the glob, the
 * `/c/` mount and the leading-dot directory basename.
 */
import { describe, expect, it } from 'vitest'
import {
  buildForwardPlan,
  createForwardPromptMemo,
  FORWARD_LIMITS,
  readForwardPlan,
  resolveAnchorService,
  sanitizePath,
  type ForwardPlan,
} from '../../../src/runtime/forward/forward-plan.ts'

/** Real handoff arrays from live archive sample A (rev 34). */
const REAL_NEXT_ITEMS = [
  'Phase 4 逐仓发 v4 rc+正式',
  '全局收尾验收',
  '3 仓在飞待决（repo-a / repo-b / repo-c）',
]

const REAL_HANDOFF = {
  objective: 'objective 回退标题（首个已完成条目）',
  doneSoFar: ['更新计划：样例条目一', '样例条目二'],
  inFlight: [
    { title: '全局收尾验收（tag/Release/latest）', current: '全量核验脚本：22/24 PASS', next: '两仓补齐后跑最后一次全量核验' },
    { title: 'v4 · plugin-one 0.9.9', current: 'rc 0.9.9-rc.1 已发', next: '发正式 0.9.9：npm latest + Release --latest' },
    { title: 'v4 · plugin-two 0.17.2', current: 'rc 0.17.2-rc.1 未发', next: '修 GHA 测试门禁后发 rc → 正式' },
  ],
  nextItems: REAL_NEXT_ITEMS,
  filesTouched: [],
  generatedBy: 'rules-board-only',
}

/** Real filesTouched from live archive sample B (rev 13). */
const REAL_DIRTY_FILES = [
  '/tmp/sess-publish.log\\ntouch',
  'D:/work/plugins/_tools/publish-ladder.mjs\\',
  '/d/work/plugins/.agents/plans/search-14-engine-ladder/*.md',
  'D:/work/plugins/.agents/plans/search-14-engine-ladder\\',
  '/checklist.md\\',
  'C:\\\\Users\\\\dev\\\\.dsh',
  'D:/work/plugins/search-hub',
]

function anchorOf(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: 1,
    sessionId: 'session-sample-a',
    revision: 34,
    updatedAt: 1_796_311_719_532,
    board: {
      enabled: true,
      summary: { total: 24, done: 18, doing: 3, todo: 3, blocked: 0, percent: 75 },
      inFlight: [
        { id: 'a1', title: '全局收尾验收（tag/Release/latest）', status: 'doing', percent: 60, current: '核验中', next: 'git tag v0.20.0-rc.1 后推 main' },
        { id: 'a2', title: '两仓补齐', status: 'blocked', percent: 0, current: '自动同步：shell · [object Object]', next: '自动同步：shell · [object Object]' },
      ],
      pendingUserChanges: 0,
    },
    time: { startedAt: 0, elapsedSec: 0, steps: 12, etaMin: 0, etaBasis: 'none', staleMin: 1 },
    userEdits: [],
    persistent: true,
    slotTrail: null,
    archive: null,
    ...overrides,
  }
}

describe('sanitizePath', () => {
  it('accepts a clean windows drive path and trims a trailing separator', () => {
    expect(sanitizePath('D:/work/plugins/_tools/publish-ladder.mjs\\'))
      .toBe('D:\\work\\plugins\\_tools\\publish-ladder.mjs')
  })

  it('accepts an explicit relative path', () => {
    expect(sanitizePath('./rel.ext')).toBe('./rel.ext')
  })

  it('normalises a posix drive mount to the windows form', () => {
    expect(sanitizePath('/c/Users/dev/app.ts')).toBe('C:\\Users\\dev\\app.ts')
  })

  it('collapses four-fold escaped backslashes, then drops the directory', () => {
    // `C:\\Users\\dev\\.dsh` as characters; a leading-dot basename is a dir.
    expect(sanitizePath('C:\\\\Users\\\\dev\\\\.dsh')).toBeNull()
  })

  it('rejects directories by basename (no extension dot)', () => {
    expect(sanitizePath('D:/work/plugins/search-hub')).toBeNull()
  })

  it('rejects the live corpus shapes that are not files', () => {
    expect(sanitizePath('/tmp/sess-publish.log\\ntouch')).toBeNull()
    expect(sanitizePath('/d/work/plugins/.agents/plans/search-14-engine-ladder/*.md')).toBeNull()
    expect(sanitizePath('/checklist.md\\')).toBeNull()
    expect(sanitizePath('D:/work/plugins/.agents/plans/search-14-engine-ladder\\')).toBeNull()
  })

  it('rejects every injected character in the table', () => {
    for (const bad of ['`', ',', '$', '{', '}', '|', '<', '>', '\n', '[object ']) {
      expect(sanitizePath(`C:\\dir\\file${bad}name.ts`), bad).toBeNull()
    }
    expect(sanitizePath('./$p')).toBeNull()
    expect(sanitizePath('/c/Users/dev/.dsh/dsh-progress\\`,')).toBeNull()
  })

  it('rejects over-long, non-string and blank inputs', () => {
    expect(sanitizePath(`C:\\${'a'.repeat(300)}\\x.ts`)).toBeNull()
    expect(sanitizePath(42)).toBeNull()
    expect(sanitizePath(undefined)).toBeNull()
    expect(sanitizePath('   ')).toBeNull()
  })
})

describe('buildForwardPlan', () => {
  it('produces pending / nextSteps / cardLines from the live fixture', () => {
    const plan = buildForwardPlan(anchorOf(), REAL_HANDOFF)
    expect(plan).not.toBeNull()
    const built = plan as NonNullable<typeof plan>
    // Todo titles come first, then the doing/blocked titles.
    expect(built.pending.slice(0, REAL_NEXT_ITEMS.length)).toEqual(REAL_NEXT_ITEMS)
    expect(built.pending).toContain('全局收尾验收（tag/Release/latest）')
    expect(built.nextSteps).toContain('git tag v0.20.0-rc.1 后推 main')
    expect(built.nextSteps).toContain('两仓补齐后跑最后一次全量核验')
    expect(built.inFlight.map(item => item.status)).toEqual(['doing', 'blocked'])
    expect(built.provenance.source).toBe('handoff')
    expect(built.provenance.revision).toBe(34)
  })

  it('dedupes cardLines when a pending title repeats as its own next step', () => {
    // The real board does this: the doing item's `next` restates its title, so
    // a naive concat would burn a third of the four-line budget on a duplicate.
    const anchor = anchorOf({
      board: {
        enabled: true,
        summary: { total: 8, done: 5, doing: 1, todo: 2, blocked: 0, percent: 62 },
        inFlight: [{ id: 'a1', title: '发正式 0.21.0', status: 'doing', percent: 40, current: '', next: '发正式 0.21.0' }],
      },
    })
    const plan = buildForwardPlan(anchor, { nextItems: ['发正式 0.21.0'], inFlight: [], filesTouched: [] })
    const built = plan as NonNullable<typeof plan>
    expect(built.pending).toEqual(['发正式 0.21.0'])
    expect(built.nextSteps).toEqual(['发正式 0.21.0'])
    expect(built.cardLines).toEqual(['发正式 0.21.0'])
  })

  it('drops observer artifacts from nextSteps instead of forwarding them', () => {
    const plan = buildForwardPlan(anchorOf(), REAL_HANDOFF)
    const built = plan as NonNullable<typeof plan>
    expect(built.nextSteps.some(line => line.includes('[object'))).toBe(false)
    expect(built.nextSteps.some(line => line.startsWith('自动同步：'))).toBe(false)
  })

  it('never uses handoff.objective (it degrades to a done item title)', () => {
    const plan = buildForwardPlan(anchorOf(), REAL_HANDOFF)
    const built = plan as NonNullable<typeof plan>
    expect(built.pending.some(line => line.includes(REAL_HANDOFF.objective))).toBe(false)
    expect(built.promptText.includes(REAL_HANDOFF.objective)).toBe(false)
  })

  it('clean-files fixture keeps only trustworthy paths and caps at 8', () => {
    const plan = buildForwardPlan(anchorOf(), { ...REAL_HANDOFF, filesTouched: REAL_DIRTY_FILES })
    const built = plan as NonNullable<typeof plan>
    expect(built.files).toEqual([
      'D:\\work\\plugins\\_tools\\publish-ladder.mjs',
    ])
    const many = Array.from({ length: 20 }, (_, index) => `C:\\work\\f${String(index)}.ts`)
    const wide = buildForwardPlan(anchorOf(), { ...REAL_HANDOFF, filesTouched: many }) as NonNullable<typeof plan>
    expect(wide.files.length).toBe(FORWARD_LIMITS.files)
  })

  it('honours every hard cap and keeps promptText single-line', () => {
    const fat = {
      nextItems: Array.from({ length: 12 }, (_, index) => `待办 ${String(index)}`),
      inFlight: Array.from({ length: 12 }, (_, index) => ({ title: `在飞 ${String(index)}`, current: '', next: `下一步 ${String(index)}` })),
      filesTouched: Array.from({ length: 20 }, (_, index) => `C:\\a\\b${String(index)}.ts`),
    }
    const plan = buildForwardPlan(anchorOf(), fat) as ForwardPlan
    expect(plan.pending.length).toBeLessThanOrEqual(FORWARD_LIMITS.pending)
    expect(plan.nextSteps.length).toBeLessThanOrEqual(FORWARD_LIMITS.nextSteps)
    expect(plan.cardLines.length).toBeLessThanOrEqual(FORWARD_LIMITS.cardLines)
    expect(plan.promptText.length).toBeLessThanOrEqual(FORWARD_LIMITS.promptChars)
    expect(plan.promptText).not.toContain('\n')
  })

  it('trims an over-budget block on an item boundary, never inside a path', () => {
    // 8 paths blow the 280-char budget: the block must lose whole items, not
    // end on `…\notes-` — a fragment is a literal the model would copy.
    const long = Array.from(
      { length: 8 },
      (_, index) => `C:\\work\\${'release'.repeat(6)}\\notes-${String(index)}.md`,
    )
    const anchor = anchorOf({
      board: {
        enabled: true,
        summary: { total: 7, done: 7, doing: 0, todo: 0, blocked: 0, percent: 100 },
        inFlight: [],
      },
    })
    const trimmed = buildForwardPlan(anchor, { nextItems: [], inFlight: [], filesTouched: long })
    expect(trimmed).not.toBeNull()
    const built = trimmed as ForwardPlan
    expect(built.files.length).toBe(FORWARD_LIMITS.files)
    expect(built.promptText.startsWith('Recent files:')).toBe(true)
    expect(built.promptText.length).toBeLessThanOrEqual(FORWARD_LIMITS.promptChars)
    const listed = built.promptText.replace('Recent files: ', '').split('; ')
    expect(listed.length).toBeGreaterThan(0)
    expect(listed.length).toBeLessThan(long.length)
    for (const entry of listed) expect(built.files).toContain(entry)
  })

  it('falls back to an anchor-only view when no handoff exists', () => {
    const plan = buildForwardPlan(anchorOf(), undefined) as ForwardPlan
    expect(plan.provenance.source).toBe('anchor-only')
    expect(plan.files).toEqual([])
    expect(plan.pending.length).toBeGreaterThan(0)
    expect(plan.nextSteps).toContain('git tag v0.20.0-rc.1 后推 main')
  })

  it('returns null with a recorded reason for each degraded skeleton', () => {
    const skipped: string[] = []
    const onSkip = (reason: string) => { skipped.push(reason) }
    expect(buildForwardPlan(null, null, onSkip)).toBeNull()
    expect(buildForwardPlan(anchorOf({ board: { enabled: 'yes', summary: {}, inFlight: [] } }), null, onSkip)).toBeNull()
    expect(buildForwardPlan(anchorOf({ board: { enabled: true, summary: { total: 'x', done: 0, percent: 0 }, inFlight: [] } }), null, onSkip)).toBeNull()
    expect(buildForwardPlan(anchorOf({ board: { enabled: false, summary: { total: 0, done: 0, percent: 0 }, inFlight: [] } }), null, onSkip)).toBeNull()
    expect(buildForwardPlan(anchorOf({ board: { enabled: true, summary: { total: 0, done: 0, percent: 0 }, inFlight: [] } }), { nextItems: [], inFlight: [], filesTouched: [] }, onSkip)).toBeNull()
    expect(skipped).toEqual([
      'skeleton-invalid',
      'skeleton-invalid',
      'skeleton-invalid',
      'board-disabled',
      'no-forward-content',
    ])
  })

  it('emits no "0% 0/0" noise when the board is disabled', () => {
    const plan = buildForwardPlan(anchorOf({ board: { enabled: false, summary: { total: 0, done: 0, percent: 0 }, inFlight: [] } }), REAL_HANDOFF)
    expect(plan).toBeNull()
  })
})

describe('readForwardPlan', () => {
  it('returns null when the service is absent or ctx.get throws', () => {
    expect(readForwardPlan({ get: () => undefined }, 's1')).toBeNull()
    expect(readForwardPlan({ get: () => null }, 's1')).toBeNull()
    expect(readForwardPlan({ get: () => { throw new Error('no such service') } }, 's1')).toBeNull()
  })

  it('returns null on a foreign anchor version, on either side', () => {
    expect(readForwardPlan({ get: () => ({ version: 2, get: () => anchorOf() }) }, 's1')).toBeNull()
    expect(readForwardPlan({ get: () => ({ version: 1, get: () => anchorOf({ version: 9 }) }) }, 's1')).toBeNull()
  })

  it('returns null when get is not a function', () => {
    expect(readForwardPlan({ get: () => ({ version: 1 }) }, 's1')).toBeNull()
  })

  it('returns null when the snapshot itself is malformed', () => {
    expect(readForwardPlan({ get: () => ({ version: 1, get: () => ({ version: 1 }) }) }, 's1')).toBeNull()
    expect(readForwardPlan({ get: () => ({ version: 1, get: () => { throw new Error('boom') } }) }, 's1')).toBeNull()
  })

  it('prefers service.handoff and falls back to archive.handoff', () => {
    const direct = readForwardPlan({
      get: () => ({ version: 1, get: () => anchorOf(), handoff: () => REAL_HANDOFF }),
    }, 's1') as NonNullable<ReturnType<typeof readForwardPlan>>
    expect(direct.provenance.source).toBe('handoff')
    expect(direct.pending).toContain(REAL_NEXT_ITEMS[0])

    const viaArchive = readForwardPlan({
      get: () => ({ version: 1, get: () => anchorOf(), handoff: () => null, archive: () => ({ handoff: REAL_HANDOFF }) }),
    }, 's1') as NonNullable<ReturnType<typeof readForwardPlan>>
    expect(viaArchive.pending.length).toBeGreaterThan(0)
  })

  it('degrades to an anchor-only view when handoff throws', () => {
    const plan = readForwardPlan({
      get: () => ({
        version: 1,
        get: () => anchorOf(),
        handoff: () => { throw new Error('archive disabled') },
        archive: () => { throw new Error('archive disabled') },
      }),
    }, 's1')
    expect(plan).not.toBeNull()
    expect((plan as NonNullable<typeof plan>).provenance.source).toBe('anchor-only')
  })

  it('never throws for a board-disabled session', () => {
    expect(() => readForwardPlan({
      get: () => ({ version: 1, get: () => anchorOf({ board: { enabled: false, summary: { total: 0, done: 0, percent: 0 }, inFlight: [] } }) }),
    }, 's1')).not.toThrow()
    expect(readForwardPlan({
      get: () => ({ version: 1, get: () => anchorOf({ board: { enabled: false, summary: { total: 0, done: 0, percent: 0 }, inFlight: [] } }) }),
    }, 's1')).toBeNull()
  })
})

/** The anchor a session that never opened its board has. */
const CLOSED_BOARD = { enabled: false, summary: { total: 0, done: 0, percent: 0 }, inFlight: [] }

function closedAnchorOf(sid: string): Record<string, unknown> {
  return anchorOf({ sessionId: sid, revision: 0, updatedAt: 0, board: CLOSED_BOARD })
}

function openAnchorOf(sid: string, updatedAt: number): Record<string, unknown> {
  return anchorOf({ sessionId: sid, updatedAt })
}

describe('resolveAnchorService', () => {
  it('passes an object straight through', () => {
    const svc = { version: 1, get: () => anchorOf() }
    expect(resolveAnchorService({ get: () => svc })).toBe(svc)
  })

  it('invokes a factory: progress-union <= 0.11.1 registered `() => api`', () => {
    const svc = { version: 1, get: () => anchorOf(), handoff: () => REAL_HANDOFF }
    expect(resolveAnchorService({ get: () => () => svc })).toBe(svc)
  })

  it('returns undefined for absence, a throwing get and a throwing factory', () => {
    expect(resolveAnchorService({ get: () => undefined })).toBeUndefined()
    expect(resolveAnchorService({ get: () => { throw new Error('absent') } })).toBeUndefined()
    expect(resolveAnchorService({ get: () => (() => { throw new Error('boom') }) as never })).toBeUndefined()
  })
})

describe('readForwardPlan — factory-shaped provider', () => {
  it('reads a plan when the provider registered a factory instead of the object', () => {
    const plan = readForwardPlan({
      get: () => () => ({ version: 1, get: () => anchorOf(), handoff: () => REAL_HANDOFF }),
    }, 's1') as ForwardPlan
    expect(plan).not.toBeNull()
    expect(plan.provenance.source).toBe('handoff')
    expect(plan.pending).toContain(REAL_NEXT_ITEMS[0])
    expect(plan.provenance.fromSessionId).toBeUndefined()
  })

  it('still reports a throwing factory as an absent service', () => {
    const reasons: string[] = []
    const plan = readForwardPlan({ get: () => (() => { throw new Error('boom') }) as never }, 's1',
      reason => { reasons.push(reason) })
    expect(plan).toBeNull()
    expect(reasons).toEqual(['service-absent'])
  })
})

describe('readForwardPlan — cross-session fallback', () => {
  it('never calls list() when this session board is open', () => {
    let listCalls = 0
    const plan = readForwardPlan({
      get: () => ({
        version: 1,
        get: () => anchorOf(),
        handoff: () => REAL_HANDOFF,
        list: () => {
          listCalls += 1
          return [openAnchorOf('session-other', 9)]
        },
      }),
    }, 's1') as ForwardPlan
    expect(plan.provenance.fromSessionId).toBeUndefined()
    expect(listCalls).toBe(0)
  })

  it('borrows the most recently updated OPEN board and labels it', () => {
    const plan = readForwardPlan({
      get: () => ({
        version: 1,
        get: (sid: string) => closedAnchorOf(sid),
        handoff: () => REAL_HANDOFF,
        list: () => [
          openAnchorOf('session-older', 100),
          openAnchorOf('session-newest', 300),
          openAnchorOf('session-middle', 200),
        ],
      }),
    }, 'session-own', () => undefined) as ForwardPlan
    expect(plan).not.toBeNull()
    expect(plan.provenance.fromSessionId).toBe('session-newest')
    expect(plan.cardLines[0]).toBe('来自会话 session-newest 的进度板（当前会话未开板）')
    expect(plan.promptText.startsWith('[session-newest]')).toBe(true)
    expect(plan.provenance.promptChars).toBe(plan.promptText.length)
  })

  it('skips closed and foreign-version boards, and never borrows its own', () => {
    const plan = readForwardPlan({
      get: () => ({
        version: 1,
        get: (sid: string) => closedAnchorOf(sid),
        handoff: () => REAL_HANDOFF,
        list: () => [
          { ...openAnchorOf('session-own', 900) },
          { ...openAnchorOf('session-wrong-version', 800), version: 2 },
          { ...openAnchorOf('session-closed', 700), board: CLOSED_BOARD },
          { ...openAnchorOf('session-usable', 50) },
        ],
      }),
    }, 'session-own') as ForwardPlan
    expect(plan.provenance.fromSessionId).toBe('session-usable')
  })

  it('returns null and keeps reporting board-disabled when no board can be borrowed', () => {
    const cases = [
      // list() absent
      { version: 1, get: (sid: string) => closedAnchorOf(sid) },
      // list() throws
      { version: 1, get: (sid: string) => closedAnchorOf(sid), list: () => { throw new Error('boom') } },
      // every board closed
      { version: 1, get: (sid: string) => closedAnchorOf(sid), list: () => [{ ...openAnchorOf('session-a', 1), board: CLOSED_BOARD }] },
    ]
    for (const svc of cases) {
      const reasons: string[] = []
      const plan = readForwardPlan({ get: () => svc }, 'session-own', reason => { reasons.push(reason) })
      expect(plan).toBeNull()
      expect(reasons).toEqual(['board-disabled'])
    }
  })

  it('does not borrow for absence, version mismatch or a malformed skeleton', () => {
    /** A service that would answer a fallback, so the count proves it was not asked. */
    const withList = (base: Record<string, unknown>) => ({
      ...base,
      list: () => { throw new Error('list must not be called') },
    })
    const scenarios: Array<Record<string, unknown>> = [
      withList({ version: 2, get: () => anchorOf() }),
      withList({ version: 1 }),
      withList({ version: 1, get: () => null }),
      withList({ version: 1, get: () => ({ version: 9 }) }),
    ]
    for (const svc of scenarios) {
      expect(() => readForwardPlan({ get: () => svc }, 's1')).not.toThrow()
      expect(readForwardPlan({ get: () => svc }, 's1')).toBeNull()
    }
  })

  it('keeps the prompt and the card inside their hard caps when borrowing', () => {
    const longItems = Array.from({ length: FORWARD_LIMITS.pending }, () => 'x'.repeat(FORWARD_LIMITS.itemMax))
    const plan = readForwardPlan({
      get: () => ({
        version: 1,
        get: (sid: string) => closedAnchorOf(sid),
        handoff: () => ({ nextItems: longItems, inFlight: [], filesTouched: [] }),
        list: () => [openAnchorOf('session-verbose', 5)],
      }),
    }, 'session-own') as ForwardPlan
    expect(plan).not.toBeNull()
    expect(plan.promptText.length).toBeLessThanOrEqual(FORWARD_LIMITS.promptChars)
    expect(plan.cardLines.length).toBeLessThanOrEqual(FORWARD_LIMITS.cardLines)
    expect(plan.cardLines[0]).toContain('当前会话未开板')
  })
})

describe('createForwardPromptMemo', () => {
  /** The real fixture plan, so the cached value is a genuine block, not a mock. */
  const BASE = buildForwardPlan(anchorOf(), REAL_HANDOFF) as ForwardPlan

  it('walks the board once per turn even when six segments ask', () => {
    let reads = 0
    const memo = createForwardPromptMemo(() => {
      reads += 1
      return { ...BASE, promptText: `block of read ${String(reads)}` }
    })
    const asked = Array.from({ length: 6 }, () => memo.prompt('s1', 7))
    expect(reads).toBe(1)
    expect(new Set(asked).size).toBe(1)
    expect(asked[0]).toBe('block of read 1')
  })

  it('re-reads when the turn moves, so a fresh block reaches the next turn', () => {
    let reads = 0
    const memo = createForwardPromptMemo(() => {
      reads += 1
      return { ...BASE, promptText: `block-${String(reads)}` }
    })
    expect(memo.prompt('s1', 3)).toBe('block-1')
    expect(memo.prompt('s1', 3)).toBe('block-1')
    expect(memo.prompt('s1', 4)).toBe('block-2')
    expect(reads).toBe(2)
  })

  it('keys by session too, so two live sessions cannot share one block', () => {
    const memo = createForwardPromptMemo(sid => ({ ...BASE, promptText: `<<${sid}>>` }))
    expect(memo.prompt('s1', 5)).toBe('<<s1>>')
    expect(memo.prompt('s2', 5)).toBe('<<s2>>')
    expect(memo.prompt('s1', 5)).toBe('<<s1>>')
  })

  it('injects nothing for a null plan and survives a throwing reader', () => {
    const nullMemo = createForwardPromptMemo(() => null)
    expect(nullMemo.prompt('s1', 1)).toBe('')

    let calls = 0
    const boomMemo = createForwardPromptMemo(() => {
      calls += 1
      throw new Error('service gone')
    })
    expect(boomMemo.prompt('s1', 1)).toBe('')
    expect(boomMemo.prompt('s1', 1)).toBe('')
    expect(calls).toBe(1)
    expect(boomMemo.prompt('s1', 2)).toBe('')
    expect(calls).toBe(2)
  })
})
