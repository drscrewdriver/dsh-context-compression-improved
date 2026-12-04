/**
 * D 组：路由与费用（spec §1 / C6 / R6）。
 *
 * Everything that can spend money lives here in one place: the estimator
 * route (unchanged controls, moved), the sediment fold route, the two-route
 * cost notice, the read-only advisor route and the pricing footnote. The
 * "route not configured" story for `llm-first` is anchored here.
 *
 * @module dsh-context-compression-improved/client/settings-routing
 */
import css from './CompressionProfileSelector.module.css'
import type { PresetOptionsSettings, SedimentSettings } from '../profiles.ts'
import type { ContextCompressionLocaleKey } from './locales.ts'
import { EstimatorControls, EstimatorInactiveNotice } from './EstimatorControls.tsx'
import { foldRouteLabel } from './settings-routing-labels.ts'

export interface SettingsRoutingProps {
  readonly profile: string
  readonly presetOptions: PresetOptionsSettings | undefined
  readonly sediment: SedimentSettings | undefined
  readonly mode: 'mechanical' | 'llm-first'
  readonly disabled: boolean
  readonly savePresetOptions: (patch: import('./preset-options.ts').PresetOptionsPatch) => Promise<void>
  readonly settle: (operation: () => Promise<void>) => void
  readonly t: (key: ContextCompressionLocaleKey) => string
}

/** The D group. */
export function SettingsRouting({ profile, presetOptions, sediment, mode, disabled, savePresetOptions, settle, t }: SettingsRoutingProps) {
  const fold = foldRouteLabel(sediment, t, presetOptions)
  return (
    <section id="context-compression-routing" aria-labelledby="context-compression-routing-title">
      <h3 id="context-compression-routing-title" className={css.autoCompactTitle}>{t('routing.title')}</h3>
      <p className={css.customNote}>{t('routing.description')}</p>
      <div className={css.savingsRow}>
        <span className={css.savingsMuted}>{t('routing.foldRoute')}</span>
        <span>{fold.label}</span>
      </div>
      {mode === 'llm-first' && !fold.configured ? (
        <p className={css.autoCompactRisk} role="note">{t('routing.foldMissing')}</p>
      ) : null}
      <div className={css.savingsRow}>
        <span className={css.savingsMuted}>{t('routing.estimatorRoute')}</span>
        <span>{t('routing.estimatorNote')}</span>
      </div>
      {profile === 'tokenpilot-inspired' ? (
        <EstimatorControls
          options={presetOptions ?? {}}
          disabled={disabled}
          save={savePresetOptions}
          settle={settle}
          t={t}
        />
      ) : (
        <EstimatorInactiveNotice profile={t(`profile.${profile}` as ContextCompressionLocaleKey)} t={t} />
      )}
      <p className={css.savingsNote}>{t('routing.costNote')}</p>
    </section>
  )
}
