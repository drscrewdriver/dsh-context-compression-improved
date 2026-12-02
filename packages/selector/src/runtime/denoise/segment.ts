/**
 * Segment builder: cut ONE turn into denoising units and split each unit into
 * the two halves the contract needs (plan cci-segment-denoise Phase 1/8).
 *
 *   literal  paths / commands / error lines / exit codes / seqs — never sent to
 *            the model, only listed so the prompt can demand them verbatim and
 *            so `validate.ts` can check the product deterministically;
 *   body     the narrative material that IS sent.
 *
 * Cutting rules, highest priority first (spec §切分):
 *   1. turn boundary — one turn, never merged with a neighbour;
 *   2. atomic-unit boundary — a tool call is never separated from its results;
 *   3. oversize units are split BY LINE at a bracket/indent depth boundary,
 *      never with an overlap window, never inside a JSON object or a stack;
 *   4. when even that is impossible the unit degrades to a mechanical line.
 *
 * @module runtime/denoise/segment
 */
import { atomicUnits, type AtomicUnit } from '../digest/chunk.ts'
import { dedupeSameTurn } from '../digest/denoise.ts'
import { estimateTextTokens, type DigestMessage } from '../digest/types.ts'
import { pathFromArgs } from '../turn-tail/delta.ts'

/** One denoising unit. */
export interface TurnSegment {
  /** Stable identity: `hash(messageIds + literal-set + promptVersion)`. */
  readonly key: string
  readonly turn: number
  /** Position of the unit inside the turn (ordering + merge). */
  readonly unitIndex: number
  readonly messageIds: readonly string[]
  readonly startSeq: number
  readonly endSeq: number
  /** Must-keep-verbatim tokens; NEVER part of `body`. */
  readonly literal: readonly string[]
  /** Narrative material sent to the model. */
  readonly body: string
  /** Meter of `body` (same estimator the rest of the plugin uses). */
  readonly tokens: number
  /** True when the unit could not be cut under budget (mechanical fallback). */
  readonly degraded: boolean
}

/** Prompt revision participating in the segment key (bump = new segments). */
export const DENOISE_PROMPT_VERSION = 2

/** Tokens above which a single unit is split by line. */
export const DENOISE_SPLIT_TOKENS = 8_000

