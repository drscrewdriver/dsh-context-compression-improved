/**
 * Route labels shared by the routing group (D) and the settings section.
 *
 * Kept in one module so the "route unknown / unconfigured" wording cannot
 * drift between the notice and the routing card.
 *
 * @module dsh-context-compression-improved/client/settings-routing-labels
 */
import type { PresetOptionsSettings, SedimentSettings } from '../profiles.ts'
import { resolveFoldChannel } from '../runtime/fold-route.ts'
import type { ContextCompressionLocaleKey } from './locales.ts'

export interface RouteLabel {
  readonly label: string
  readonly host: boolean
  /** True when the route actually names an endpoint (not the off state). */
  readonly configured: boolean
}

/** Estimate the estimator channel route for display. */
export function estimatorRouteLabel(options: PresetOptionsSettings | undefined, t: (key: ContextCompressionLocaleKey) => string): RouteLabel {
  const mode = options?.estimatorMode ?? ''
  if (mode === '') return { label: t('llm.route.off'), host: false, configured: false }
  const provider = options?.estimatorProvider?.trim() ?? ''
  const model = options?.estimatorModel?.trim() ?? ''
  if (mode === 'direct') {
    const base = options?.estimatorBaseUrl?.trim() ?? ''
    const route = [base, model].filter(part => part !== '').join(' · ') || '—'
    return { label: t('llm.route.direct').replace('{route}', route), host: false, configured: true }
  }
  const route = [provider, model].filter(part => part !== '').join(' / ') || '—'
  return { label: t('llm.route.host').replace('{route}', route), host: true, configured: true }
}

/**
 * Resolve the turn-tail fold route for display. With no dedicated route the
 * runtime borrows the estimator channel under `llm-first` (fold-route.ts), so
 * the card has to show that route rather than「未配置」for a channel that works.
 * @param sediment - the persisted sediment section.
 * @param t - locale lookup.
 * @param estimator - the persisted presetOptions section (the borrowed route).
 */
export function foldRouteLabel(
  sediment: SedimentSettings | undefined,
  t: (key: ContextCompressionLocaleKey) => string,
  estimator?: PresetOptionsSettings | undefined,
): RouteLabel {
  const fold = resolveFoldChannel(sediment, estimator)
  const mode = fold?.foldMode ?? ''
  if (mode === '') return { label: t('llm.route.off'), host: false, configured: false }
  const strata = fold?.foldStrataModel?.trim() ?? ''
  const local35 = fold?.foldLocal35Model?.trim() ?? ''
  if (mode === 'direct') {
    const base = fold?.foldBaseUrl?.trim() ?? ''
    const route = [base, strata === '' ? '' : `≤2K: ${strata}`, local35 === '' ? '' : `2–8K: ${local35}`].filter(part => part !== '').join(' · ') || '—'
    return { label: t('llm.route.direct').replace('{route}', route), host: false, configured: true }
  }
  const provider = fold?.foldStrataProvider?.trim() ?? ''
  const route = [provider, strata].filter(part => part !== '').join(' / ') || '—'
  return { label: t('llm.route.host').replace('{route}', route), host: true, configured: true }
}
