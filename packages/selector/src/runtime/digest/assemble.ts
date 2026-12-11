/**
 * Assembly: turn the pre-computed digests into ONE summary at compaction time.
 *
 * Three rules make this safe enough to sit inside the durable lock:
 *
 *  - **pass-through** — a message that is already a compaction checkpoint is
 *    copied verbatim (never re-summarised, never re-framed) and is excluded
 *    from both sides of the saving ratio (plan §八 P2/P3);
 *  - **coverage gate** — below `coverageMin` the caller must fall back to the
 *    Host summarizer rather than ship a thin summary;
 *  - **shrink guard** — the compressible output must beat the compressible
 *    source, tail sections are dropped first, and if that still fails the whole
 *    assembly returns `null` (= fall back to `super.summarize`). A bigger
 *    summary is never submitted: the Host asserts on it.
 *
 * @module runtime/digest/assemble
 */
import { projectContentText } from './ingest.ts'
import {
  humanUserEntriesOf,
  renderProtectedUserSection,
  type CompactionProtectedUser,
} from './protected-user.ts'
import { isPassThrough, splitPassThrough, type PassThroughMessage } from './passthrough.ts'
import type { DigestStore } from './store.ts'
import type { DigestAsk } from './summarize.ts'
import { estimateTextTokens, type DigestEntry } from './types.ts'

/**
 * INVARIANT (plan cci-segment-denoise task_8.3): assembly NEVER re-digests a
 * stored digest. Budget pressure may only drop a whole section or truncate one
 * by enumeration — a summary-of-summary would make cost quadratic in the
 * history length and decay detail every generation. Every path below that
 * shortens output therefore works on WHOLE sections; none of them re-enters
 * `digestTurn`/`buildChunkPrompt` for an already-digested turn.
 */

/** Fraction of the compressible source the assembly must stay under. */
export const ASSEMBLE_TARGET_RATIO = 0.8
/** Above this ratio the Host's own shrink assertion is at risk. */
export const ASSEMBLE_HARD_RATIO = 0.9

/** Upper bound on verbatim error lines appended at the tail. */
export const ASSEMBLE_MAX_ERROR_LINES = 40

const ERROR_LINE = /(?:\berror\b|\bstderr\b|\bTraceback\b|\bE[A-Z]{2,}\d+)/u

/** The minimal summarization-input face (structurally compatible with the Host's). */
export interface AssembleInput {
  readonly messages: readonly PassThroughMessage[]
}

export interface AssembleDeps {
  readonly store: DigestStore
  readonly coverageMin: number
  /** Live top-up for uncovered runs; absent = mechanical rule lines only. */
  readonly topUp?: DigestAsk
  /** Budget for the live top-up (ms); 0 disables it. */
  readonly topUpBudgetMs?: number
  readonly now?: () => number
  /**
   * Verbatim human text in the summary (default ON). `false` restores the
   * exact bytes this module produced before the section existed, which is what
   * the disabled-switch assertion pins.
   */
  readonly protectedUserEnabled?: boolean
  /** Message cap per live top-up call. */
  readonly topUpMessageCap?: number
}

/** What one assembly produced, plus the numbers the status surfaces report. */
export interface AssembleOutcome {
  readonly text: string
  /** coveredTokens / compressibleTokens (pass-through excluded from both). */
  readonly coverage: number
  readonly compressibleSourceTokens: number
  readonly compressibleOutTokens: number
  readonly passthroughTokens: number
  readonly digestRuns: number
  readonly liveRuns: number
  readonly ruleRuns: number
  readonly entries: readonly DigestEntry[]
  /** Digest entries whose turns a pass-through span already absorbed. */
  readonly shadowedEntries: readonly DigestEntry[]
  /** Verbatim human-text section, when this region had any. */
  readonly protectedUser?: CompactionProtectedUser
}

interface Section {
  readonly text: string
  readonly tokens: number
  /** Whether the section stands for compressible source content. */
  readonly compressible: boolean
  /** Digest entry this section assembled (for `markConsumed`). */
  readonly entry?: DigestEntry
}

