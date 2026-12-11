/**
 * Verbatim human text inside the COMPACTION summary.
 *
 * The turn-tail card (R2) protects user speech per turn, but a full compaction
 * rewrites the WHOLE region: without this section a user's instruction decays
 * into one digest line, which is exactly the failure the card fixed — one
 * level lower. Two entry points land here and share one renderer:
 *
 *  - `assembleDigests` — the `sediment.digestEnabled` switch that replaces the
 *    Host's `compaction-basic` summarizer with digest assembly;
 *  - `ImprovedCompactionEngine.summarizeForceLive` — the manual full pass
 *    (`/ctx-compact now`).
 *
 * The section is NON-compressible, so the assembly's shrink guard can never
 * drop it, and it reuses the card's heading, line format, redaction and
 * truncation windows — a reader sees one contract on both surfaces.
 *
 * @module runtime/digest/protected-user
 */
import {
  PROTECTED_USER_HEADING,
  PROTECTED_USER_MAX_CHARS,
  protectedUserSection,
  type ProtectedUserEntry,
} from '../turn-tail/card.ts'
import { isHumanUserSource } from '../turn-tail/human-source.ts'
import type { PassThroughMessage } from './passthrough.ts'

/**
 * Share of the summarized body the verbatim section may use. Higher than the
 * card's 5%: a compaction summary stands in for the ENTIRE history, and a
 * user's own words are the least reconstructible part of it.
 */
export const COMPACTION_PROTECTED_PCT = 0.1

/** Hard ceiling for the section, shared with the card. */
export const COMPACTION_PROTECTED_MAX_CHARS = PROTECTED_USER_MAX_CHARS

/**
 * Section budget: `min(4000, max(120, ceil(base × 10%)))`.
 * @param baseChars - characters of the summary WITHOUT this section.
 */
export function compactionProtectedBudget(baseChars: number): number {
  return Math.min(COMPACTION_PROTECTED_MAX_CHARS, Math.max(120, Math.ceil(baseChars * COMPACTION_PROTECTED_PCT)))
}

/** One rendered section plus the facts the status surfaces report. */
export interface CompactionProtectedUser {
  readonly text: string
  readonly kept: number
  readonly budget: number
  readonly indexTruncated: boolean
  readonly entries: number
}

/**
 * Every real user message of one summarization input, in surface order.
 * @param messages - `SummarizationInput.messages` (or any digest message list).
 * @returns one entry per human message; empty when the region has none.
 */
export function humanUserEntriesOf(messages: readonly PassThroughMessage[]): ProtectedUserEntry[] {
  const entries: ProtectedUserEntry[] = []
  for (const message of messages) {
    if (message.role !== 'user') continue
    if (!isHumanUserSource(message.source as { kind?: unknown, rpcId?: unknown } | undefined)) continue
    const content = message.content
    const text = Array.isArray(content)
      ? content
        .map((block) => {
          const record = block as { type?: unknown, text?: unknown }
          return record.type === 'text' && typeof record.text === 'string' ? record.text : ''
        })
        .filter(part => part !== '')
        .join(String.fromCharCode(10))
      : ''
    if (text.trim() === '') continue
    entries.push({ seq: typeof (message as { seq?: unknown }).seq === 'number' ? (message as { seq: number }).seq : entries.length + 1, text })
  }
  return entries
}

/**
 * Render the verbatim section for a compacted region.
 * @param entries - human messages selected by {@link humanUserEntriesOf}.
 * @param baseChars - characters of the summary WITHOUT this section.
 * @returns the section, or `undefined` when there is nothing to protect.
 */
export function renderProtectedUserSection(
  entries: readonly ProtectedUserEntry[],
  baseChars: number,
): CompactionProtectedUser | undefined {
  if (entries.length === 0) return undefined
  const rendered = protectedUserSection(entries, baseChars, compactionProtectedBudget(baseChars))
  if (rendered.lines.length === 0) return undefined
  return {
    text: [PROTECTED_USER_HEADING, ...rendered.lines].join(String.fromCharCode(10)),
    kept: rendered.kept,
    budget: rendered.budget,
    indexTruncated: rendered.indexTruncated,
    entries: entries.length,
  }
}
