/**
 * Sediment landing → stats.sqlite: the durable claim actually lands.
 *
 * Plan: cci-turn-tail-stats-fix
 *
 * The savings ledger is in-memory; the durable statistics row is written by
 * the stats-sync claim at the same landing point. Before the fix the ledger
 * call was gated on a text value AND no claim was ever made, so
 * `component='sediment'` had zero rows while 85 cuts sat on disk.
 *
 * @module dsh-context-compression-improved/tests/runtime/sediment-stats
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it } from 'vitest'
import { SavingsLedger } from '../../src/runtime/savings.ts'
import { recordSedimentSaving } from '../../src/runtime/sediment-ledger.ts'
import { closeStatsStore, ensureStatsStore } from '../../src/runtime/stats-db.ts'
import { claimFromLand } from '../../src/runtime/stats-sync.ts'

const dirs: string[] = []

function tempDbPath(): string {
  const dir = mkdtempSync(join(tmpdir(), 'cci-sediment-stats-'))
  dirs.push(dir)
  return join(dir, 'stats.sqlite')
}

function readClaims(path: string): { component: string; kind: string; tokens: number }[] {
  const db = new DatabaseSync(path)
  try {
    return db.prepare('SELECT component, kind, tokens FROM claims ORDER BY seq, component').all() as unknown as {
      component: string
      kind: string
      tokens: number
    }[]
  } finally {
    db.close()
  }
}

afterEach(() => {
  closeStatsStore()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('sediment landing lands in stats.sqlite', () => {
  it('writes one sediment saving claim with tokens = before - after', async () => {
    const path = tempDbPath()
    await ensureStatsStore(path)
    const ledger = new SavingsLedger()
    // The exact landing sequence pruner.ts now performs.
    recordSedimentSaving({
      sessionId: 's-sediment',
      tokensBefore: 7_930,
      tokensAfter: 238,
      sourceSeq: 19,
      replacementSeq: 97,
      originalText: '',
    }, ledger)
    claimFromLand({
      sessionId: 's-sediment',
      component: 'sediment',
      tokensBefore: 7_930,
      tokensAfter: 238,
      basis: 'characters',
      replacementSeq: 97,
    })
    expect(ledger.snapshot('s-sediment').gross.estimated).toBe(7_692)
    const claims = readClaims(path).filter(claim => claim.component === 'sediment')
    expect(claims).toHaveLength(1)
    expect(claims[0]?.kind).toBe('saving')
    expect(claims[0]?.tokens).toBe(7_692)
  })
})
