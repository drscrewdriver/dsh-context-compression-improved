/**
 * A 组前置：状态头（spec §1）。
 *
 * Four chips answering "what is in force right now": profile, trigger water
 * line, net saving, and the sediment mode with its route light. Pure props —
 * the component never reaches for ctx (bundle chain has no hookContext).
 *
 * @module dsh-context-compression-improved/client/settings-status-header
 */
import css from './CompressionProfileSelector.module.css'
import type { ContextCompressionLocaleKey } from './locales.ts'

export interface SettingsStatusHeaderProps {
  readonly profileLabel: string
  readonly thresholdPercent: number
  /** Net saved tokens for the current scope; undefined = no data yet. */
  readonly netSavedTokens?: number | undefined
  readonly mode: 'mechanical' | 'llm-first'
  readonly routeConfigured: boolean
  readonly t: (key: ContextCompressionLocaleKey) => string
}

function fmtTokens(tokens: number | undefined): string {
  if (tokens === undefined || !Number.isFinite(tokens)) return '—'
  if (Math.abs(tokens) >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`
  if (Math.abs(tokens) >= 1_000) return `${(tokens / 1_000).toFixed(1)}K`
  return String(Math.round(tokens))
}

/** The status header: four read-out chips, no controls. */
export function SettingsStatusHeader({ profileLabel, thresholdPercent, netSavedTokens, mode, routeConfigured, t }: SettingsStatusHeaderProps) {
  const chips: Array<{ key: string, label: string, value: string, tone?: 'warn' }> = [
    { key: 'profile', label: t('statusHeader.profile'), value: profileLabel },
    { key: 'threshold', label: t('statusHeader.threshold'), value: `${thresholdPercent}%` },
    { key: 'net', label: t('statusHeader.netSaved'), value: fmtTokens(netSavedTokens) },
    {
      key: 'mode',
      label: t('statusHeader.mode'),
      value: mode === 'llm-first'
        ? (routeConfigured ? t('sediment.llmFirst') : `${t('sediment.llmFirst')} · ${t('statusHeader.routePending')}`)
        : t('sediment.mechanical'),
      ...(mode === 'llm-first' && !routeConfigured ? { tone: 'warn' as const } : {}),
    },
  ]
  return (
    <div className={css.statusHeader} role="group" aria-label={t('statusHeader.title')}>
      {chips.map(chip => (
        <div key={chip.key} className={css.statusChip}>
          <span className={css.statusChipLabel}>{chip.label}</span>
          <span className={chip.tone === 'warn' ? css.autoCompactRisk : css.statusChipValue}>{chip.value}</span>
        </div>
      ))}
    </div>
  )
}
