/**
 * H 组：断点预压缩的缓存/落卡参数（plan cci-breakpoint-hot-compression
 * checklist S2；spec B6）。
 *
 * These eight keys were runtime-only until S2: the pre-computation pipeline
 * existed and was tested, but the settings page could not reach it. The widget
 * keeps the SAME wording order as the spec table, and it says out loud that the
 * container keys (`segmentPrecompute` / `segmentApplyAt`) decide whether anything
 * happens at all — every other field is a cost bound on that pipeline.
 *
 * Bounds mirror the settings boundary (`config.ts`): an out-of-range value is a
 * named-field error here instead of a rejected composition bundle later.
 *
 * @module dsh-context-compression-improved/client/settings-segment
 */
import { useEffect, useState } from 'react'
import css from './CompressionProfileSelector.module.css'
import type { SedimentSettingsPatch } from '../runtime/types.ts'
import type { ContextCompressionLocaleKey } from './locales.ts'

/** The exposed segment subset, in the same shape the settings document stores it. */
export interface SegmentValues {
  readonly segmentPrecompute: boolean
  readonly segmentApplyAt: 'turn-end' | 'pre-step' | 'off'
  readonly segmentTtlMs: number
  readonly segmentCacheMax: number
  readonly segmentDiskCache: boolean
  readonly segmentMinTokens: number
  readonly segmentCacheGate: 'strict' | 'off'
  readonly segmentMaxPerTurn: number
}

export interface SettingsSegmentProps {
  readonly values: SegmentValues
  readonly disabled: boolean
  readonly save: (patch: SedimentSettingsPatch) => Promise<void>
  readonly settle: (operation: () => Promise<void>) => void
  readonly t: (key: ContextCompressionLocaleKey) => string
}

/** Bounds mirrored from the settings boundary (`config.ts`). */
export const SEGMENT_UI_BOUNDS = {
  segmentTtlMs: { min: 60_000, max: 21_600_000 },
  segmentCacheMax: { min: 1, max: 64 },
  segmentMinTokens: { min: 1_000, max: 100_000 },
  segmentMaxPerTurn: { min: 0, max: 8 },
} as const

const APPLY_AT_VALUES = ['turn-end', 'pre-step', 'off'] as const
const GATE_VALUES = ['strict', 'off'] as const

/** Clamp a numeric field into its documented range; `undefined` = out of range. */
export function clampSegmentNumber(field: keyof typeof SEGMENT_UI_BOUNDS, raw: number): number | undefined {
  const bounds = SEGMENT_UI_BOUNDS[field]
  if (!Number.isFinite(raw) || !Number.isInteger(raw)) return undefined
  if (raw < bounds.min || raw > bounds.max) return undefined
  return raw
}

export function SettingsSegment({ values, disabled, save, settle, t }: SettingsSegmentProps) {
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<SegmentValues>(values)

  useEffect(() => { setDraft(values) }, [values])

  const commit = (patch: SedimentSettingsPatch): void => {
    setError(null)
    settle(() => save(patch))
  }

  const numberField = (
    key: 'segmentTtlMs' | 'segmentCacheMax' | 'segmentMinTokens' | 'segmentMaxPerTurn',
    labelKey: ContextCompressionLocaleKey,
  ) => (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
      <span style={{ minWidth: 260 }}>{t(labelKey)}</span>
      <input
        type="number"
        min={SEGMENT_UI_BOUNDS[key].min}
        max={SEGMENT_UI_BOUNDS[key].max}
        step={1}
        value={draft[key]}
        disabled={disabled}
        aria-label={t(labelKey)}
        onChange={(event) => { setDraft(current => ({ ...current, [key]: Number(event.currentTarget.value) })) }}
        onBlur={() => {
          const next = clampSegmentNumber(key, Number(draft[key]))
          if (next === undefined) {
            setError(`${t(labelKey)}: ${SEGMENT_UI_BOUNDS[key].min}..${SEGMENT_UI_BOUNDS[key].max}`)
            setDraft(current => ({ ...current, [key]: values[key] }))
            return
          }
          if (next !== values[key]) commit({ [key]: next })
        }}
      />
    </label>
  )

  return (
    <section aria-labelledby="context-compression-segment-title">
      <h3 id="context-compression-segment-title" className={css.autoCompactTitle}>{t('segment.title')}</h3>
      <p className={css.customNote}>{t('segment.description')}</p>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <input
          type="checkbox"
          checked={draft.segmentPrecompute}
          disabled={disabled}
          aria-label={t('segment.precomputeLabel')}
          onChange={(event) => { commit({ segmentPrecompute: event.currentTarget.checked }) }}
        />
        <span>{t('segment.precomputeLabel')}</span>
        <span className={css.savingsMuted}>{t('segment.precomputeHint')}</span>
      </label>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <span style={{ minWidth: 260 }}>{t('segment.applyAtLabel')}</span>
        <select
          value={draft.segmentApplyAt}
          disabled={disabled}
          aria-label={t('segment.applyAtLabel')}
          onChange={(event) => { commit({ segmentApplyAt: event.currentTarget.value as SegmentValues['segmentApplyAt'] }) }}
        >
          {APPLY_AT_VALUES.map(value => (
            <option key={value} value={value}>
              {t(`segment.applyAt.${value}` as ContextCompressionLocaleKey)}
            </option>
          ))}
        </select>
      </label>
      <p className={css.savingsMuted}>{t('segment.applyAtHint')}</p>

      {numberField('segmentMinTokens', 'segment.minTokensLabel')}
      {numberField('segmentMaxPerTurn', 'segment.maxPerTurnLabel')}
      {numberField('segmentTtlMs', 'segment.ttlLabel')}
      {numberField('segmentCacheMax', 'segment.cacheMaxLabel')}

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <input
          type="checkbox"
          checked={draft.segmentDiskCache}
          disabled={disabled}
          aria-label={t('segment.diskCacheLabel')}
          onChange={(event) => { commit({ segmentDiskCache: event.currentTarget.checked }) }}
        />
        <span>{t('segment.diskCacheLabel')}</span>
        <span className={css.savingsMuted}>{t('segment.diskCacheHint')}</span>
      </label>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <span style={{ minWidth: 260 }}>{t('segment.gateLabel')}</span>
        <select
          value={draft.segmentCacheGate}
          disabled={disabled}
          aria-label={t('segment.gateLabel')}
          onChange={(event) => { commit({ segmentCacheGate: event.currentTarget.value as SegmentValues['segmentCacheGate'] }) }}
        >
          {GATE_VALUES.map(value => (
            <option key={value} value={value}>
              {t(`segment.gate.${value}` as ContextCompressionLocaleKey)}
            </option>
          ))}
        </select>
      </label>
      <p className={css.savingsMuted}>{t('segment.gateHint')}</p>

      <p className={css.savingsMuted}>{t('segment.restartHint')}</p>
      <p className={css.savingsMuted}>{t('segment.notSidecar')}</p>
      {error === null ? null : <p className={css.error} role="alert">{error}</p>}
    </section>
  )
}