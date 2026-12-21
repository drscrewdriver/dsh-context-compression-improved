/**
 * F 组：全量压缩接管（plan cci-breakpoint-hot-compression Phase 4, task_35）。
 *
 * ONE group owns the digest master switch and the eleven takeover keys: the
 * row that the switch swaps in is the same row the bands configure, so
 * splitting them across groups would let a user tune a band nobody reads.
 *
 * Three rules the widget enforces rather than documents:
 *   1. Turning the takeover on asks once (`window.confirm`, the danger copy) —
 *      it changes WHEN the Host compacts, which is not a cosmetic change.
 *   2. An urgent band above the regular 400k ceiling needs the explicit
 *      confirmation bit; without it the field refuses the value and says why,
 *      the same wording the settings boundary throws (D4).
 *   3. The row config (ratio / headroom) lands at COMPOSITION time, so the hint
 *      under it says "restart required", while the bands themselves are live.
 *
 * @module dsh-context-compression-improved/client/settings-takeover
 */
import { useEffect, useState } from 'react'
import css from './CompressionProfileSelector.module.css'
import type { SedimentSettingsPatch } from '../runtime/types.ts'
import type { ContextCompressionLocaleKey } from './locales.ts'

/** The exposed subset, in the same shape the settings document stores it. */
export interface TakeoverValues {
  readonly compactTakeover: boolean
  readonly compactTriggerTokens: number
  readonly compactUrgentTokens: number
  readonly compactUpgradeConfirmed: boolean
  readonly compactRetainTokens: number
  readonly compactHeadroomTokens: number
  readonly compactThresholdPercent: number | null
  readonly compactBoundarySnap: 'natural' | 'round' | 'off'
  readonly compactEarlyRequiresCoverage: boolean
  readonly takeoverThrottleMs: number
  readonly takeoverMaxPerTurn: number
}

export interface SettingsTakeoverProps {
  readonly digestEnabled: boolean
  readonly values: TakeoverValues
  readonly disabled: boolean
  readonly save: (patch: SedimentSettingsPatch) => Promise<void>
  readonly settle: (operation: () => Promise<void>) => void
  readonly t: (key: ContextCompressionLocaleKey) => string
}

/** Bounds mirrored from the settings boundary: the widget refuses what it would. */
export const TAKEOVER_UI_BOUNDS = {
  trigger: { min: 300_000, max: 400_000 },
  urgent: { min: 400_000, max: 500_000 },
  retain: { min: 2_000, max: 200_000 },
  headroom: { min: 0, max: 200_000 },
  percent: { min: 20, max: 90 },
  throttle: { min: 5_000, max: 120_000 },
  maxPerTurn: { min: 1, max: 4 },
} as const

const SNAP_VALUES = ['natural', 'round', 'off'] as const

