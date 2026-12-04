import type { PresetOptionsSettings, SedimentSettings } from './types.ts'

/**
 * One LLM route per compression summary.
 *
 * The fold narrative channel and the estimator ride the same transport
 * (`SideChannel`), and the settings surface only ever exposes the estimator
 * controls — `sediment.foldMode` and its tier pairs are deployment config with
 * no widget behind them. Before this module a user who turned on `llm-first`
 * without hand-writing `sediment.foldMode` got a mechanical card forever: the
 * narrative route read as「未配置」while the very same host channel was already
 * resolving a model for the estimator two rows above.
 *
 * So: when no dedicated fold route is declared, the fold/digest/denoise
 * channels inherit the configured estimator route. The inheritance is gated on
 * an EXPLICIT `mode: 'llm-first'` — never on the derived default — because
 * digest and denoise do not consult `mode`, and silently routing them through
 * the estimator would spend money for users who only ever set the estimator.
 *
 * This resolves a runtime *view*. It never writes fold keys back into the
 * persisted document, so a settings save cannot bake an inherited route into
 * yaml and freeze it against later estimator changes.
 */

/** Fold keys, in the shape `SedimentSettings` stores them. */
type FoldKeys = Pick<
  SedimentSettings,
  'foldMode' | 'foldBaseUrl' | 'foldBaseUrlKey' | 'foldStrataProvider' | 'foldStrataModel' | 'foldLocal35Provider' | 'foldLocal35Model'
>

const named = (value: string | undefined): value is string =>
  typeof value === 'string' && value.trim() !== ''

/** True when the sediment section names a fold channel of its own. */
export function hasDedicatedFoldRoute(sediment: SedimentSettings | undefined): boolean {
  return sediment?.foldMode === 'host' || sediment?.foldMode === 'direct'
}

/** Project the estimator channel onto the fold keys. */
function foldFromEstimator(estimator: PresetOptionsSettings, mode: 'host' | 'direct'): FoldKeys {
  const rawProvider = estimator.estimatorProvider
  const rawModel = estimator.estimatorModel
  const rawBase = estimator.estimatorBaseUrl
  const rawKey = estimator.estimatorApiKey
  const provider = named(rawProvider) ? rawProvider : undefined
  const model = named(rawModel) ? rawModel : undefined
  const base = named(rawBase) ? rawBase : undefined
  const key = named(rawKey) ? rawKey : undefined
  // One pair serves both input tiers: the estimator has no tier split, and an
  // empty host pair is resolved by the transport against the host default model.
  return {
    foldMode: mode,
    ...(mode === 'direct' && base !== undefined ? { foldBaseUrl: base } : {}),
    ...(mode === 'direct' && key !== undefined ? { foldBaseUrlKey: key } : {}),
    ...(provider === undefined ? {} : { foldStrataProvider: provider, foldLocal35Provider: provider }),
    ...(model === undefined ? {} : { foldStrataModel: model, foldLocal35Model: model }),
  }
}

/**
 * The sediment section as the LLM channels should read it: unchanged when a
 * dedicated fold route exists or the user never opted into `llm-first`, and
 * otherwise carrying the estimator route under the fold keys.
 */
export function resolveFoldChannel(
  sediment: SedimentSettings | undefined,
  estimator: PresetOptionsSettings | undefined,
): SedimentSettings | undefined {
  if (sediment === undefined) return undefined
  if (hasDedicatedFoldRoute(sediment)) return sediment
  if (sediment.mode !== 'llm-first') return sediment
  const estimatorMode = estimator?.estimatorMode
  if (estimator === undefined || (estimatorMode !== 'host' && estimatorMode !== 'direct')) return sediment
  return { ...sediment, ...foldFromEstimator(estimator, estimatorMode) }
}

/** Whether one turn may spend an LLM call on narrative fold/digest/denoise. */
export function foldChannelReady(
  sediment: SedimentSettings | undefined,
  estimator?: PresetOptionsSettings,
): boolean {
  return hasDedicatedFoldRoute(resolveFoldChannel(sediment, estimator))
}