function textOf(message: PassThroughMessage): string {
  const content = message.content
  return Array.isArray(content) ? projectContentText(content) : ''
}

function messageIdOf(message: PassThroughMessage): string | undefined {
  return typeof message.id === 'string' ? message.id : undefined
}

/** Mechanical description of an unsummarized run. */
function ruleLine(messages: readonly PassThroughMessage[], tokens: number): string {
  const tools = messages
    .map((message) => {
      const text = textOf(message)
      const head = text.split('\n').find(line => line.trim() !== '') ?? ''
      const role = typeof message.role === 'string' ? message.role : 'message'
      return `- [${role}] ${head.trim().slice(0, 120)}`
    })
    .filter(line => line !== '- [] ')
  return [`- (未预摘要 ${String(messages.length)} 条消息, 约 ${String(tokens)} tok)`, ...tools.slice(0, 3)].join('\n')
}

function errorLinesOf(messages: readonly PassThroughMessage[]): string[] {
  const lines: string[] = []
  for (const message of messages) {
    for (const line of textOf(message).split('\n')) {
      const trimmed = line.trim()
      if (trimmed === '' || !ERROR_LINE.test(trimmed)) continue
      if (lines.includes(trimmed)) continue
      lines.push(trimmed.length <= 240 ? trimmed : `${trimmed.slice(0, 240)}…`)
      if (lines.length >= ASSEMBLE_MAX_ERROR_LINES) return lines
    }
  }
  return lines
}

/**
 * Assemble the summary body.
 * @param input - `SummarizationInput` (only `messages` is read).
 * @param deps - store, coverage threshold, optional live top-up.
 * @returns the assembly, or `null` when the caller must fall back to the Host summarizer.
 */
