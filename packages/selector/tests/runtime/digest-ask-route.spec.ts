import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { buildDigestAsk } from '../../src/runtime/digest/scheduler.ts'
import { resolveFoldChannel } from '../../src/runtime/fold-route.ts'
import type { DigestConfig } from '../../src/runtime/digest/runtime.ts'
import type { PresetOptionsSettings, SedimentSettings } from '../../src/runtime/types.ts'

/**
 * The digest channel shares the fold route, so it inherited the same
 * over-strict readiness test: an empty tier pair was reported as `rule-only`
 * even on the host channel, where the shared transport resolves the host's
 * current default model. These tests pin the per-mode rule (host reuses,
 * direct still needs its model).
 */

const AUX_CONFIG = {
  enabled: true,
  providerKind: 'aux',
  chunkMaxTokens: 1_024, // ≤2K input tier → the strata pair is consulted
  concurrency: 1,
  coverageMin: 0,
  budgetMs: 12_000,
} as const satisfies DigestConfig

function hostCtx(narrative: string, selection?: { provider: string, model: string }) {
  const calls: Record<string, unknown>[] = []
  const ctx = {
    get: (name: string) => {
      if (name === 'llm') {
        return {
          stream: (request: Record<string, unknown>) => {
            calls.push(request)
            return (async function* () {
              yield { type: 'text-delta', text: narrative }
            })()
          },
        }
      }
      if (name === 'agentDefaultModel') return { currentSelection: () => selection }
      return undefined
    },
  } as unknown as Context
  return { ctx, calls }
}

const sedimentWith = (overrides: Partial<SedimentSettings>): SedimentSettings => ({
  enabled: true,
  mode: 'llm-first',
  ...overrides,
} as SedimentSettings)

describe('buildDigestAsk aux route resolution', () => {
  it('reuses the host default model when the tier pair is empty', async () => {
    const { ctx, calls } = hostCtx('- digest narrative', { provider: 'local-35', model: 'Qwen3.6-35B-A3B' })
    const built = buildDigestAsk(ctx, sedimentWith({ foldMode: 'host' }), AUX_CONFIG)
    expect(built.model).toBe('aux:host-default')
    const text = await built.ask?.({ system: 's', user: 'u' }, new AbortController().signal)
    expect(text).toBe('- digest narrative')
    expect(calls[0]).toMatchObject({ provider: 'local-35', model: 'Qwen3.6-35B-A3B' })
  })

  it('keeps the explicit tier pair when the host channel names one', async () => {
    const { ctx, calls } = hostCtx('- digest narrative')
    const built = buildDigestAsk(ctx, sedimentWith({
      foldMode: 'host',
      foldStrataProvider: 'strata',
      foldStrataModel: 'qwen3.8-flash',
    }), AUX_CONFIG)
    expect(built.model).toBe('aux:strata/qwen3.8-flash')
    await built.ask?.({ system: 's', user: 'u' }, new AbortController().signal)
    expect(calls[0]).toMatchObject({ provider: 'strata', model: 'qwen3.8-flash' })
  })

  it('still degrades to rule-only for a direct tier without a model', () => {
    const { ctx } = hostCtx('- should not run')
    const built = buildDigestAsk(ctx, sedimentWith({
      foldMode: 'direct',
      foldBaseUrl: 'http://192.168.100.158:8081/v1',
    }), AUX_CONFIG)
    expect(built.model).toBe('rule-only')
    expect(built.ask).toBeUndefined()
  })

  it('stays rule-only when no fold channel is configured at all', () => {
    const { ctx } = hostCtx('- should not run')
    expect(buildDigestAsk(ctx, sedimentWith({}), AUX_CONFIG).model).toBe('rule-only')
  })

  // The digest channel shares the fold route, so the estimator borrow reaches it
  // too — one LLM route, not one per feature.
  it('digests on the estimator route borrowed under llm-first', async () => {
    const { ctx, calls } = hostCtx('- digest narrative', { provider: 'local-35', model: 'Qwen3.6-35B-A3B' })
    const built = buildDigestAsk(
      ctx,
      resolveFoldChannel(sedimentWith({}), { estimatorMode: 'host' } as PresetOptionsSettings),
      AUX_CONFIG,
    )
    expect(built.model).toBe('aux:host-default')
    await built.ask?.({ system: 's', user: 'u' }, new AbortController().signal)
    expect(calls[0]).toMatchObject({ provider: 'local-35', model: 'Qwen3.6-35B-A3B' })
  })
})