const ERROR_LINE = /(?:\[exit code:\s*(?!0\b)-?\d+\s*\]|\[Command finished with exit code\s+(?!0\b)-?\d+\]|\bexit_code=\s*(?!0\b)-?\d+|\b(?:error|stderr|Traceback|Exception|fatal|panic|failed|failure|throw(?:s|n)?)\b|\bE[A-Z]{2,}\d+|\bat\s+\d+(?::\d+)?\b)/iu
const PATH_LINE = /(?:[A-Za-z]:[\\/][^\s'"]{3,}|(?:^|[\s'"`(])(?:[\w.@-]+[\\/]){1,}[\w.@-]+\.\w{1,8}\b)/gu
const COMMAND_LINE = /^\s*[$>]\s+\S+/
/**
 * Longest line from which a path is still treated as a must-keep literal. A
 * path inside a 400-char log line is incidental; a path in a short line is a
 * reference the product is expected to carry.
 */
const PATH_LINE_MAX_CHARS = 240
/**
 * Ceiling on literal tokens per segment. It must not exceed the prompt's fact
 * budget (8 lines): asking for 17 verbatim tokens in an 8-line answer is a
 * contract the model cannot satisfy, and it degraded EVERY big read on the real
 * endpoint (measured: 9 of 17 paths missing). Errors and commands sort first,
 * so the cap never drops one of them.
 */
const MAX_LITERAL_PER_SEGMENT = 8
const SEQ_POINTER = /session:\/\/[^\s]+\/event\/\d+/gu

/** Deterministic, order-independent key for one unit's identity. */
export function segmentKey(messageIds: readonly string[], literal: readonly string[], version = DENOISE_PROMPT_VERSION): string {
  const literalSet = [...new Set(literal)].sort().join('\u0000')
  return `dv${String(version)}:${messageIds.join(',')}:${estimateTextTokens(literalSet).toString(36)}:${String(literalSet.length)}`
}

/** Extract the verbatim tokens of one text blob (paths, commands, errors, seqs). */
export function splitLiteral(text: string): { literal: string[], body: string } {
  if (text === '') return { literal: [], body: '' }
  const literal: string[] = []
  const bodyLines: string[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (line === '') continue
    const isError = ERROR_LINE.test(line)
    const isCommand = COMMAND_LINE.test(line)
    // A seq pointer is a locator: the model must never see it (it would only
    // paraphrase it), so a line carrying one is literal-only as well.
    const pointers = line.match(SEQ_POINTER) ?? []
    if (isError || isCommand || pointers.length > 0) {
      literal.push(line)
      for (const pointer of pointers) literal.push(pointer)
      continue
    }
    // Paths are literal only on a line that actually POINTS at one. A path
    // buried inside a long log line is noise: demanding it verbatim made the
    // model fail validation on every big read (measured: a 1.8k-token log body
    // yielded 17 paths, the product never carried them, the segment degraded).
    if (line.length <= PATH_LINE_MAX_CHARS) {
      for (const match of line.match(PATH_LINE) ?? []) {
        const path = match.trim().replace(/^[\s'"`(]+/u, '').replace(/[\s'"`)]+$/u, '')
        if (path !== '') literal.push(path)
      }
    }
    bodyLines.push(line)
  }
  // Error/command lines are literal-only: they must never reach the model.
  // Error and command lines sort first so a cap never drops one of them.
  const unique = [...new Set(literal)]
  const errors = unique.filter(token => ERROR_LINE.test(token) || COMMAND_LINE.test(token))
  const rest = unique.filter(token => !errors.includes(token))
  return {
    literal: [...errors, ...rest].slice(0, MAX_LITERAL_PER_SEGMENT),
    body: bodyLines.join('\n'),
  }
}

/**
 * Render one unit's narrative material (roles kept, so the model sees turn
 * shape). A reasoning-role message is trimmed to its budget: the scratchpad is
 * the first thing worth cutting, and it never disappears silently — the marker
 * says it was trimmed.
 */
function unitBody(unit: AtomicUnit, reasoningTokens: number): string {
  return unit.messages
    .map((message) => {
      const label = `[${message.role}${message.toolName === undefined ? '' : `:${message.toolName}`}]`
      const parts = [`${label} ${message.text}`]
      if (message.reasoning !== undefined && message.reasoning.trim() !== '') {
        parts.push(`[reasoning] ${trimReasoning(message.reasoning, reasoningTokens)}`)
      }
      return parts.join('\n')
    })
    .join('\n')
}

/** Split one oversize body by LINE at a depth boundary; never overlapping. */
export function splitOversizeUnit(unit: AtomicUnit, maxTokens: number): AtomicUnit[] | null {
  if (maxTokens <= 0) return null
  if (unit.tokens <= maxTokens) return [unit]
  const messages = unit.messages
  if (messages.length !== 1) {
    // Multi-message units stay atomic: cutting them would separate a call from
    // its result, which the pairing rule forbids.
    return null
  }
  const only = messages[0]
  if (only === undefined) return null
  const lines = only.text.split('\n')
  const pieces: string[][] = []
  let current: string[] = []
  let depth = 0
  let tokens = 0
  for (const line of lines) {
    const opens = (line.match(/[\{\[\(]/gu) ?? []).length
    const closes = (line.match(/[\}\])]/gu) ?? []).length
    const lineTokens = estimateTextTokens(line)
    const atBoundary = depth === 0
    if (current.length > 0 && atBoundary && tokens + lineTokens > maxTokens) {
      pieces.push(current)
      current = []
      tokens = 0
    }
    current.push(line)
    tokens += lineTokens
    depth += opens - closes
    if (depth < 0) depth = 0
  }
  if (current.length > 0) pieces.push(current)
  if (pieces.length <= 1) return null
  return pieces.map(piece => ({
    messages: [{ ...only, text: piece.join('\n') }],
    tokens: estimateTextTokens(piece.join('\n')),
  }))
}

/**
 * Build this turn's segments.
 * @param messages - one turn in surface order (already ingested/denoised).
 * @param turn - the turn number the segments belong to.
 * @param options - split budget and segment ceiling.
 * @returns segments in (turn, unitIndex) order; empty when there is nothing to do.
 */
export function buildSegments(
  messages: readonly DigestMessage[],
  turn: number,
  options: {
    readonly maxTokens?: number
    readonly maxSegments?: number
    /** Reasoning budget per unit (0 = drop reasoning entirely; default 2000). */
    readonly reasoningTokens?: number
  } = {},
): TurnSegment[] {
  if (messages.length === 0) return []
  // Same-turn duplicate reads are ONE fact: fold them BEFORE cutting, so a
  // segment never pays for bytes the turn already sent (task_8.6). The message
  // count is unchanged, so every downstream key stays stable and the folded
  // seqs stay retrievable from the session log.
  const deduped = dedupeSameTurn(messages)
  const maxTokens = Math.max(1, options.maxTokens ?? DENOISE_SPLIT_TOKENS)
  const maxSegments = Math.max(1, options.maxSegments ?? 12)
  const out: TurnSegment[] = []
  let unitIndex = 0
  for (const unit of atomicUnits(deduped)) {
    const pieces = splitOversizeUnit(unit, maxTokens) ?? [unit]
    for (const piece of pieces) {
      const messageIds = piece.messages.map(message => message.id)
      const raw = unitBody(piece, options.reasoningTokens ?? 2_000)
      const { literal, body } = splitLiteral(raw)
      const startSeq = piece.messages[0]?.seq ?? 0
      const endSeq = piece.messages[piece.messages.length - 1]?.seq ?? startSeq
      out.push({
        key: segmentKey(messageIds, literal),
        turn,
        unitIndex,
        messageIds,
        startSeq,
        endSeq,
        literal,
        body,
        tokens: estimateTextTokens(body),
        degraded: body.trim() === '',
      })
      unitIndex += 1
      if (out.length >= maxSegments) return out
    }
  }
  return out
}

/** Mechanical fallback line for one segment (model unavailable / validation failed). */
export function ruleLineForSegment(segment: TurnSegment): string {
  const parts: string[] = []
  for (const token of segment.literal.slice(0, 6)) parts.push(`- ${token}`)
  if (parts.length === 0) {
    const head = segment.body.split('\n').find(line => line.trim() !== '') ?? ''
    parts.push(`- ${head.trim().slice(0, 120) || '(空切片)'}`)
  }
  return parts.join('\n')
}

/**
 * Marker appended when reasoning was trimmed to the budget (task_8.10). The
 * name is part of the contract: a downstream reader must be able to tell a
 * budgeted scratchpad from a model that simply had nothing to say.
 */
export const REASONING_TRIMMED = '[reasoning-trimmed]'

/**
 * Trim reasoning material to a token budget (plan cci-segment-denoise
 * task_8.10). Reasoning is the model's scratchpad: it carries real decisions but
 * is the first thing to cut. Over budget, the first sentence and the LAST line
 * (the conclusion) survive and the rest is marked `...[trimmed]`.
 * @param text - the reasoning body.
 * @param maxTokens - budget (0 = drop it entirely).
 * @returns the (possibly trimmed) text.
 */
export function trimReasoning(text: string, maxTokens: number): string {
  if (text.trim() === '') return ''
  if (maxTokens <= 0) return REASONING_TRIMMED
  if (estimateTextTokens(text) <= maxTokens) return text
  const lines = text.split('\n').map(line => line.trim()).filter(line => line !== '')
  if (lines.length === 0) return REASONING_TRIMMED
  const head = lines[0] ?? ''
  const tail = lines.length > 1 ? lines[lines.length - 1] ?? '' : ''
  const kept = tail === '' || tail === head ? head : `${head}\n${tail}`
  return `${kept}\n${REASONING_TRIMMED}`
}

/** Read the target path of one message's call (re-exported for tests). */
export { pathFromArgs }
