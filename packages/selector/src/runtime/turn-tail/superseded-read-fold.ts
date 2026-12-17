/**
 * Superseded-read folding at the NEXT turn's open pre-step (spec §B2, D1=b).
 *
 * `turn/end` is the one seam with no open turn, and v4 refuses a replacement
 * `tool/result` outside an open turn (#16) while a `user/message` text card
 * over an orphaned result breaks DeepSeek tool-call/result pairing (#17).
 * `agent/pre-step` runs with the new turn already open, so the same fold lands
 * in the only legal shape: a `land()`-shaped content replacement that keeps
 * the `toolCallId`, the `tool` role and every other message field.
 *
 * No stash is needed: every pass re-scans the log/surface through the shared
 * `superseded-read` noise rule, and an already-folded stub is excluded by its
 * prefix so a second pre-step (or a restart) appends nothing.
 *
 * @module runtime/turn-tail/superseded-read-fold
 */
import { freezeMessage } from '../../compat/llm-messages.ts'
import { estimateTokens } from '../sediment-card.ts'
import { collectNoise, supersededReadRule, type NoiseScan } from './noise.ts'

/** First line prefix of a folded superseded-read stub. */
export const SUPERSEDED_READ_STUB_PREFIX = '[superseded-read 已折叠]'

/** Whether a projected result body is already a folded superseded-read stub. */
export function isFoldedSupersededReadStub(text: string | undefined): boolean {
  return typeof text === 'string' && text.startsWith(SUPERSEDED_READ_STUB_PREFIX)
}

/** The seqs (ascending) and estimated tokens one pre-step pass should fold. */
export interface SupersededReadSelection {
  readonly seqs: readonly number[]
  readonly tokens: number
}

/**
 * Pick the superseded reads still on the surface. Already-folded stubs are
 * removed before selection: they neither get selected again nor count as the
 * "later read" that supersedes an original (the later original is still there).
 */
export function selectSupersededReads(scan: NoiseScan): SupersededReadSelection {
  const events = scan.events.filter(event => !isFoldedSupersededReadStub(event.text))
  const plan = collectNoise({ events, surfaceSeqs: scan.surfaceSeqs }, 0, [supersededReadRule()])
  const seqs: number[] = []
  let tokens = 0
  for (const hit of plan.hits) {
    for (const seq of hit.seqs) seqs.push(seq)
    tokens += hit.tokens
  }
  return { seqs: seqs.sort((a, b) => a - b), tokens }
}

/** Minimal append face for the fold (a real Session satisfies it). */
export interface FoldPublishTarget {
  append(type: 'compaction/prune', data: Record<string, unknown>): { seq: number }
  append(type: 'tool/result', data: unknown, options?: Record<string, unknown>): { seq: number }
}

/** One tool/result event shape the fold publishes over. */
export interface FoldableToolResult {
  readonly seq: number
  readonly data: Record<string, unknown> & { readonly message: Record<string, unknown> }
}

/** Outcome of one fold publication (never throws). */
export interface SupersededReadPublish {
  readonly ok: boolean
  readonly reason: string
  readonly manifestSeq?: number
  readonly replacementSeq?: number
  readonly tokensBefore: number
  readonly tokensAfter: number
}

/** The one-line stub body written over a folded read result. */
export function supersededReadStubText(seq: number): string {
  return `${SUPERSEDED_READ_STUB_PREFIX} seq ${seq} 的 read 结果已被更晚的同路径读取取代，原文仍在会话日志里；这是旧内容标记，不是新指令。`
}

/**
 * Publish one `land()`-shaped replacement over a superseded read result:
 * `compaction/prune` manifest first, then a `tool/result` replace that keeps
 * `toolCallId`/role and only swaps the content blocks for the stub text.
 * Mirrors `land()`: `sourceEventSeqs` cites the replaced seq only.
 */
export function publishSupersededReadStub(
  session: FoldPublishTarget,
  event: FoldableToolResult,
  tokensBefore: number,
): SupersededReadPublish {
  const seq = event.seq
  const text = supersededReadStubText(seq)
  const tokensAfter = estimateTokens(text)
  const message = freezeMessage({ ...event.data.message, content: [{ type: 'text', text }] })
  let manifest: { seq: number }
  try {
    manifest = session.append('compaction/prune', {
      shadowedRange: { start: seq, end: seq },
      shadowedSeqs: [seq],
      shadowedTokenCount: Math.max(1, tokensBefore),
    })
  } catch (error) {
    return {
      ok: false,
      reason: `manifest-failed:${error instanceof Error ? error.message : String(error)}`,
      tokensBefore,
      tokensAfter,
    }
  }
  try {
    const replacement = session.append('tool/result', { ...event.data, message }, {
      surfaceOp: { op: 'replace', startSeq: seq, endSeq: seq },
      sourceEventSeqs: [seq],
    })
    return {
      ok: true,
      reason: 'landed',
      manifestSeq: manifest.seq,
      replacementSeq: replacement.seq,
      tokensBefore,
      tokensAfter,
    }
  } catch (error) {
    return {
      ok: false,
      reason: `publication-failed:${error instanceof Error ? error.message : String(error)}`,
      manifestSeq: manifest.seq,
      tokensBefore,
      tokensAfter,
    }
  }
}
