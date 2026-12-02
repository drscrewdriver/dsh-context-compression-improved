/**
 * Denoise prompts (plan cci-segment-denoise Phase 2, contract v2).
 *
 * Two hard rules drive the shape:
 *  1. the literal list is PER SEGMENT, never the whole turn's — that keeps the
 *     prompt small and lets a validation failure point at one segment;
 *  2. the model must answer in exactly two sections. The one-shot "2-3 bullets"
 *     v1 prompt let narrative eat the paths (measured: path coverage 0/18 and
 *     0/23); splitting 逐字事实 from 结论 lifted it to 4/18 and 6/23 while
 *     retained grew 100→190 tok, i.e. the extra tokens were all hard facts.
 *
 * @module runtime/denoise/prompt
 */
import type { TurnSegment } from './segment.ts'

/** Section headings the product MUST carry (deterministic check in validate). */
export const FACTS_HEADING = '【事实】'
export const CONCLUSIONS_HEADING = '【结论】'

/** The v2 system prompt. Changing it requires bumping DENOISE_PROMPT_VERSION. */
export const DENOISE_SYSTEM = [
  '你是编码代理会话的压缩器。材料是本轮新增内容。输出两段，不要别的内容：',
  `${FACTS_HEADING}每行一条，最多 8 行，以 - 开头。必须逐字保留材料里出现的文件路径（含盘符）、`,
  '命令、错误码/错误串、关键标识符；只写材料里确实出现的，不推测。',
  `${CONCLUSIONS_HEADING}最多 3 行，以 - 开头。写本轮确定下来的决定/事实/下一步。没有就写 - （无）。`,
  '禁止复述材料原文段落，禁止客套，禁止编造路径或数字。',
  // task_5b.3: a negative result ("0 matches", "not found", "no output") is the
  // most valuable fact in a session and the easiest one for a model to drop.
  '材料里出现否定性事实（0 命中、未找到、不存在、命令无输出）时必须写进【事实】，不得省略。',
].join('\n')

/** One prompt pair. */
export interface DenoisePrompt {
  readonly system: string
  readonly user: string
}

/**
 * Build one segment's prompt.
 * @param segment - the segment being denoised.
 * @param upcoming - optional progress-board expectations ('' keeps the section out).
 * @returns the system/user pair; the user body never contains a literal line.
 */
export function buildDenoisePrompt(segment: TurnSegment, upcoming?: string): DenoisePrompt {
  const sections: string[] = []
  const literals = segment.literal.filter(token => token.trim() !== '')
  if (literals.length > 0) {
    sections.push(`Must keep verbatim:\n${literals.map(token => `- ${token}`).join('\n')}`)
  }
  const expectation = upcoming?.trim() ?? ''
  if (expectation !== '') sections.push(`Expected next (progress board, do not summarize):\n${expectation}`)
  sections.push(`Material:\n${segment.body}`)
  return { system: DENOISE_SYSTEM, user: sections.join('\n\n') }
}
