import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  SUPERSEDED_READ_STUB_PREFIX,
  isFoldedSupersededReadStub,
  publishSupersededReadStub,
  selectSupersededReads,
  supersededReadStubText,
  type FoldPublishTarget,
} from '../../../src/runtime/turn-tail/superseded-read-fold.ts'
import type { NoiseEvent } from '../../../src/runtime/turn-tail/noise.ts'

function read(seq: number, path: string, text: string): NoiseEvent {
  return { seq, type: 'tool/result', text, toolName: 'read', argsJson: JSON.stringify({ file_path: path }) }
}

interface Recorded {
  readonly type: string
  readonly data: unknown
  readonly options?: Record<string, unknown>
}

function fakeSession(failOn?: string): { appends: Recorded[]; append: FoldPublishTarget['append'] } {
  const appends: Recorded[] = []
  let seq = 50
  return {
    appends,
    append: ((type: string, data: unknown, options?: Record<string, unknown>) => {
      if (failOn === type) throw new Error('disk locked')
      seq += 1
      appends.push({ type, data, ...(options === undefined ? {} : { options }) })
      return { seq }
    }) as FoldPublishTarget['append'],
  }
}

describe('selectSupersededReads', () => {
  it('picks only the older read of a path that a later read on the surface superseded', () => {
    const events: NoiseEvent[] = [
      read(2, 'src/a.ts', 'old '.repeat(400)),
      read(3, 'src/a.ts', 'new '.repeat(400)),
      read(4, 'src/b.ts', 'only '.repeat(400)),
      { seq: 5, type: 'user/message', text: 'hello', source: { kind: 'user' } },
    ]
    const selection = selectSupersededReads({ events, surfaceSeqs: [2, 3, 4, 5] })
    expect(selection.seqs).toEqual([2])
    expect(selection.tokens).toBeGreaterThan(0)
  })

  it('ignores events that are no longer on the surface', () => {
    const events: NoiseEvent[] = [read(2, 'src/a.ts', 'old'), read(3, 'src/a.ts', 'new')]
    expect(selectSupersededReads({ events, surfaceSeqs: [3] }).seqs).toEqual([])
  })

  it('is idempotent: an already-folded stub is neither selected nor treated as a later read', () => {
    const stub: NoiseEvent = {
      seq: 2,
      type: 'tool/result',
      text: supersededReadStubText(2),
      toolName: 'read',
      argsJson: JSON.stringify({ file_path: 'src/a.ts' }),
    }
    const events: NoiseEvent[] = [stub, read(3, 'src/a.ts', 'new '.repeat(400))]
    expect(isFoldedSupersededReadStub(stub.text)).toBe(true)
    expect(selectSupersededReads({ events, surfaceSeqs: [2, 3] }).seqs).toEqual([])
  })
})

describe('publishSupersededReadStub (land()-shaped)', () => {
  const event = {
    seq: 2,
    data: {
      turn: 1,
      message: {
        role: 'tool',
        toolCallId: 'c-old',
        content: [{ type: 'text', text: 'old read '.repeat(500) }],
      },
    },
  }

  it('appends manifest + tool/result replace that keeps toolCallId and role', () => {
    const session = fakeSession()
    const result = publishSupersededReadStub(session, event, 800)
    expect(result.ok).toBe(true)
    expect(result.tokensAfter).toBeLessThan(result.tokensBefore)
    expect(session.appends.map(entry => entry.type)).toEqual(['compaction/prune', 'tool/result'])
    expect(session.appends[0]?.data).toEqual({ shadowedRange: { start: 2, end: 2 }, shadowedSeqs: [2], shadowedTokenCount: 800 })
    const replacement = session.appends[1]
    expect(replacement?.options).toEqual({ surfaceOp: { op: 'replace', startSeq: 2, endSeq: 2 }, sourceEventSeqs: [2] })
    const data = replacement?.data as { turn?: number; message?: { role?: string; toolCallId?: string; content?: Array<{ type: string; text?: string }> } }
    expect(data.turn).toBe(1)
    expect(data.message?.role).toBe('tool')
    expect(data.message?.toolCallId).toBe('c-old')
    expect(data.message?.content?.[0]?.type).toBe('text')
    expect(data.message?.content?.[0]?.text?.startsWith(SUPERSEDED_READ_STUB_PREFIX)).toBe(true)
  })

  it('fails open with a reason code and never throws when the replacement append fails', () => {
    const session = fakeSession('tool/result')
    const result = publishSupersededReadStub(session, event, 800)
    expect(result.ok).toBe(false)
    expect(result.reason).toContain('publication-failed')
    expect(result.manifestSeq).toBeDefined()
  })

  it('fails open when the manifest append fails', () => {
    const session = fakeSession('compaction/prune')
    const result = publishSupersededReadStub(session, event, 800)
    expect(result.ok).toBe(false)
    expect(result.reason).toContain('manifest-failed')
    expect(session.appends).toHaveLength(0)
  })
})

describe('pruner wiring (b)', () => {
  it('turn/end no longer hardcodes supersededRead: true; the fold runs at agent/pre-step', () => {
    const source = readFileSync(fileURLToPath(new URL('../../../src/pruner.ts', import.meta.url)), 'utf8')
    expect(source).not.toContain('supersededRead: true')
    expect(source).toContain('supersededRead: hasOpenTurn(session)')
    expect(source).toContain('this.foldSupersededReads(agent.session)')
  })
})
