/**
 * C 组：能力矩阵（spec §1 / T2）。
 *
 * One semantic <table> replacing the four on/off cards: eight rows, each with
 * what it does and where its state lives. The sediment row carries its mode
 * inline (T4) and, when `llm-first` has no configured route, an in-place
 * warning that links to the routing group instead of a dead click.
 *
 * @module dsh-context-compression-improved/client/settings-capabilities
 */
import type { ReactElement } from 'react'
import css from './CompressionProfileSelector.module.css'
import type { ContextCompressionLocaleKey } from './locales.ts'
import type { PresetOptionsSettings, SedimentMode } from '../profiles.ts'

/** Row ids, in the spec's order. */
export type CapabilityRowId =
  | 'code-skeleton' | 'sediment' | 'forward' | 'monitor-panel'
  | 'dedupe' | 'summary-locator' | 'prefix-stabilizer' | 'read-state' | 'card-merge'

export interface SettingsCapabilitiesProps {
  readonly profile: string
  readonly codeSkeleton: boolean
  readonly sedimentEnabled: boolean
  readonly sedimentMode: SedimentMode
  readonly sedimentRouteConfigured: boolean
  /** `sediment.forwardEnabled`: read the progress board's forward view. */
  readonly forwardEnabled: boolean
  readonly monitorPanel: boolean
  readonly presetOptions: PresetOptionsSettings | undefined
  readonly cardMerge: { enabled?: boolean, mergeMaxCards?: number, mergeMinTokens?: number, mergeBreakEven?: number } | undefined
  readonly disabled: boolean
  readonly saveCodeSkeleton: (enabled: boolean) => Promise<void>
  readonly saveSediment: (enabled: boolean) => Promise<void>
  readonly saveSedimentMode: (mode: SedimentMode) => Promise<void>
  /** `sediment.forwardEnabled`: read the progress board's forward view. */
  readonly saveForward: (enabled: boolean) => Promise<void>
  readonly saveMonitorPanel: (enabled: boolean) => Promise<void>
  readonly savePresetOptions: (patch: { dedupeToolResults?: boolean, summaryLocator?: boolean, prefixStabilizer?: boolean, readState?: boolean }) => Promise<void>
  readonly settle: (operation: () => Promise<void>) => void
  readonly t: (key: ContextCompressionLocaleKey) => string
}

/** A locked row is only meaningful under the tokenpilot-inspired profile. */
const TOKENPILOT_ONLY = 'tokenpilot-inspired'

export function SettingsCapabilities(props: SettingsCapabilitiesProps) {
  const {
    profile, codeSkeleton, sedimentEnabled, sedimentMode, sedimentRouteConfigured, forwardEnabled, monitorPanel,
    presetOptions, cardMerge, disabled, saveCodeSkeleton, saveSediment, saveSedimentMode, saveForward,
    saveMonitorPanel, savePresetOptions, settle, t,
  } = props
  const tokenpilot = profile === TOKENPILOT_ONLY
  const lockHint = tokenpilot ? '' : t('capabilities.locked')

  const switchFor = (id: CapabilityRowId, checked: boolean, locked: boolean, onChange: (next: boolean) => Promise<void>) => (
    <input
      type="checkbox"
      role="switch"
      aria-checked={checked}
      aria-label={t(`capabilities.${id}`)}
      checked={checked}
      disabled={disabled || locked}
      onChange={(event) => { settle(() => onChange(event.currentTarget.checked)) }}
    />
  )

  const row = (id: CapabilityRowId, control: ReactElement, locked: boolean, extra?: ReactElement) => (
    <tr key={id} data-row={`capabilities.${id}`} className={locked ? css.matrixLocked : undefined}>
      <th scope="row">
        <span>{t(`capabilities.${id}`)}</span>
        <span className={css.capabilityHint} title={t(`capabilities.${id}.hint`)} aria-hidden="true">?</span>
      </th>
      <td className={css.savingsMuted}>{t(`capabilities.${id}.impact`)}</td>
      <td>{control}{locked && lockHint !== '' ? <div className={css.savingsMuted}>{lockHint}</div> : null}{extra}</td>
    </tr>
  )

  return (
    <table className={css.matrixTable}>
      <caption className={css.srOnly}>{t('capabilities.title')}</caption>
      <thead>
        <tr>
          <th scope="col">{t('capabilities.capability')}</th>
          <th scope="col">{t('capabilities.impact')}</th>
          <th scope="col">{t('capabilities.state')}</th>
        </tr>
      </thead>
      <tbody>
        {row('code-skeleton', switchFor('code-skeleton', codeSkeleton, false, saveCodeSkeleton), false)}
        {row('sediment', switchFor('sediment', sedimentEnabled, false, saveSediment), false, (
          <div className={css.matrixModeRow}>
            <span className={css.savingsMuted}>{t('sediment.mode')}</span>
            <select
              aria-label={t('sediment.mode')}
              value={sedimentMode}
              disabled={disabled || !sedimentEnabled}
              onChange={(event) => {
                const mode = event.currentTarget.value as SedimentMode
                settle(() => saveSedimentMode(mode))
              }}
            >
              <option value="mechanical">{t('sediment.mechanical')}</option>
              <option value="llm-first">{t('sediment.llmFirst')}</option>
            </select>
            {sedimentMode === 'llm-first' && !sedimentRouteConfigured ? (
              <div className={css.autoCompactRisk} role="note">
                {t('sediment.modeNeedsRoute')}{' '}
                <a className={css.anchorLink} href="#context-compression-routing">{t('sediment.goRouting')}</a>
              </div>
            ) : null}
          </div>
        ))}
        {row('forward', switchFor('forward', forwardEnabled, false, saveForward), false, (
          <div className={css.savingsMuted}>{t('capabilities.forward.note')}</div>
        ))}
        {row('monitor-panel', switchFor('monitor-panel', monitorPanel, false, saveMonitorPanel), false)}
        {row('dedupe', switchFor('dedupe', presetOptions?.dedupeToolResults === true, !tokenpilot,
          next => savePresetOptions({ dedupeToolResults: next })), !tokenpilot)}
        {row('summary-locator', switchFor('summary-locator', presetOptions?.summaryLocator === true, !tokenpilot,
          next => savePresetOptions({ summaryLocator: next })), !tokenpilot)}
        {row('prefix-stabilizer', switchFor('prefix-stabilizer', presetOptions?.prefixStabilizer === true, !tokenpilot,
          next => savePresetOptions({ prefixStabilizer: next })), !tokenpilot)}
        {row('read-state', switchFor('read-state', presetOptions?.readState === true, !tokenpilot,
          next => savePresetOptions({ readState: next })), !tokenpilot)}
        {row('card-merge', (
          <span className={css.savingsMuted}>
            {cardMerge?.enabled === true ? t('capabilities.on') : t('capabilities.off')}
          </span>
        ), true, (
          <div className={css.savingsMuted}>
            {t('capabilities.cardMergeKnobs')
              .replace('{maxCards}', String(cardMerge?.mergeMaxCards ?? '—'))
              .replace('{minTokens}', String(cardMerge?.mergeMinTokens ?? '—'))
              .replace('{breakEven}', String(cardMerge?.mergeBreakEven ?? '—'))}
          </div>
        ))}
      </tbody>
    </table>
  )
}
