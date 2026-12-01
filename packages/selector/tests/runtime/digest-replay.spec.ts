/**
 * Offline replay: 22 synthetic turns through the whole pipeline
 * (ingest → denoise → chunk → fake summarize → store → assemble).
 *
 * The plan's original corpus (`corpus/session-35853aa3.jsonl`) is not part of
 * this checkout, so the replay is generated deterministically at the same scale:
 * 22 turns x 8 messages x ~1KB bodies with one bulk read and one error per turn.
 * The two numbers that matter are asserted: coverage >= 80% of compressible
 * tokens, and the assembled body <= 25% of the source.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { assembleDigests } from '../../src/runtime/digest/assemble.ts'
import { digestTurn } from '../../src/runtime/digest/summarize.ts'
import { DigestStore } from '../../src/runtime/digest/store.ts'
import { digestMessagesTokens, type DigestMessage } from '../../src/runtime/digest/types.ts'
import type { DigestEvent } from '../../src/runtime/digest/ingest.ts'
import { collectTurnMessages } from '../../src/runtime/digest/ingest.ts'

const dirs: string[] = []

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const TURNS = 22
const BODY = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor\n'.repeat(12)

function sessionEvents(): DigestEvent[] {
  const events: DigestEvent[] = []
  let seq = 0
  const push = (type: string, data: unknown): void => {
    events.push({ seq, type, data })
    seq += 1
  }
  for (let turn = 1; turn <= TURNS; turn += 1) {
    push('turn/start', { turn })
    push('user/message', {
      id: `u${String(turn)}`,
      role: 'user',
      content: [{ type: 'text', text: `turn ${String(turn)}: fix bug #${String(turn)} in module.ts ${BODY}` }],
      source: { kind: 'human' },
    })
    push('assistant/message', {
      turn,
      step: 1,
      message: {
        id: `a${String(turn)}`,
        role: 'assistant',
        content: [
          { type: 'text', text: `investigating bug #${String(turn)}` },
          { type: 'tool-call', id: `c${String(turn)}r`, name: 'read', arguments: '{"path":"module.ts"}' },
          { type: 'tool-call', id: `c${String(turn)}b`, name: 'bash', arguments: '{"command":"pnpm test"}' },
        ],
        source: { kind: 'model', provider: 'p', model: 'm' },
      },
    })
    push('tool/call', { turn, step: 1, callId: `c${String(turn)}r`, name: 'read', arguments: '{"path":"module.ts"}' })
    push('tool/result', {
      turn,
      step: 1,
      message: {
        id: `t${String(turn)}r`,
        role: 'tool',
        content: [{ type: 'text', text: BODY.repeat(3) }],
        source: { kind: 'tool', callId: `c${String(turn)}r` },
        toolCallId: `c${String(turn)}r`,
      },
    })
    push('tool/call', { turn, step: 1, callId: `c${String(turn)}b`, name: 'bash', arguments: '{"command":"pnpm test"}' })
    push('tool/result', {
      turn,
      step: 1,
      message: {
        id: `t${String(turn)}b`,
        role: 'tool',
        content: [{ type: 'text', text: `error TS${String(1000 + turn)}: assertion failed at module.ts:${String(turn)}\n${BODY}` }],
        source: { kind: 'tool', callId: `c${String(turn)}b` },
        toolCallId: `c${String(turn)}b`,
        isError: true,
      },
    })
    push('assistant/message', {
      turn,
      step: 1,
      message: {
        id: `a${String(turn)}x`,
        role: 'assistant',
        content: [{ type: 'text', text: `fixed bug #${String(turn)}; tests pass` }],
        source: { kind: 'model', provider: 'p', model: 'm' },
      },
    })
    push('turn/end', { turn, reason: 'submit' })
  }
  return events
}

/** A deterministic stand-in for the auxiliary model: short bullets. */
async function fakeAsk(prompt: { readonly system: string, readonly user: string }): Promise<string> {
  const turnMatch = /part (\d+)/u.exec(prompt.user)
  const part = turnMatch?.[1] ?? '?'
  return `- 处理切片 ${part}: 读 module.ts 并跑 pnpm test\n- 结论: 修复 bug, 测试通过`
}

describe('offline replay (22 turns)', () => {
  it('covers >= 80% and assembles to <= 25% of the source', async () => {
    const events = sessionEvents()
    const dir = mkdtempSync(join(tmpdir(), 'cci-digest-replay-'))
    dirs.push(dir)
    const store = new DigestStore(join(dir, 'digests.jsonl'))

    const all: DigestMessage[] = []
    for (let turn = 1; turn <= TURNS; turn += 1) {
      const messages = collectTurnMessages(events, turn)
      expect(messages.length).toBeGreaterThan(0)
      all.push(...messages)
      const entry = await digestTurn(messages, {
        turn,
        chunkMaxTokens: 3_500,
        concurrency: 2,
        budgetMs: 20_000,
        model: 'fake-aux',
        ask: fakeAsk,
      })
      expect(entry).not.toBeNull()
      if (entry !== null) store.put(entry)
    }

    const input = {
      messages: all.map(message => ({
        id: message.id,
        role: message.role,
        content: [{ type: 'text', text: message.text }],
        source: { kind: 'human' },
      })),
    }
    const sourceTokens = digestMessagesTokens(all)
    const outcome = assembleDigests(input, { store, coverageMin: 0.6 })
    expect(outcome).not.toBeNull()
    if (outcome === null) return
    expect(outcome.coverage).toBeGreaterThanOrEqual(0.8)
    expect(outcome.compressibleOutTokens).toBeLessThanOrEqual(sourceTokens * 0.25)
    // Error text survives the whole pipeline verbatim.
    expect(outcome.text).toContain('error TS1001: assertion failed at module.ts:1')
    expect(outcome.text).toContain(`error TS${String(1000 + TURNS)}: assertion failed`)
    expect(store.stats().active).toBe(TURNS)
  })
})
