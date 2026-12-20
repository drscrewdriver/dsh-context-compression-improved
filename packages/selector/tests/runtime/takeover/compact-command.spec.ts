/**
 * `/ctx-compact status` band line and `/ctx-compact takeover on|off`
 * (plan cci-breakpoint-hot-compression, task_44 / spec E5).
 *
 * The status surface must print the watermarks the engine actually resolved, and
 * a mode it cannot stand behind (ratio/delegate) must name its reason instead of
 * inventing numbers. The toggle writes the same document the settings page does,
 * and still applies in memory when persistence is unavailable.
 */
import { describe, expect, it, vi } from 'vitest'
import {
  executeCompactCommand,
  formatBandLine,
  parseCompactCommandArgs,
  type CompactCommandDeps,
} from '../../../src/runtime/compact-command.ts'
import { DEFAULT_DIGEST_CONFIG, DEFAULT_TAKEOVER_CONFIG, type LastBandRecord } from '../../../src/runtime/digest/runtime.ts'

const ABSOLUTE: LastBandRecord = {
  mode: 'absolute',
  reason: 'absolute-band',
  trigger: 350_000,
  urgent: 400_000,
  retain: 20_000,
  pressure: 971_808,
  windowTokens: 1_000_000,
  reservedOutputTokens: 8_192,
}

function deps(overrides: Partial<CompactCommandDeps> = {}): CompactCommandDeps {
  return {
    sessionId: 'sess-cmd',
    events: () => [],
    lastTurn: () => undefined,
    store: {
      stats: () => ({ total: 0, active: 0, archived: 0, activeTokens: 0, failed: 0, turns: [] }),
    } as unknown as CompactCommandDeps['store'],
    config: DEFAULT_DIGEST_CONFIG,
    ...overrides,
  }
}

describe('parseCompactCommandArgs — takeover toggle', () => {
  it('accepts the two-word toggle forms', () => {
    expect(parseCompactCommandArgs('takeover on')).toEqual({ op: 'takeover', enabled: true })
    expect(parseCompactCommandArgs('  TAKEOVER   OFF ')).toEqual({ op: 'takeover', enabled: false })
  })

  it('rejects an unknown toggle value and a stray third token', () => {
    expect(parseCompactCommandArgs('takeover maybe')).toBeUndefined()
    expect(parseCompactCommandArgs('takeover on now')).toBeUndefined()
  })

  it('keeps every pre-existing subcommand intact', () => {
    expect(parseCompactCommandArgs('')).toEqual({ op: 'auto' })
    expect(parseCompactCommandArgs('status')).toEqual({ op: 'status' })
    expect(parseCompactCommandArgs('dry')).toEqual({ op: 'dry' })
  })
})

describe('formatBandLine', () => {
  it('prints the resolved absolute watermarks', () => {
    const line = formatBandLine(ABSOLUTE, { ...DEFAULT_TAKEOVER_CONFIG, enabled: true }, 'takeover-early')
    expect(line).toContain('band: mode=absolute trigger=350000 urgent=400000 retain=20000')
    expect(line).toContain('window=1000000')
    expect(line).toContain('last route=takeover-early')
  })

  it('names the reason for a degraded band instead of printing watermarks', () => {
    const line = formatBandLine({ mode: 'ratio', reason: 'window-below-400k' }, { ...DEFAULT_TAKEOVER_CONFIG, enabled: true })
    expect(line).toContain('mode=ratio reason=window-below-400k')
    expect(line).not.toContain('trigger=')
  })

  it('says delegate/takeover-off before any decision was made', () => {
    expect(formatBandLine(undefined, DEFAULT_TAKEOVER_CONFIG)).toContain('mode=delegate reason=takeover-off')
    expect(formatBandLine(undefined, { ...DEFAULT_TAKEOVER_CONFIG, enabled: true })).toContain('reason=no-decision-yet')
  })
})

describe('status report', () => {
  it('carries the band line with the live watermarks', async () => {
    const reply = await executeCompactCommand({ op: 'status' }, deps({
      takeover: () => ({ ...DEFAULT_TAKEOVER_CONFIG, enabled: true }),
      lastBand: () => ABSOLUTE,
    }))
    expect(reply.kind).toBe('success')
    expect(reply.text).toContain('band: mode=absolute trigger=350000 urgent=400000 retain=20000')
  })

  it('still reports a takeover-off session as delegating', async () => {
    const reply = await executeCompactCommand({ op: 'status' }, deps())
    expect(reply.text).toContain('band: mode=delegate reason=takeover-off')
  })
})

describe('takeover subcommand', () => {
  it('writes the document and echoes the instant/restart split', async () => {
    const save = vi.fn(async () => true)
    const reply = await executeCompactCommand({ op: 'takeover', enabled: true }, deps({ saveTakeover: save }))
    expect(save).toHaveBeenCalledWith(true)
    expect(reply.kind).toBe('success')
    expect(reply.text).toContain('takeover: on')
    expect(reply.text).toContain('已写入设置文档')
    expect(reply.text).toContain('需重启')
  })

  it('tells the truth when the host cannot persist the document', async () => {
    const reply = await executeCompactCommand({ op: 'takeover', enabled: false }, deps({ saveTakeover: () => false }))
    expect(reply.text).toContain('takeover: off')
    expect(reply.text).toContain('本进程已生效')
    expect(reply.text).toContain('设置文档未写入')
  })

  it('works on an observe-only host (no save hook at all)', async () => {
    const reply = await executeCompactCommand({ op: 'takeover', enabled: true }, deps())
    expect(reply.kind).toBe('success')
    expect(reply.text).toContain('本进程已生效')
  })
})