/**
 * Digest pre-processing: mask noise tool-result bodies before chunking.
 *
 * Two invariants drive every rule here:
 *  1. the message COUNT never changes — a digest must stay aligned with the
 *     turn's id set (the cache key), so masking replaces a body, never drops a
 *     message;
 *  2. a failed / erroring result is NEVER masked. Error text is the highest
 *     value material in a session and is preserved verbatim (`isError`, or a
 *     body whose lines carry `error` / `stderr`).
 *
 * @module runtime/digest/denoise
 */
import { classifyToolResult } from '../turn-tail/noise.ts'
import type { DigestMessage } from './types.ts'

const ERROR_LINE = /(?:\berror\b|\bstderr\b|\bTraceback\b|\bE[A-Z]{2,}\d+)/u

/** Whether a body carries an error signal that must survive verbatim. */
export function hasErrorSignal(message: DigestMessage): boolean {
  if (message.isError === true) return true
  return ERROR_LINE.test(message.text)
}

/** The masking line that replaces a noise body. */
export function noiseLocator(message: DigestMessage, lines: number): string {
  const tool = message.toolName ?? 'tool'
  const path = message.path === undefined ? '' : ` ${message.path}`
  return `[noise: ${tool}${path} ±${String(lines)} 行]`
}

/**
 * Replace noise tool-result bodies with a locator line.
 *
 * A read-family result is noise when a later message of the same turn reads the
 * same path (superseded) or when its body exceeds the bulk threshold. The last
 * read of a path and every erroring result stay verbatim.
 * @param messages - one turn's messages in surface order.
 * @param options - bulk threshold override (tests).
 * @returns the SAME array reference when nothing is masked, else a new array
 * with identical length and order.
 */
export function denoiseMessages(
  messages: readonly DigestMessage[],
  options: { readonly bulkTokens?: number } = {},
): readonly DigestMessage[] {
  const laterPaths: string[][] = messages.map(() => [])
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (message === undefined) continue
    const paths: string[] = []
    for (let later = index + 1; later < messages.length; later += 1) {
      const next = messages[later]
      if (next === undefined || next.role !== 'tool' || next.path === undefined) continue
      paths.push(next.path)
    }
    laterPaths[index] = paths
  }
  let changed = false
  const out = messages.map((message, index) => {
    if (message.role !== 'tool') return message
    if (hasErrorSignal(message)) return message
    const superseded = message.path !== undefined && (laterPaths[index] ?? []).includes(message.path)
    const verdict = classifyToolResult(message.toolName ?? '', message.text, {
      superseded,
      ...(options.bulkTokens === undefined ? {} : { bulkTokens: options.bulkTokens }),
      ...(message.path === undefined ? {} : { path: message.path }),
    })
    if (!verdict.noise) return message
    changed = true
    return { ...message, text: noiseLocator(message, verdict.lines) }
  })
  // Zero-copy: an untouched turn hands back the very same array.
  return changed ? out : messages
}
