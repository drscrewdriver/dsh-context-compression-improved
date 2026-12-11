/**
 * The single human-user discriminator, shared by the turn-tail card (R2) and
 * the compaction summary (plan cci-absorb-2026-12 follow-up: verbatim human
 * text must survive BOTH compression surfaces).
 *
 * Measured on the live corpus: a real user message is the only kind whose
 * `source.kind` is `'user'` AND that carries an `rpcId` (3,795/3,795). The four
 * host injections (runtime-context / plugin:* / skill-catalog / time-context)
 * fail one of the two tests, so they never enter a protected section.
 *
 * Kept in its own module so the digest side can reuse the predicate without
 * importing the turn-tail runtime (no import cycle, no card code at load).
 *
 * @module runtime/turn-tail/human-source
 */

/** The minimal provenance face both a surface event and a message carry. */
export interface HumanSourceLike {
  readonly kind?: unknown
  readonly rpcId?: unknown
}

/**
 * Whether a `source` field marks a real user message.
 * @param source - `event.source` or `message.source`.
 * @returns true only for `{ kind: 'user', rpcId: <non-empty string> }`.
 */
export function isHumanUserSource(source: HumanSourceLike | undefined): boolean {
  if (source === undefined || source === null) return false
  if (source.kind !== 'user') return false
  const rpcId = source.rpcId
  return typeof rpcId === 'string' && rpcId.length > 0
}
