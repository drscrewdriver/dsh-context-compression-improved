/**
 * Per-turn digest production: chunk, ask the auxiliary model, store.
 *
 * Cost discipline (plan §三.4): at most `concurrency` calls in flight, one
 * per-chunk timeout of {@link DIGEST_CHUNK_TIMEOUT_MS}, and a whole-turn budget
 * of `budgetMs`. A chunk that fails, times out, or is over budget degrades to
 * a MECHANICAL rule line — a digest always exists, and error text is never lost.
 *
 * @module runtime/digest/summarize
 */
import { chunkTurnMessages, DIGEST_MAX_CHUNKS, type DigestChunk } from './chunk.ts'
import { denoiseMessages } from './denoise.ts'
import { digestKey, DIGEST_VERSION, digestMessagesTokens, estimateTextTokens, type DigestEntry, type DigestMessage } from './types.ts'

/** One auxiliary call. Never throws: resolves `undefined` on any failure. */
export type DigestAsk = (
  prompt: { readonly system: string, readonly user: string },
  signal: AbortSignal,
) => Promise<string | undefined>

/** Options for one turn digest. */
export interface DigestTurnOptions {
  readonly turn: number
  readonly chunkMaxTokens: number
  readonly concurrency: number
  readonly budgetMs: number
  readonly model: string
  /** Absent = no digest path is configured (no entry is produced). */
  readonly ask?: DigestAsk
  readonly now?: () => number
  readonly maxChunks?: number
  readonly chunkTimeoutMs?: number
  readonly version?: number
}

/** Per-chunk timeout (plan §三.4). */
export const DIGEST_CHUNK_TIMEOUT_MS = 12_000

/** Output budget per chunk prompt (plan §三, ≤300 tok Chinese bullets). */
export const DIGEST_CHUNK_MAX_OUTPUT_TOKENS = 300

const DIGEST_SYSTEM = 'You summarize one slice of a coding-agent session turn so a later compaction can reassemble it. '
  + 'Output 2-4 short Chinese bullets: what was attempted, what was concluded, what remains open. '
  + 'Preserve exact file paths, tool names, error codes and identifiers verbatim. '
  + 'Never invent facts, never restate the surrounding context lines, output only the bullets.'

