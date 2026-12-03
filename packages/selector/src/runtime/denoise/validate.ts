/**
 * Deterministic validation of a denoised segment (plan cci-segment-denoise
 * Phase 1/2). The model's answer is only accepted when:
 *
 *  1. both `【事实】` and `【结论】` sections are present, and
 *  2. every literal token of THAT segment appears verbatim in the facts block.
 *
 * A miss is never repaired by a retry loop: the segment falls back to its
 * mechanical rule line, so the card can never lose a path or an error string.
 *
 * @module runtime/denoise/validate
 */
import { CONCLUSIONS_HEADING, FACTS_HEADING } from './prompt.ts'

/** Result of the section split. */
export interface Sections {
  readonly ok: boolean
  readonly facts: string
  readonly conclusions: string
  readonly missing: readonly string[]
}

/** Split the model's answer into the two contract sections. */
export function parseSections(text: string): Sections {
  const factsIndex = text.indexOf(FACTS_HEADING)
  const conclusionsIndex = text.indexOf(CONCLUSIONS_HEADING)
  if (factsIndex < 0 || conclusionsIndex < 0) {
    return {
      ok: false,
      facts: '',
      conclusions: '',
      missing: [
        ...(factsIndex < 0 ? [FACTS_HEADING] : []),
        ...(conclusionsIndex < 0 ? [CONCLUSIONS_HEADING] : []),
      ],
    }
  }
  const factsEnd = conclusionsIndex > factsIndex ? conclusionsIndex : text.length
  const facts = text.slice(factsIndex + FACTS_HEADING.length, factsEnd).trim()
  const conclusions = conclusionsIndex > factsIndex
    ? text.slice(conclusionsIndex + CONCLUSIONS_HEADING.length).trim()
    : ''
  if (facts === '') return { ok: false, facts, conclusions, missing: [FACTS_HEADING] }
  return { ok: true, facts, conclusions, missing: [] }
}

/** Normalise one token for the containment check (trim only, case sensitive). */
function normalise(token: string): string {
  return token.trim()
}

/**
 * Check that every literal token survives verbatim.
 * @param text - the model's facts block (or the whole answer).
 * @param literal - the segment's must-keep tokens.
 * @returns ok plus the missing tokens (deduped, in input order).
 */
export function validateLiteral(
  text: string,
  literal: readonly string[],
): { ok: boolean, missing: string[] } {
  const haystack = text
  const missing: string[] = []
  const seen = new Set<string>()
  for (const raw of literal) {
    const token = normalise(raw)
    if (token === '' || seen.has(token)) continue
    seen.add(token)
    if (!haystack.includes(token)) missing.push(token)
  }
  return { ok: missing.length === 0, missing }
}

/**
 * Negative facts in the material (plan cci-segment-denoise task_5b.3):
 * "0 matches", "not found", "no output". A summary that drops one turns a
 * settled question back into an open one.
 */
const NEGATIVE_FACT = /(?:\b0\s+(?:matches|results|files|hits|rows)\b|\bno\s+(?:matches|results|output|files)\b|\bnot\s+found\b|\bnothing\s+(?:found|matched)\b|未找到|不存在|无匹配|无输出|没有匹配)/iu

/**
 * Whether the material carries a negative fact the product failed to mention.
 * @param material - the segment body sent to the model.
 * @param answer - the accepted product text.
 * @returns the matched negative fact, or undefined when nothing is at risk.
 */
export function missingNegativeFact(material: string, answer: string): string | undefined {
  const match = material.match(NEGATIVE_FACT)
  if (match === null) return undefined
  const fact = match[0]
  return answer.includes(fact) ? undefined : fact
}

/** Full verdict for one segment's answer. */
export interface DenoiseVerdict {
  readonly ok: boolean
  readonly text: string
  readonly missing: readonly string[]
  readonly reason?: 'missing-sections' | 'missing-literal' | 'foreign-echo'
}

/** Collapse whitespace so a re-wrapped copy still matches. */
function flatten(text: string): string {
  return text.replace(/\s+/gu, '')
}

/**
 * Whether the answer reproduces the FORWARD board text as if it were history
 * (plan cci-forward-task-reference Phase 4).
 *
 * `upcoming` is an expectation, and a model asked to summarise a turn that
 * mentions it will happily write "下一步是 X" into 【结论】 — after which X reads
 * as done. Telling the model not to do that is not a control: this is. A run of
 * `minShingle` characters lifted verbatim out of the expectation cannot occur by
 * chance in an honest summary, so the match is deterministic and cheap.
 * @param text - the produced answer (or either section of it).
 * @param foreign - the `upcoming` block that was injected into the prompt.
 * @param minShingle - run length treated as a copy; shorter blocks match whole.
 * @returns true when the answer echoes the foreign block.
 */
export function echoesForeign(text: string, foreign: string, minShingle = 24): boolean {
  const needle = flatten(foreign)
  if (needle === '') return false
  const haystack = flatten(text)
  if (haystack === '') return false
  if (needle.length < minShingle) return haystack.includes(needle)
  for (let start = 0; start + minShingle <= needle.length; start += 1) {
    if (haystack.includes(needle.slice(start, start + minShingle))) return true
  }
  return false
}

/**
 * Validate one answer end to end.
 * @param answer - the raw model output.
 * @param literal - the segment's must-keep tokens.
 * @returns the accepted text (both sections) or the failure reason.
 */
export function validateDenoiseAnswer(answer: string, literal: readonly string[]): DenoiseVerdict {
  const sections = parseSections(answer)
  if (!sections.ok) {
    return { ok: false, text: '', missing: sections.missing, reason: 'missing-sections' }
  }
  const verdict = validateLiteral(sections.facts, literal)
  const text = sections.conclusions === ''
    ? `${FACTS_HEADING}\n${sections.facts}`
    : `${FACTS_HEADING}\n${sections.facts}\n${CONCLUSIONS_HEADING}\n${sections.conclusions}`
  if (!verdict.ok) return { ok: false, text: '', missing: verdict.missing, reason: 'missing-literal' }
  return { ok: true, text, missing: [] }
}
