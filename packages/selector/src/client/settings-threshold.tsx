/**
 * B 组：触发水位（spec §1 / D8）。
 *
 * ONE writable threshold control instead of the three scattered copies: a
 * range slider with quick presets, the EFFECTIVE value beside it, a 600ms
 * debounce so dragging does not write per pixel, and a rollback to the last
 * confirmed value when the write fails.
 *
 * @module dsh-context-compression-improved/client/settings-threshold
 */
import { useEffect, useRef, useState } from 'react'
import css from './CompressionProfileSelector.module.css'
import { AUTO_COMPACT_THRESHOLD_LIMITS } from '../profiles.ts'
import type { ContextCompressionLocaleKey } from './locales.ts'

/** D8: one write per settle, not per pointer move. */
export const THRESHOLD_DEBOUNCE_MS = 600
const QUICK_VALUES = [70, 80, 85] as const

export interface SettingsThresholdProps {
  /** Persisted value (the effective one). */
  readonly value: number
  readonly disabled: boolean
  readonly save: (thresholdPercent: number) => Promise<void>
  readonly settle: (operation: () => Promise<void>) => void
  readonly t: (key: ContextCompressionLocaleKey) => string
}

/** The B group: slider + quick presets + effective chip. */
export function SettingsThreshold({ value, disabled, save, settle, t }: SettingsThresholdProps) {
  const [draft, setDraft] = useState(value)
  const confirmed = useRef(value)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    setDraft(value)
    confirmed.current = value
  }, [value])

  useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current) }, [])

  const commit = (next: number): void => {
    setDraft(next)
    if (timer.current !== null) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      if (next === confirmed.current) return
      settle(() => save(next).then(
        () => { confirmed.current = next },
        (error: unknown) => { setDraft(confirmed.current); throw error },
      ))
    }, THRESHOLD_DEBOUNCE_MS)
  }

  return (
    <section aria-labelledby="context-compression-threshold-title">
      <h3 id="context-compression-threshold-title" className={css.autoCompactTitle}>{t('autoCompact.title')}</h3>
      <p className={css.customNote}>{t('autoCompact.description')}</p>
      <div className={css.thresholdRow}>
        <input
          className={css.thresholdSlider}
          type="range"
          min={AUTO_COMPACT_THRESHOLD_LIMITS.min}
          max={AUTO_COMPACT_THRESHOLD_LIMITS.max}
          step={AUTO_COMPACT_THRESHOLD_LIMITS.step}
          value={draft}
          disabled={disabled}
          aria-label={t('autoCompact.sliderLabel')}
          aria-valuetext={`${draft}%`}
          onChange={(event) => { commit(Number(event.currentTarget.value)) }}
        />
        <span className={css.statusChipValue}>{draft}%</span>
        <span className={css.savingsMuted}>{t('autoCompact.effective')} {value}%</span>
      </div>
      <div className={css.actions}>
        {QUICK_VALUES.map(quick => (
          <button key={quick} type="button" className={css.btnChip} disabled={disabled}
            aria-pressed={draft === quick} onClick={() => { commit(quick) }}>
            {quick}%
          </button>
        ))}
      </div>
      {draft >= 85 ? <p className={css.autoCompactRisk} role="note">{t('autoCompact.riskHigh')}</p> : null}
    </section>
  )
}