function firstLine(text: string, max = 120): string {
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (trimmed !== '') return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max)}…`
  }
  return ''
}

/** Mechanical rule line for a chunk that never reached the model. */
export function ruleLineForChunk(chunk: DigestChunk): string {
  const parts: string[] = []
  for (const message of chunk.messages) {
    if (message.role === 'tool') {
      const tool = message.toolName ?? 'tool'
      const path = message.path === undefined ? '' : ` ${message.path}`
      const lines = message.text === '' ? 0 : message.text.split('\n').length
      const head = firstLine(message.text)
      parts.push(`- ${tool}${path} ±${String(lines)} 行${head === '' ? '' : `: ${head}`}`)
      continue
    }
    const head = firstLine(message.text)
    if (head === '') continue
    parts.push(`- [${message.role}] ${head}`)
  }
  if (parts.length === 0) return '- (空切片)'
  return parts.join('\n')
}

function neighbourLines(messages: readonly DigestMessage[], chunk: DigestChunk): { before: string, after: string } {
  const first = chunk.messages[0]
  const last = chunk.messages[chunk.messages.length - 1]
  const indexOf = (message: DigestMessage | undefined): number =>
    message === undefined ? -1 : messages.findIndex(candidate => candidate.id === message.id)
  const beforeIndex = indexOf(first)
  const afterIndex = indexOf(last)
  const before = beforeIndex > 0 ? messages[beforeIndex - 1] : undefined
  const after = afterIndex >= 0 && afterIndex + 1 < messages.length ? messages[afterIndex + 1] : undefined
  return {
    before: before === undefined ? '' : `[${before.role}] ${firstLine(before.text, 160)}`,
    after: after === undefined ? '' : `[${after.role}] ${firstLine(after.text, 160)}`,
  }
}

/** Build one chunk prompt, with one message of connective context on each side. */
export function buildChunkPrompt(
  messages: readonly DigestMessage[],
  chunk: DigestChunk,
): { system: string, user: string } {
  const { before, after } = neighbourLines(messages, chunk)
  const material = chunk.messages
    .map(message => `[${message.role}${message.toolName === undefined ? '' : `:${message.toolName}`}] ${message.text}`)
    .join('\n')
  const user = [
    before === '' ? undefined : `Preceding context (do not summarize): ${before}`,
    `Material to summarize (part ${String(chunk.index + 1)} of this turn):\n${material}`,
    after === '' ? undefined : `Following context (do not summarize): ${after}`,
  ].filter((line): line is string => line !== undefined).join('\n\n')
  return { system: DIGEST_SYSTEM, user }
}

async function askWithTimeout(
  ask: DigestAsk,
  prompt: { system: string, user: string },
  timeoutMs: number,
  signal: AbortSignal | undefined,
): Promise<string | undefined> {
  const timeout = AbortSignal.timeout(timeoutMs)
  const combined = signal === undefined
    ? timeout
    : typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, timeout]) : timeout
  try {
    const text = await ask(prompt, combined)
    if (typeof text !== 'string' || text.trim() === '') return undefined
    return text.trim()
  } catch {
    return undefined
  }
}

/** Run the per-chunk calls with a bounded pool. */
async function summarizeChunks(
  messages: readonly DigestMessage[],
  chunks: readonly DigestChunk[],
  options: DigestTurnOptions,
  ask: DigestAsk,
  signal: AbortSignal | undefined,
): Promise<{ texts: string[], failed: number }> {
  const texts: string[] = chunks.map(() => '')
  let failed = 0
  let cursor = 0
  const deadline = (options.now ?? Date.now)() + Math.max(0, options.budgetMs)
  const worker = async (): Promise<void> => {
    for (;;) {
      const index = cursor
      cursor += 1
      const chunk = chunks[index]
      if (chunk === undefined) return
      const remaining = deadline - (options.now ?? Date.now)()
      if (signal?.aborted === true || remaining <= 0) {
        texts[index] = ruleLineForChunk(chunk)
        failed += 1
        continue
      }
      const timeoutMs = Math.min(remaining, options.chunkTimeoutMs ?? DIGEST_CHUNK_TIMEOUT_MS)
      const text = await askWithTimeout(ask, buildChunkPrompt(messages, chunk), timeoutMs, signal)
      if (text === undefined) {
        texts[index] = ruleLineForChunk(chunk)
        failed += 1
      } else {
        texts[index] = text
      }
    }
  }
  const pool = Math.max(1, Math.min(options.concurrency, chunks.length))
  await Promise.all(Array.from({ length: pool }, () => worker()))
  return { texts, failed }
}

/**
 * Produce one turn digest.
 * @param messages - the turn's messages in surface order.
 * @param options - budgets, model identity, and the auxiliary call.
 * @param signal - session-scoped cancellation.
 * @returns the stored-ready entry, or `null` when no digest path is configured.
 */
export async function digestTurn(
  messages: readonly DigestMessage[],
  options: DigestTurnOptions,
  signal?: AbortSignal,
): Promise<DigestEntry | null> {
  const ask = options.ask
  if (ask === undefined) return null
  if (messages.length === 0) return null
  const denoised = denoiseMessages(messages)
  const chunks = chunkTurnMessages(denoised, {
    maxTokens: options.chunkMaxTokens,
    maxChunks: options.maxChunks ?? DIGEST_MAX_CHUNKS,
  })
  if (chunks.length === 0) return null
  const { texts, failed } = await summarizeChunks(denoised, chunks, options, ask, signal)
  const text = texts.filter(entry => entry !== '').join('\n\n').trim()
  if (text === '') return null
  const messageIds = messages.map(message => message.id)
  const startSeq = messages[0]?.seq ?? 0
  const endSeq = messages[messages.length - 1]?.seq ?? 0
  return {
    key: digestKey(messageIds, options.version ?? DIGEST_VERSION),
    turn: options.turn,
    messageIds,
    text,
    tokens: estimateTextTokens(text),
    model: options.model,
    version: options.version ?? DIGEST_VERSION,
    createdAt: (options.now ?? Date.now)(),
    startSeq,
    endSeq,
    ...(failed === 0 ? {} : { failedChunks: failed }),
  }
}

/** Meter of a would-be digest input (status surfaces and tests). */
export function digestInputTokens(messages: readonly DigestMessage[]): number {
  return digestMessagesTokens(denoiseMessages(messages))
}
