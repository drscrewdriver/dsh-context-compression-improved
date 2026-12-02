/**
 * Append-only digest storage (plan cci-segment-denoise task_8.2).
 *
 * A produced summary is a FACT: the same key is never rewritten, because
 * re-pressing a summary makes merge cost grow with history length and decays
 * detail every generation.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DigestStore } from '../../../src/runtime/digest/store.ts'
import type { DigestEntry } from '../../../src/runtime/digest/types.ts'

const dirs: string[] = []

function tempStore(): DigestStore {
  const dir = mkdtempSync(join(tmpdir(), 'cci-digest-immutable-'))
  dirs.push(dir)
  return new DigestStore(join(dir, 'digests.jsonl'))
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function entry(key: string, text: string): DigestEntry {
  return {
    key,
    turn: 1,
    messageIds: ['m1'],
    text,
    tokens: text.length,
    model: 'test',
    version: 1,
    createdAt: 1,
    startSeq: 1,
    endSeq: 1,
  }
}

describe('DigestStore.putImmutable', () => {
  it('writes the first put and skips the second for the same key', () => {
    const store = tempStore()
    expect(store.putImmutable(entry('k1', 'first'))).toBe(true)
    expect(store.putImmutable(entry('k1', 'second'))).toBe(false)
    const lines = readFileSync(store.path, 'utf8').split('\n').filter(line => line !== '')
    expect(lines).toHaveLength(1)
    expect(JSON.parse(lines[0] ?? '{}').text).toBe('first')
    expect(store.skippedPuts).toBe(1)
  })

  it('still writes a different key', () => {
    const store = tempStore()
    store.putImmutable(entry('k1', 'first'))
    expect(store.putImmutable(entry('k2', 'other'))).toBe(true)
    expect(readFileSync(store.path, 'utf8').split('\n').filter(line => line !== '')).toHaveLength(2)
  })
})
