/**
 * Sediment ledger contract: every landing books a saving.
 *
 * Plan: cci-turn-tail-stats-fix
 *
 * @module dsh-context-compression-improved/tests/runtime/sediment-ledger
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { SavingsLedger } from '../../src/runtime/savings.ts'
import { recordSedimentSaving } from '../../src/runtime/sediment-ledger.ts'

const SESSION = 'session-sediment-ledger'

describe('recordSedimentSaving', () => {
  let ledger: SavingsLedger
  beforeEach(() => {
    ledger = new SavingsLedger()
  })

  it('books a sediment saving even when the original text resolved empty', () => {
    recordSedimentSaving({
      sessionId: SESSION,
      tokensBefore: 1_000,
      tokensAfter: 200,
      sourceSeq: 5,
      replacementSeq: 900,
      originalText: '',
    }, ledger)
    expect(ledger.snapshot(SESSION).gross.estimated).toBe(800)
  })

  it('books a sediment saving when the original text is absent entirely', () => {
    recordSedimentSaving({
      sessionId: SESSION,
      tokensBefore: 640,
      tokensAfter: 40,
      sourceSeq: 12,
    }, ledger)
    expect(ledger.snapshot(SESSION).gross.estimated).toBe(600)
  })

  it('keeps the recall pairing hash when the original text resolves', () => {
    const text = 'shadowed body line\n'.repeat(40)
    recordSedimentSaving({
      sessionId: SESSION,
      tokensBefore: 1_000,
      tokensAfter: 200,
      sourceSeq: 7,
      replacementSeq: 901,
      originalText: text,
    }, ledger)
    // A later full read of the same text must pair against the landing.
    ledger.noteFullText({
      sessionId: SESSION,
      seq: 640,
      text,
      measure: () => ({ tokens: 1_000, basis: 'characters' }),
    })
    expect(ledger.snapshot(SESSION).offsets.estimated).toBe(1_000)
  })

  it('books tokens equal to tokensBefore - tokensAfter', () => {
    recordSedimentSaving({
      sessionId: SESSION,
      tokensBefore: 4_800,
      tokensAfter: 800,
      sourceSeq: 21,
      originalText: 'x'.repeat(100),
    }, ledger)
    expect(ledger.snapshot(SESSION).gross.estimated).toBe(4_000)
  })

  it('two consecutive landings stay two entries and never overwrite each other', () => {
    recordSedimentSaving({ sessionId: SESSION, tokensBefore: 1_000, tokensAfter: 200, sourceSeq: 5 }, ledger)
    recordSedimentSaving({ sessionId: SESSION, tokensBefore: 5_000, tokensAfter: 1_000, sourceSeq: 6 }, ledger)
    // 800 + 4000: both landings accumulate rather than the second replacing the first.
    expect(ledger.snapshot(SESSION).gross.estimated).toBe(4_800)
  })
})
