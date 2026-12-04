import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { foldChannelReady, resolveFoldChannel } from '../../src/runtime/fold-route.ts'
import type { PresetOptionsSettings, SedimentSettings } from '../../src/runtime/types.ts'

/**
 * One LLM route per compression summary: `llm-first` with no hand-written
 * `sediment.foldMode` narrates through the estimator channel, because that is
 * the only route the settings surface can configure. The borrow must stay off
 * for anyone who never opted into `llm-first` (digest and denoise do not read
 * `mode`, so an unconditional borrow would spend money they never asked for).
 */

const sedimentWith = (overrides: Partial<SedimentSettings>): SedimentSettings => ({
  enabled: true,
  ...overrides,
} as SedimentSettings)

const HOST_ESTIMATOR = {
  estimatorMode: 'host',
  estimatorProvider: 'local-35',
  estimatorModel: 'Qwen3.6-35B-A3B',
} as const satisfies PresetOptionsSettings

describe('resolveFoldChannel', () => {
  it('leaves an undefined section undefined', () => {
    expect(resolveFoldChannel(undefined, HOST_ESTIMATOR)).toBeUndefined()
  })

  it('never overwrites a dedicated fold route', () => {
    const sediment = sedimentWith({
      mode: 'llm-first',
      foldMode: 'direct',
      foldBaseUrl: 'http://192.168.100.158:8081/v1',
      foldStrataModel: 'qwen3.8-flash',
    })
    expect(resolveFoldChannel(sediment, { estimatorMode: 'host' })).toBe(sediment)
  })

  it('does not borrow for mechanical or an unset mode', () => {
    expect(resolveFoldChannel(sedimentWith({ mode: 'mechanical' }), HOST_ESTIMATOR)?.foldMode).toBeUndefined()
    expect(resolveFoldChannel(sedimentWith({}), HOST_ESTIMATOR)?.foldMode).toBeUndefined()
    expect(foldChannelReady(sedimentWith({}), HOST_ESTIMATOR)).toBe(false)
  })

  it('borrows the host estimator route under llm-first', () => {
    const resolved = resolveFoldChannel(sedimentWith({ mode: 'llm-first' }), HOST_ESTIMATOR)
    expect(resolved).toMatchObject({
      foldMode: 'host',
      foldStrataProvider: 'local-35',
      foldStrataModel: 'Qwen3.6-35B-A3B',
      foldLocal35Provider: 'local-35',
      foldLocal35Model: 'Qwen3.6-35B-A3B',
    })
    expect(foldChannelReady(sedimentWith({ mode: 'llm-first' }), HOST_ESTIMATOR)).toBe(true)
  })

  it('keeps an empty host pair ready — the transport resolves the host default', () => {
    const resolved = resolveFoldChannel(
      sedimentWith({ mode: 'llm-first' }),
      { estimatorMode: 'host' } as PresetOptionsSettings,
    )
    expect(resolved?.foldMode).toBe('host')
    expect(resolved?.foldStrataModel).toBeUndefined()
    expect(foldChannelReady(sedimentWith({ mode: 'llm-first' }), { estimatorMode: 'host' })).toBe(true)
  })

  it('maps the estimator base url and key onto the direct fold keys', () => {
    const resolved = resolveFoldChannel(sedimentWith({ mode: 'llm-first' }), {
      estimatorMode: 'direct',
      estimatorBaseUrl: 'http://192.168.100.158:8081/v1',
      estimatorApiKey: 'sk-local',
      estimatorModel: 'qwen3.8-flash',
    } as PresetOptionsSettings)
    expect(resolved).toMatchObject({
      foldMode: 'direct',
      foldBaseUrl: 'http://192.168.100.158:8081/v1',
      foldBaseUrlKey: 'sk-local',
      foldStrataModel: 'qwen3.8-flash',
      foldLocal35Model: 'qwen3.8-flash',
    })
  })

  it('does not borrow base url or key for the host channel', () => {
    const resolved = resolveFoldChannel(sedimentWith({ mode: 'llm-first' }), {
      estimatorMode: 'host',
      estimatorBaseUrl: 'http://should-not-apply/v1',
    } as PresetOptionsSettings)
    expect(resolved?.foldBaseUrl).toBeUndefined()
    expect(resolved?.foldBaseUrlKey).toBeUndefined()
  })

  it('stays inert when no estimator channel is configured either', () => {
    for (const estimator of [undefined, {}, { estimatorMode: '' } as PresetOptionsSettings]) {
      expect(resolveFoldChannel(sedimentWith({ mode: 'llm-first' }), estimator)?.foldMode).toBeUndefined()
      expect(foldChannelReady(sedimentWith({ mode: 'llm-first' }), estimator)).toBe(false)
    }
  })

  it('never mutates the persisted section it reads', () => {
    const sediment = sedimentWith({ mode: 'llm-first' })
    resolveFoldChannel(sediment, HOST_ESTIMATOR)
    expect(sediment.foldMode).toBeUndefined()
    expect(sediment.foldStrataProvider).toBeUndefined()
  })
})

// The pruner legs are one-liners no unit test can reach, and a leg that quietly
// stops resolving is exactly the failure mode this whole feature exists to kill
// (a route that works in the resolver but never arrives at the channel). Same
// source-shape guard style as session-file-decode.spec.ts / stats-backfill.spec.ts.
describe('pruner wiring', () => {
  const pruner = readFileSync(new URL('../../src/pruner.ts', import.meta.url), 'utf8')

  it.each([
    ['denoise knobs', /denoiseConfigFromSettings\(resolveFoldChannel\(doc\.sediment, doc\.presetOptions\)\)/],
    ['denoiser digest channel', /const settings = resolveFoldChannel\(doc\.sediment, doc\.presetOptions\)/],
    ['turn digest registry', /const foldView = resolveFoldChannel\(settings\.sediment, settings\.presetOptions\)/],
    ['orchestrator settings view', /resolveFoldChannel\(settings, this\.activeSettings\(session\)\.presetOptions\)/],
    ['narrative handler mount', /\n {6}fold: \{\n/],
    ['fold router route', /const live = resolveFoldChannel\(doc\.sediment, doc\.presetOptions\) \?\? foldSettings/],
    ['fold router instance', /new FoldRouter\(this\.ctx, live\)/],
  ])('routes the %s through the resolver', (_leg, pattern) => {
    expect(pruner).toMatch(pattern)
  })

  // The orchestrator is cached per session, so a route captured at construction
  // would outlive the knob the user is supposed to be able to turn.
  it('never hands a frozen fold snapshot to the router', () => {
    expect(pruner).not.toMatch(/new FoldRouter\(this\.ctx, foldSettings\)/)
  })

  it('leaves no raw sediment section feeding an LLM channel', () => {
    expect(pruner).not.toMatch(/buildDigestAsk\(this\.ctx, settings\.sediment/)
    expect(pruner).not.toMatch(/noteSessionSediment\(sessionId, settings\.sediment\)/)
  })
})
