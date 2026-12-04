import { describe, expect, it } from 'vitest'
import { foldRouteLabel } from '../src/client/settings-routing-labels.ts'
import type { PresetOptionsSettings, SedimentSettings } from '../src/profiles.ts'

/**
 * The routing card must not advertise「未配置」for a fold channel the runtime
 * actually drives — the borrowed estimator route is a real route, and the two
 * rows have to agree or the user reads a contradiction (the original bug report).
 */

const t = (key: string): string =>
  key === 'llm.route.host' ? 'host: {route}'
    : key === 'llm.route.direct' ? 'direct: {route}'
      : key

const sediment = (overrides: Partial<SedimentSettings>): SedimentSettings => ({
  enabled: true,
  ...overrides,
} as SedimentSettings)

const HOST_ESTIMATOR = {
  estimatorMode: 'host',
  estimatorProvider: 'local-35',
  estimatorModel: 'Qwen3.6-35B-A3B',
} as PresetOptionsSettings

describe('foldRouteLabel', () => {
  it('reads as off with no fold route and no estimator channel', () => {
    const label = foldRouteLabel(sediment({ mode: 'llm-first' }), t)
    expect(label.configured).toBe(false)
    expect(label.label).toBe('llm.route.off')
  })

  it('shows the borrowed estimator route under llm-first', () => {
    const label = foldRouteLabel(sediment({ mode: 'llm-first' }), t, HOST_ESTIMATOR)
    expect(label).toMatchObject({ configured: true, host: true, label: 'host: local-35 / Qwen3.6-35B-A3B' })
  })

  it('keeps claiming off while the mode was never set to llm-first', () => {
    expect(foldRouteLabel(sediment({ mode: 'mechanical' }), t, HOST_ESTIMATOR).configured).toBe(false)
    expect(foldRouteLabel(sediment({}), t, HOST_ESTIMATOR).configured).toBe(false)
  })

  it('renders a borrowed direct channel with its base url', () => {
    const label = foldRouteLabel(sediment({ mode: 'llm-first' }), t, {
      estimatorMode: 'direct',
      estimatorBaseUrl: 'http://192.168.100.158:8081/v1',
      estimatorModel: 'qwen3.8-flash',
    } as PresetOptionsSettings)
    expect(label.host).toBe(false)
    expect(label.label).toContain('http://192.168.100.158:8081/v1')
  })

  it('leaves a dedicated fold route untouched', () => {
    const dedicated = sediment({
      mode: 'llm-first',
      foldMode: 'direct',
      foldBaseUrl: 'http://10.0.0.9:11434/v1',
      foldStrataModel: 'small-a',
      foldLocal35Model: 'small-b',
    })
    expect(foldRouteLabel(dedicated, t, HOST_ESTIMATOR).label)
      .toBe('direct: http://10.0.0.9:11434/v1 · ≤2K: small-a · 2–8K: small-b')
  })
})
