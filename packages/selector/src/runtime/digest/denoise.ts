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
import { isReadToolName } from '../triage/masks.ts'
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

/**
 * Same-turn content dedupe (plan cci-segment-denoise task_8.6).
 *
 * A turn that reads the same file three times sends the SAME bytes three times;
 * only the newest copy is worth paying for. The rule is deliberately narrow:
 *
 *  - only read-family results qualify (a repeated `exec` may have a different
 *    side effect, so it is never folded here);
 *  - the key is `(toolName, path, contentHash)`, so two DIFFERENT bodies of the
 *    same path are both kept (the file changed between reads — that is a fact);
 *  - the newest occurrence wins and older ones become a locator line, so the
 *    message COUNT is unchanged: the digest key is the turn's id set and must
 *    stay stable across boundaries, and the original stays retrievable by seq.
 *
 * @param messages - one turn's messages in surface order.
 * @returns the same-length array with older duplicates masked.
 */
export function dedupeSameTurn(messages: readonly DigestMessage[]): readonly DigestMessage[] {
  const newestByKey = new Map<string, number>()
  const keys: Array<string | undefined> = messages.map((message, index) => {
    if (message.role !== 'tool') return undefined
    const toolName = message.toolName ?? ''
    if (!isReadToolName(toolName)) return undefined
    const key = toolName + '\u0000' + (message.path ?? '') + '\u0000' + String(hashBody(message.text))
    newestByKey.set(key, index)
    return key
  })
  let changed = false
  const out = messages.map((message, index) => {
    const key = keys[index]
    if (key === undefined || newestByKey.get(key) === index) return message
    changed = true
    const where = message.path === undefined ? '' : ` ${message.path}`
    return {
      ...message,
      text: `[dedupe: ${message.toolName ?? 'tool'}${where} 同 turn 重复，seq ${String(message.seq)} 可检索]`,
    }
  })
  return changed ? out : messages
}

/** FNV-1a over the body: cheap, stable, no crypto import at this seam. */
function hashBody(text: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash
}
