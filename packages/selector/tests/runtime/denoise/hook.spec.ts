/**
 * Hook + config contract (plan cci-segment-denoise Phase 2/4).
 */
import { describe, expect, it, vi } from 'vitest'
import { denoiseConfigFromSettings, resolveTailWaitMs, DEFAULT_DENOISE_CONFIG } from '../../../src/runtime/denoise/config.ts'
import { installDenoiseHook, offerForResult, type DenoiseEventHandler } from '../../../src/runtime/denoise/hook.ts'
import { resolveFoldChannel } from '../../../src/runtime/fold-route.ts'
import { SegmentDenoiser } from '../../../src/runtime/denoise/incremental.ts'
import type { DigestEvent } from '../../../src/runtime/digest/ingest.ts'
import type { SedimentSettings } from '../../../src/runtime/types.ts'

function settings(overrides: Partial<SedimentSettings> = {}): SedimentSettings {
  return { ...DEFAULT_DENOISE_CONFIG, enabled: false, granularity: 'turn', minClosingTokens: 120,
    rewriteGuardRatio: 3, maxTurnSpanTokens: 32_000, ...overrides } as SedimentSettings
}

describe('denoiseConfigFromSettings', () => {
  it('is off by default', () => {
    expect(denoiseConfigFromSettings(undefined).enabled).toBe(false)
  })

  it('requires a configured fold endpoint', () => {
    expect(denoiseConfigFromSettings(settings({ denoiseEnabled: true })).enabled).toBe(false)
    expect(denoiseConfigFromSettings(settings({ denoiseEnabled: true, foldMode: 'direct' })).enabled).toBe(true)
  })

  // The pruner hands this projector the resolved fold view, so `llm-first` on a
  // profile that only configured the estimator gets a real denoise channel —
  // and a profile that never opted in still reads as off (no silent spend).
  it('follows the borrowed estimator route', () => {
    const bare = settings({ denoiseEnabled: true, mode: 'llm-first' })
    expect(denoiseConfigFromSettings(bare).enabled).toBe(false)
    expect(denoiseConfigFromSettings(resolveFoldChannel(bare, { estimatorMode: 'host' })).enabled).toBe(true)
    expect(denoiseConfigFromSettings(resolveFoldChannel(settings({ denoiseEnabled: true }), { estimatorMode: 'host' })).enabled).toBe(false)
  })

  it('clamps out-of-range knobs', () => {
    const config = denoiseConfigFromSettings(settings({
      denoiseEnabled: true,
      foldMode: 'direct',
      denoiseTailWaitMs: 99_999,
      denoiseConcurrency: 0,
      denoiseMaxSegmentsPerTurn: 999,
    }))
    expect(config.tailWaitMs).toBe(5_000)
    expect(config.concurrency).toBe(1)
    expect(config.maxSegmentsPerTurn).toBe(16)
  })
})

describe('resolveTailWaitMs', () => {
  it('never drops below the 1500 ms floor and honours 2×p95', () => {
    expect(resolveTailWaitMs(undefined)).toBe(1_500)
    expect(resolveTailWaitMs(100)).toBe(1_500)
    expect(resolveTailWaitMs(1_200)).toBe(2_400)
    expect(resolveTailWaitMs(9_000)).toBe(5_000)
  })
})

describe('installDenoiseHook', () => {
  it('offers only on tool/result and never on other event types', () => {
    const handlers: DenoiseEventHandler[] = []
    const denoiser = new SegmentDenoiser({ model: 'test', concurrency: 1, ask: async () => undefined })
    const offer = vi.spyOn(denoiser, 'offer')
    const events: DigestEvent[] = [
      { seq: 1, type: 'turn/start', data: { turn: 2 } },
      { seq: 2, type: 'assistant/message', data: { turn: 2, message: { id: 'a1', content: [{ type: 'text', text: 'hi' }] } } },
      { seq: 3, type: 'tool/result', data: { turn: 2, message: { id: 't1', content: [{ type: 'text', text: 'body' }] } } },
    ]
    installDenoiseHook((name, handler) => { handlers.push(handler); return undefined }, {
      denoiserFor: () => denoiser,
      eventsOf: () => events,
      chunkTokens: 8_000,
      maxSegments: 12,
    })
    const handler = handlers[0]
    expect(handler).toBeDefined()
    handler?.({ id: 's1' } as never, { type: 'user/message' })
    expect(offer).not.toHaveBeenCalled()
    handler?.({ id: 's1' } as never, { type: 'tool/result', data: { turn: 2 } })
    expect(offer).toHaveBeenCalled()
  })

  it('returns the segments it offered', () => {
    const denoiser = new SegmentDenoiser({ model: 'test', concurrency: 1, ask: async () => undefined })
    const events: DigestEvent[] = [
      { seq: 1, type: 'turn/start', data: { turn: 2 } },
      { seq: 2, type: 'assistant/message', data: { turn: 2, message: { id: 'a1', content: [{ type: 'text', text: 'hi' }] } } },
      { seq: 3, type: 'tool/result', data: { turn: 2, message: { id: 't1', content: [{ type: 'text', text: 'body' }] } } },
    ]
    const segments = offerForResult({ id: 's1' }, { type: 'tool/result', data: { turn: 2 } }, {
      denoiserFor: () => denoiser,
      eventsOf: () => events,
      chunkTokens: 8_000,
      maxSegments: 12,
    })
    expect(segments.length).toBeGreaterThan(0)
  })
})
