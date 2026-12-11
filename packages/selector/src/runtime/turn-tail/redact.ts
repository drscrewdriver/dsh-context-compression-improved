/**
 * Secret redaction for the card COPY of user text (plan cci-absorb-2026-12 R2).
 *
 * The log is the only truth: a protected user line enters the card through this
 * module, while the session log and `retrieve` keep the original bytes. Four
 * families are covered (spec R2「脱敏」):
 *
 *   sk-…                     → [redacted:sk]
 *   ghp_…                    → [redacted:ghp]
 *   -----BEGIN … PRIVATE KEY----- → [redacted:private-key]
 *   Bearer <20+ token chars> → [redacted:bearer]
 *
 * Plain prose stays untouched: `Bearer of bad news` and short tokens are not
 * matches (the bearer pattern needs 20+ token characters).
 *
 * @module runtime/turn-tail/redact
 */

/** One redaction family: a kind label and the pattern that recognises it. */
interface RedactionRule {
  readonly kind: string
  readonly pattern: RegExp
}

const RULES: readonly RedactionRule[] = [
  { kind: 'sk', pattern: /sk-[A-Za-z0-9]{16,}/gu },
  { kind: 'ghp', pattern: /ghp_[A-Za-z0-9]{20,}/gu },
  { kind: 'private-key', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/gu },
  { kind: 'bearer', pattern: /Bearer\s+[A-Za-z0-9._-]{20,}/gu },
]

/**
 * Replace recognised secrets with a labelled placeholder.
 * @param text - text as it would be copied into the card.
 * @returns the redacted copy; the caller's original is never mutated.
 */
export function redactSecrets(text: string): string {
  let out = text
  for (const rule of RULES) out = out.replace(rule.pattern, `[redacted:${rule.kind}]`)
  return out
}