export function SettingsTakeover({ digestEnabled, values, disabled, save, settle, t }: SettingsTakeoverProps) {
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState(values)

  useEffect(() => { setDraft(values) }, [values])

  const commit = (patch: SedimentSettingsPatch): void => {
    setError(null)
    settle(() => save(patch))
  }

  const numeric = (
    labelKey: ContextCompressionLocaleKey,
    key: keyof TakeoverValues,
    bounds: { readonly min: number; readonly max: number },
  ) => {
    const raw = draft[key]
    const value = typeof raw === 'number' ? raw : bounds.min
    return (
      <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <span style={{ minWidth: 220 }}>{t(labelKey)}</span>
        <input
          type="number"
          min={bounds.min}
          max={bounds.max}
          step={1}
          value={value}
          disabled={disabled}
          aria-label={t(labelKey)}
          onChange={(event) => {
            const next = Number(event.currentTarget.value)
            setDraft(current => ({ ...current, [key]: next }))
          }}
          onBlur={() => {
            const next = Number((draft[key] as number | undefined) ?? bounds.min)
            if (!Number.isSafeInteger(next) || next < bounds.min || next > bounds.max) {
              setError(`${t(labelKey)}: ${bounds.min}..${bounds.max}`)
              setDraft(current => ({ ...current, [key]: values[key] as number }))
              return
            }
            if (key === 'compactUrgentTokens' && next > 400_000 && !draft.compactUpgradeConfirmed) {
              // Same rejection the settings boundary throws (D4): naming the key
              // is what makes the fix obvious.
              setError(t('takeover.upgradeRequired'))
              setDraft(current => ({ ...current, [key]: values[key] as number }))
              return
            }
            if (key === 'compactUrgentTokens' && next <= draft.compactTriggerTokens) {
              setError(t('takeover.urgentAboveTrigger'))
              setDraft(current => ({ ...current, [key]: values[key] as number }))
              return
            }
            if (next !== values[key]) commit({ [key]: next } as SedimentSettingsPatch)
          }}
        />
      </label>
    )
  }

  return (
    <section aria-labelledby="context-compression-takeover-title">
      <h3 id="context-compression-takeover-title" className={css.autoCompactTitle}>{t('takeover.title')}</h3>
      <p className={css.customNote}>{t('takeover.description')}</p>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <input
          type="checkbox"
          checked={digestEnabled}
          disabled={disabled}
          aria-label={t('takeover.digestLabel')}
          onChange={(event) => { commit({ digestEnabled: event.currentTarget.checked }) }}
        />
        <span>{t('takeover.digestLabel')}</span>
        <span className={css.savingsMuted}>{t('takeover.digestHint')}</span>
      </label>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <input
          type="checkbox"
          checked={draft.compactTakeover}
          disabled={disabled}
          aria-label={t('takeover.switchLabel')}
          onChange={(event) => {
            const next = event.currentTarget.checked
            if (next) {
              let confirmed: boolean
              try {
                confirmed = typeof window === 'undefined' ? true : window.confirm(t('takeover.dangerConfirm'))
              } catch { confirmed = true }
              if (!confirmed) return
            }
            commit({ compactTakeover: next })
          }}
        />
        <span>{t('takeover.switchLabel')}</span>
      </label>
      <p className={css.customNote}>{t('takeover.switchHint')}</p>

      {numeric('takeover.triggerLabel', 'compactTriggerTokens', TAKEOVER_UI_BOUNDS.trigger)}
      {numeric('takeover.urgentLabel', 'compactUrgentTokens', TAKEOVER_UI_BOUNDS.urgent)}
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <input
          type="checkbox"
          checked={draft.compactUpgradeConfirmed}
          disabled={disabled}
          aria-label={t('takeover.upgradeLabel')}
          onChange={(event) => { commit({ compactUpgradeConfirmed: event.currentTarget.checked }) }}
        />
        <span>{t('takeover.upgradeLabel')}</span>
        <span className={css.autoCompactRisk} role="note">{t('takeover.upgradeDanger')}</span>
      </label>

      {numeric('takeover.retainLabel', 'compactRetainTokens', TAKEOVER_UI_BOUNDS.retain)}
      {numeric('takeover.headroomLabel', 'compactHeadroomTokens', TAKEOVER_UI_BOUNDS.headroom)}

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <span style={{ minWidth: 220 }}>{t('takeover.ratioLabel')}</span>
        <input
          type="number"
          min={TAKEOVER_UI_BOUNDS.percent.min}
          max={TAKEOVER_UI_BOUNDS.percent.max}
          step={1}
          value={draft.compactThresholdPercent ?? ''}
          placeholder={t('takeover.ratioFollow')}
          disabled={disabled}
          aria-label={t('takeover.ratioLabel')}
          onChange={(event) => {
            const text = event.currentTarget.value
            setDraft(current => ({ ...current, compactThresholdPercent: text === '' ? null : Number(text) }))
          }}
          onBlur={() => {
            const next = draft.compactThresholdPercent
            if (next === null) { commit({ compactThresholdPercent: null }); return }
            if (!Number.isSafeInteger(next) || next < 20 || next > 90) {
              setError(`${t('takeover.ratioLabel')}: 20..90`)
              setDraft(current => ({ ...current, compactThresholdPercent: values.compactThresholdPercent }))
              return
            }
            if (next !== values.compactThresholdPercent) commit({ compactThresholdPercent: next })
          }}
        />
      </label>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <span style={{ minWidth: 220 }}>{t('takeover.snapLabel')}</span>
        <select
          value={draft.compactBoundarySnap}
          disabled={disabled}
          aria-label={t('takeover.snapLabel')}
          onChange={(event) => {
            commit({ compactBoundarySnap: event.currentTarget.value as TakeoverValues['compactBoundarySnap'] })
          }}
        >
          {SNAP_VALUES.map(value => (
            <option key={value} value={value}>{t(`takeover.snap.${value}` as ContextCompressionLocaleKey)}</option>
          ))}
        </select>
      </label>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <input
          type="checkbox"
          checked={draft.compactEarlyRequiresCoverage}
          disabled={disabled}
          aria-label={t('takeover.coverageLabel')}
          onChange={(event) => { commit({ compactEarlyRequiresCoverage: event.currentTarget.checked }) }}
        />
        <span>{t('takeover.coverageLabel')}</span>
        <span className={css.savingsMuted}>{t('takeover.coverageHint')}</span>
      </label>

      {numeric('takeover.throttleLabel', 'takeoverThrottleMs', TAKEOVER_UI_BOUNDS.throttle)}
      {numeric('takeover.maxPerTurnLabel', 'takeoverMaxPerTurn', TAKEOVER_UI_BOUNDS.maxPerTurn)}

      <p className={css.savingsMuted}>{t('takeover.restartHint')}</p>
      <p className={css.savingsMuted}>{t('takeover.notSidecar')}</p>
      {error === null ? null : <p className={css.error} role="alert">{error}</p>}
    </section>
  )
}