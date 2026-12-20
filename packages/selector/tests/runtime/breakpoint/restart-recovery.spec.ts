/**
 * Restart recovery (plan cci-breakpoint-hot-compression, checklist S4).
 *
 * Three facts a restart must not break:
 *   1. the breakpoint index is DERIVED from the log, so rebuilding it from the
 *      same events yields the same units — a fresh process needs no stored
 *      index and the first `pre-step` cannot throw;
 *   2. the in-memory segment registry starts EMPTY after a restart (it is a
 *      per-process shortcut), so nothing pretends to be shadowed;
 *   3. a disk-mirrored draft is only ever reused while it is inside its TTL,
 *      for the same session, and still matching its anchor signature — a stale
 *      mirror yields fewer drafts, never wrong text over a new range.
 */
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { planBreakpoints, type BreakpointEvent } from '../../../src/runtime/breakpoint/index.ts'
import { createSegmentRegistry } from '../../../src/runtime/breakpoint/registry.ts'
import { appendDraftToDisk, readDraftsFromDisk } from '../../../src/runtime/breakpoint/disk-cache.ts'
import { createDraftCache, hashSeqs, signatureOf, type SegmentCardDraft } from '../../../src/runtime/breakpoint/draft-cache.ts'

const SIGNATURE = signatureOf([{ seq: 1, kind: 'user' }, { seq: 9, kind: 'failure' }])

function draft(overrides: Partial<SegmentCardDraft> = {}): SegmentCardDraft {
  return {
    sessionId: 'sid-restart',
    turn: 2,
    startSeq: 3,
    endSeq: 8,
    shadowedSeqs: [3, 4, 5, 6, 7, 8],
    seqsHash: hashSeqs([3, 4, 5, 6, 7, 8]),
    anchorsSignature: SIGNATURE,
    text: 'CCI 分段卡。turn 2',
    sourceTokens: 4_000,
    retainedTokens: 400,
    saving: 3_600,
    createdAt: 1_000,
    shape: 'plain',
    ...overrides,
  }
}

/** Raw snapshot assistant message carrying one tool-call block. */
function rawCall(seq: number, callId: string): unknown {
  return { seq, type: 'assistant/message', data: { message: { content: [{ type: 'tool-call', id: callId, name: 'read', arguments: '{}' }] } } }
}

/** Raw snapshot tool result for a call id. */
function rawResult(seq: number, callId: string): unknown {
  return { seq, type: 'tool/result', data: { message: { toolCallId: callId, content: [{ type: 'text', text: 'ok' }] } } }
}

/**
 * One anchored turn: user anchor, two complete call/result rounds (the unit),
 * then a write anchor. The span between the two anchors is a complete round
 * group, so it is `plain` and becomes a unit.
 */
function log(): BreakpointEvent[] {
  return [
    { seq: 1, type: 'user/message', text: 'please fix it', source: { kind: 'user', rpcId: 'rpc-1' } },
    { seq: 2, type: 'assistant/message', text: '', toolCalls: 1 },
    { seq: 3, type: 'tool/result', text: 'ok', toolName: 'read' },
    { seq: 4, type: 'assistant/message', text: '', toolCalls: 1 },
    { seq: 5, type: 'tool/result', text: 'ok', toolName: 'read' },
    { seq: 6, type: 'tool/result', text: 'written', toolName: 'write' },
    { seq: 7, type: 'turn/end', text: '' },
  ] as unknown as BreakpointEvent[]
}

function snapshot(): unknown[] {
  return [rawCall(2, 'c1'), rawResult(3, 'c1'), rawCall(4, 'c2'), rawResult(5, 'c2')]
}

function tempHome(): string {
  return mkdtempSync(join(tmpdir(), 'cci-restart-'))
}

describe('restart recovery (S4)', () => {
  it('rebuilds the identical breakpoint index from the same log', () => {
    const events = log()
    const seqs = events.map(event => event.seq)
    const shot = snapshot()
    // A fresh process = a second, independent call: no shared state at all.
    const first = planBreakpoints({ events, seqs, snapshot: shot })
    const second = planBreakpoints({ events: [...events], seqs: [...seqs], snapshot: [...shot] })
    expect(second.units).toEqual(first.units)
    expect(second.anchors).toEqual(first.anchors)
    expect(first.units.length).toBeGreaterThan(0)
  })

  it('starts with an EMPTY registry after a restart', () => {
    const before = createSegmentRegistry()
    before.register('sid-restart', [3, 4, 5])
    expect(before.size('sid-restart')).toBe(3)
    // Restart: a new registry in the new process knows nothing.
    const after = createSegmentRegistry()
    expect(after.size('sid-restart')).toBe(0)
    expect(after.has('sid-restart', 3)).toBe(false)
    expect(after.lastSeqOf('sid-restart')).toBeUndefined()
  })

  it('reuses a fresh disk draft and drops it past its TTL', () => {
    const home = tempHome()
    appendDraftToDisk(draft(), home)
    expect(readDraftsFromDisk('sid-restart', 1_200, 500, home)).toHaveLength(1)
    // now - createdAt = 501 > ttl → the mirror must not be reused.
    expect(readDraftsFromDisk('sid-restart', 1_501, 500, home)).toHaveLength(0)
  })

  it('skips corrupt lines without throwing, and never leaks another session', () => {
    const home = tempHome()
    appendDraftToDisk(draft(), home)
    appendDraftToDisk(draft({ sessionId: 'sid-other', startSeq: 20, endSeq: 21 }), home)
    // Corrupt rows are APPENDED to the restart session's own file: a damaged
    // tail must cost the rows it touches, never the whole mirror.
    const path = join(home, 'storages', 'dsh-context-compression', 'segments-sid-restart.jsonl')
    const valid = JSON.stringify(draft())
    writeFileSync(path, `${valid}\nnot-json\n${JSON.stringify(draft({ text: '' }))}\n`, 'utf8')
    const rows = readDraftsFromDisk('sid-restart', 1_200, 500, home)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.sessionId).toBe('sid-restart')
    expect(rows[0]?.text).not.toBe('')
    // Each session reads only its own file.
    expect(readDraftsFromDisk('sid-other', 1_200, 500, home)).toHaveLength(1)
  })

  it('never serves a stale draft to a different anchor signature', () => {
    const cache = createDraftCache()
    cache.store(draft())
    const moved = signatureOf([{ seq: 1, kind: 'user' }, { seq: 6, kind: 'write' }])
    expect(cache.get({
      sessionId: 'sid-restart',
      startSeq: 3,
      endSeq: 8,
      seqsHash: hashSeqs([3, 4, 5, 6, 7, 8]),
      anchorsSignature: moved,
      now: 1_100,
    })).toBeUndefined()
  })
})