/**
 * Sediment savings bookkeeping.
 *
 * Plan: cci-turn-tail-stats-fix
 *
 * One seam for every sediment landing (turn-tail big knife and the narrative
 * orchestrator) so the ledger contract is identical and testable:
 *
 *  - a landing always books its saving — the original text is an OPTIONAL
 *    recall-pairing key (`savings.ts` declares it optional), never a
 *    precondition for accounting;
 *  - when the original text does resolve, it is passed through so the
 *    full-read recall pairing keeps working.
 *
 * @module dsh-context-compression-improved/runtime/sediment-ledger
 */
import { getSavingsLedger, type SavingsLedger } from './savings.ts'

export interface SedimentSavingInput {
  /** Session that landed the cut. */
  readonly sessionId: string
  /** Source tokens before the cut (card.sourceTokens / manifest shadowed count). */
  readonly tokensBefore: number
  /** Tokens retained after the cut (card.retainedTokens / before − saved). */
  readonly tokensAfter: number
  /** Seq of the shadowed source event. */
  readonly sourceSeq: number
  /** Seq of the durable replacement event. */
  readonly replacementSeq?: number
  /**
   * Optional recall-pairing key. An empty string means the shadowed events
   * resolved to no visible text — the saving is still booked.
   */
  readonly originalText?: string
}

/**
 * Book one sediment landing into the savings ledger.
 *
 * @param input - landing facts; `originalText` may be empty or absent.
 * @param ledger - ledger to write to (defaults to the process singleton).
 */
export function recordSedimentSaving(
  input: SedimentSavingInput,
  ledger: SavingsLedger = getSavingsLedger(),
): void {
  const { originalText, ...rest } = input
  ledger.recordSaving({
    ...rest,
    component: 'sediment',
    basis: 'characters',
    ...(originalText === undefined || originalText === ''
      ? {}
      : { originalText }),
  })
}
