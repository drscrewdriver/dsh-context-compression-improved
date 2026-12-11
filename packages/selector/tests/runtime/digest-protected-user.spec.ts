import { describe, expect, it } from 'vitest'
import { assembleDigests } from '../../src/runtime/digest/assemble.ts'
import {
  COMPACTION_PROTECTED_MAX_CHARS,
  COMPACTION_PROTECTED_PCT,
  compactionProtectedBudget,
  humanUserEntriesOf,
  renderProtectedUserSection,
} from '../../src/runtime/digest/protected-user.ts'
import { PROTECTED_USER_HEADING } from '../../src/runtime/turn-tail/card.ts'
import { isHumanUserSource } from '../../src/runtime/turn-tail/human-source.ts'

interface Msg {
  id: string
  role: string
  source?: { kind?: string, rpcId?: string }
  content: { type: string, text: string }[]
}

const user = (text: string, id = 'u1'): Msg => ({
  id,
  role: 'user',
  source: { kind: 'user', rpcId: `rpc-${id}` },
  content: [{ type: 'text', text }],
})

const injected = (text: string, id = 'i1'): Msg => ({
  id,
  role: 'user',
  source: { kind: 'runtime-context' },
  content: [{ type: 'text', text }],
})

const assistant = (text: string, id = 'a1'): Msg => ({
  id,
  role: 'assistant',
  content: [{ type: 'text', text }],
})

const emptyStore = { entryForMessageId: () => undefined, entriesFullyCoveredBy: () => [] }

function assemble(messages: Msg[], opts: { protectedUserEnabled?: boolean } = {}): ReturnType<typeof assembleDigests> {
  return assembleDigests({ messages } as never, {
    store: emptyStore as never,
    coverageMin: 0,
    ...opts,
  } as never)
}

describe('human user discriminator is shared by both surfaces', () => {
  it('accepts only source.kind=user with a non-empty rpcId', () => {
    expect(isHumanUserSource({ kind: 'user', rpcId: 'rpc-1' })).toBe(true)
    expect(isHumanUserSource({ kind: 'user' })).toBe(false)
    expect(isHumanUserSource({ kind: 'user', rpcId: '' })).toBe(false)
    expect(isHumanUserSource({ kind: 'runtime-context', rpcId: 'rpc-1' })).toBe(false)
    expect(isHumanUserSource(undefined)).toBe(false)
  })
})

describe('compaction protected-user section (R2 at the compaction seam)', () => {
  it('keeps a human message verbatim and never the injected runtime context', () => {
    const entries = humanUserEntriesOf([injected('runtime-context noise'), user('把 before 改成 500ms'), assistant('ok')] as never)
    expect(entries).toHaveLength(1)
    expect(entries[0]?.text).toBe('把 before 改成 500ms')
  })

  it('redacts secrets and flattens the line', () => {
    const probe = 'key sk-abcdefghijklmnopqrstuvwxyz012345' + String.fromCharCode(10) + 'second line'
    const section = renderProtectedUserSection(humanUserEntriesOf([user(probe)] as never), 5_000)
    expect(section?.text.startsWith(PROTECTED_USER_HEADING)).toBe(true)
    expect(section?.text).toContain('[redacted:sk]')
    expect(section?.text).not.toContain('sk-abcdefghijklmnopqrstuvwxyz012345')
    expect(section?.text.split(String.fromCharCode(10))).toHaveLength(2)
  })

  it('budgets by share of the body with the shared ceiling and floor', () => {
    expect(compactionProtectedBudget(10_000)).toBe(1_000)
    expect(compactionProtectedBudget(100)).toBe(120)
    expect(compactionProtectedBudget(1_000_000)).toBe(COMPACTION_PROTECTED_MAX_CHARS)
    expect(COMPACTION_PROTECTED_PCT).toBeGreaterThan(0.05)
  })

  it('caps a single entry and indexes the rest', () => {
    const long = 'x'.repeat(900)
    const section = renderProtectedUserSection(humanUserEntriesOf([user(long, 'u1'), user('second', 'u2')] as never), 2_000)
    expect(section?.text.length).toBeLessThanOrEqual(compactionProtectedBudget(2_000) + PROTECTED_USER_HEADING.length + 32)
    expect(section?.text).toContain('…')
    expect(section?.indexTruncated).toBeDefined()
  })

  it('lands in the assembly as a NON-compressible section the shrink guard cannot drop', () => {
    const body = 'y'.repeat(40_000)
    const outcome = assemble([assistant(body), user('这条原话必须活下来')])
    expect(outcome).not.toBeNull()
    expect(outcome?.text).toContain('这条原话必须活下来')
    expect(outcome?.protectedUser?.kept).toBe(1)
  })

  it('omitting the section when disabled keeps the summary byte-identical to the pre-feature output', () => {
    const region = [assistant('a'.repeat(4_000)), user('用户原话：把并发从 2 改成 4')]
    const withSection = assemble(region)
    const without = assemble(region, { protectedUserEnabled: false })
    expect(withSection?.text).toContain(PROTECTED_USER_HEADING)
    expect(without?.text).not.toContain(PROTECTED_USER_HEADING)
    expect(withSection?.protectedUser?.kept).toBe(1)
    expect(without?.protectedUser).toBeUndefined()
  })

  it('reports nothing when the region has no human message', () => {
    const outcome = assemble([assistant('z'.repeat(8_000)), injected('注入的上下文')])
    expect(outcome).not.toBeNull()
    expect(outcome?.protectedUser).toBeUndefined()
    expect(outcome?.text).not.toContain(PROTECTED_USER_HEADING)
  })
})