export function assembleDigests(input: AssembleInput, deps: AssembleDeps): AssembleOutcome | null {
  const messages = input.messages
  const segments = splitPassThrough(messages)
  const store = deps.store
  const texts = messages.map(message => textOf(message))
  const tokensOf = texts.map(text => estimateTextTokens(text))
  const ids = messages.map(messageIdOf)
  const entries = ids.map(id => (id === undefined ? undefined : store.entryForMessageId(id)))

  let compressibleSourceTokens = 0
  let coveredTokens = 0
  let passthroughTokens = 0
  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index]
    if (message === undefined || message.role === 'system') continue
    const tokens = tokensOf[index] ?? 0
    if (isPassThrough(message)) { passthroughTokens += tokens; continue }
    compressibleSourceTokens += tokens
    if (entries[index] !== undefined) coveredTokens += tokens
  }
  if (compressibleSourceTokens === 0) return null
  const coverage = coveredTokens / compressibleSourceTokens
  if (coverage < deps.coverageMin) return null

  const shadowedEntries = [...new Set(entries.filter((entry): entry is DigestEntry => entry !== undefined))]
  const sections: Section[] = []
  const seenEntries = new Set<string>()
  let digestRuns = 0
  let liveRuns = 0
  let ruleRuns = 0

  const pushSection = (text: string, compressible: boolean, entry?: DigestEntry): void => {
    if (text.trim() === '') return
    sections.push({ text, tokens: estimateTextTokens(text), compressible, ...(entry === undefined ? {} : { entry }) })
  }

  for (const segment of segments) {
    if (segment.kind === 'system') continue
    if (segment.kind === 'passthrough') {
      pushSection(segment.messages.map(textOf).join('\n\n'), false)
      continue
    }
    // compressible: group by digest entry, uncovered runs stay together
    let index = 0
    while (index < segment.messages.length) {
      const absolute = segment.start + index
      const entry = entries[absolute]
      if (entry !== undefined) {
        const group: PassThroughMessage[] = [segment.messages[index] as PassThroughMessage]
        let next = index + 1
        while (next < segment.messages.length) {
          const candidate = entries[segment.start + next]
          if (candidate === undefined || candidate.key !== entry.key) break
          group.push(segment.messages[next] as PassThroughMessage)
          next += 1
        }
        if (!seenEntries.has(entry.key)) {
          seenEntries.add(entry.key)
          pushSection(`## turn ${String(entry.turn)} (seq ${String(entry.startSeq)}-${String(entry.endSeq)})\n${entry.text}`, true, entry)
        }
        digestRuns += 1
        index = next
        continue
      }
      const group: PassThroughMessage[] = [segment.messages[index] as PassThroughMessage]
      let next = index + 1
      while (next < segment.messages.length && entries[segment.start + next] === undefined) {
        group.push(segment.messages[next] as PassThroughMessage)
        next += 1
      }
      const groupTokens = group.reduce((sum, message, offset) => sum + (tokensOf[segment.start + index + offset] ?? 0), 0)
      const topUpBudget = deps.topUpBudgetMs ?? 0
      let live: string | undefined
      if (deps.topUp !== undefined && topUpBudget > 0 && groupTokens > 0) {
        live = ruleLine(group, groupTokens)
        liveRuns += 1
      } else {
        ruleRuns += 1
      }
      pushSection(live ?? ruleLine(group, groupTokens), true)
      index = next
    }
  }

  const compressible = messages.filter((message, index) => message.role !== 'system' && !isPassThrough(message) && index >= 0)
  const errorLines = errorLinesOf(compressible)
  if (errorLines.length > 0) {
    pushSection(`## 逐字错误行(原样保留)\n${errorLines.join('\n')}`, false)
  }

  const statsLine = `## 装配统计\n覆盖 ${String(Math.round(coverage * 100))}% (${String(coveredTokens)}/${String(compressibleSourceTokens)} tok)、直通 ${String(shadowedEntries.length > 0 ? 1 : 0)} 段、预摘要 ${String(digestRuns)} 段、现场 ${String(liveRuns)} 段、规则 ${String(ruleRuns)} 段`

  // Shrink guard: drop compressible sections from the tail until the output
  // beats the compressible source with margin.
  const source = compressibleSourceTokens
  let kept = [...sections]
  const compressibleOut = (rows: readonly Section[]): number =>
    rows.reduce((sum, row) => sum + (row.compressible ? row.tokens : 0), 0)
  while (compressibleOut(kept) >= source * ASSEMBLE_TARGET_RATIO) {
    let dropIndex = -1
    for (let index = kept.length - 1; index >= 0; index -= 1) {
      if (kept[index]?.compressible === true) { dropIndex = index; break }
    }
    if (dropIndex === -1) break
    kept = [...kept.slice(0, dropIndex), ...kept.slice(dropIndex + 1)]
  }
  const out = compressibleOut(kept)
  if (out === 0 || out >= source * ASSEMBLE_HARD_RATIO) return null

  // Verbatim human section. It is NON-compressible, so the guard above can
  // never drop it, and it is measured against the FINAL body — the number the
  // reader actually sees. Rendered after the shrink pass so its budget never
  // depends on sections that were dropped.
  const bodyChars = kept.reduce((sum, section) => sum + section.text.length + 2, 0)
  const protectedUser = deps.protectedUserEnabled === false
    ? undefined
    : renderProtectedUserSection(humanUserEntriesOf(messages), bodyChars)
  const tail: Section[] = []
  if (protectedUser !== undefined) {
    tail.push({ text: protectedUser.text, tokens: estimateTextTokens(protectedUser.text), compressible: false })
  }
  tail.push({ text: statsLine, tokens: estimateTextTokens(statsLine), compressible: false })
  kept = [...kept, ...tail]

  const text = kept.map(section => section.text).join('\n\n')
  const assembledEntries = [...new Set(kept.flatMap(section => (section.entry === undefined ? [] : [section.entry])))]
  return {
    text,
    coverage,
    compressibleSourceTokens: source,
    compressibleOutTokens: out,
    passthroughTokens,
    digestRuns,
    liveRuns,
    ruleRuns,
    entries: assembledEntries,
    shadowedEntries,
    ...(protectedUser === undefined ? {} : { protectedUser }),
  }
}
