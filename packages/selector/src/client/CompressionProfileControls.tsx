/**
 * CompressionProfileControls: dropdown selector for compression profiles,
 * plus AutoCompactThresholdControls and CodeSkeletonControls sub-components.
 *
 * Extracted from CompressionProfileSelector.tsx to reduce god-module size.
 *
 * @module dsh-context-compression-improved/client/CompressionProfileControls
 */

import { useEffect, useId, useState } from 'react'
import { IconChevronDownOutlineMedium, Menu } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ContextCompressionLocaleKey } from './locales.ts'
import css from './CompressionProfileSelector.module.css'
import {
  AUTO_COMPACT_THRESHOLD_LIMITS,
  COMPRESSION_PROFILES,
  isValidAutoCompactThresholdPercent,
  type CompressionProfile,
  type CustomCompressionPolicyV3,
  type SedimentSettings,
} from '../profiles.ts'
import type { CompressionProfileSelectorProps } from './CompressionProfileSelector.tsx'
import { CustomPolicyEditor, editableCustom } from './CustomPolicyEditor.tsx'
import { mountStarRow } from './star-row-copy'

export function CompressionProfileControls({
  useCompression, select, saveCustom, resetCustom, savePtcCustom, resetPtcCustom, t, showCustomEditor,
}: CompressionProfileSelectorProps & { showCustomEditor: boolean }) {
  const state = useCompression(snapshot => snapshot)
  // Harness 0.1.5 dropped browser-side agentPreset from session summaries; see
  // the section component note. Only Minimal used to block initial
  // configuration, and that signal is no longer available client-side.
  const contextCompressionAvailable = true
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [draft, setDraft] = useState<CustomCompressionPolicyV3 | null>(null)
  const [ptcDraft, setPtcDraft] = useState<CustomCompressionPolicyV3 | null>(null)
  const unavailableId = useId()
  const current = state.value?.profile ?? 'balanced'
  useEffect(() => {
    if (state.status === 'ready' && state.writable && contextCompressionAvailable) return
    setOpen(false)
  }, [contextCompressionAvailable, state.status, state.writable])
  useEffect(() => {
    const custom = state.value?.custom
    setDraft((current === 'custom' || current === 'tokenpilot-inspired') && custom !== undefined ? editableCustom(custom) : null)
  }, [current, state.value?.custom])
  useEffect(() => {
    const ptcCustom = state.value?.ptcCustom
    setPtcDraft(current === 'ptc' && ptcCustom !== undefined ? editableCustom(ptcCustom) : null)
  }, [current, state.value?.ptcCustom])
  if (state.status === 'unavailable') return null
  const busy = state.status === 'loading' || saving
  const label = busy ? t('status.loading') : t(`profile.${current}`)
  return (
    <div className={css.root}>
      <Menu
        open={open && contextCompressionAvailable}
        onClose={() => { setOpen(false) }}
        selectedId={current}
        items={COMPRESSION_PROFILES.map(profile => ({
          id: profile,
          label: (
            <span className={css.menuCopy}>
              <span className={css.menuTitle}>{t(`profile.${profile}`)}</span>
              <span className={css.menuDetail}>{t(`detail.${profile}`)}</span>
            </span>
          ),
        }))}
        onSelect={(id) => {
          setOpen(false)
          if (id === current || !COMPRESSION_PROFILES.includes(id as CompressionProfile)) return
          setSaveError(null)
          setSaving(true)
          void select(id as CompressionProfile).then(
            () => { setSaving(false) },
            (error: unknown) => {
              setSaving(false)
              setSaveError(error instanceof Error && error.message !== '' ? error.message : t('status.saveFailed'))
            },
          )
        }}
        align="start"
        portal
        anchor={(
          <button
            type="button"
            className={css.button}
            aria-haspopup="menu"
            aria-expanded={open && contextCompressionAvailable}
            aria-describedby={contextCompressionAvailable ? undefined : unavailableId}
            disabled={busy || !state.writable || !contextCompressionAvailable}
            onClick={() => { setOpen(value => !value) }}
          >
            <span className={css.copy}>
              <span className={css.label}>{t('label')}</span>
              <span className={css.value}>{label}</span>
            </span>
            <IconChevronDownOutlineMedium className={css.chevron} />
          </button>
        )}
      />
      {contextCompressionAvailable ? null : (
        <div id={unavailableId} className={css.unavailable} role="status">
          {t('status.minimalUnavailable')}
        </div>
      )}
      <div className={css.pricing}>{t('pricing.disclosure')}</div>
      <div className={css.settingsHint}>
        {t('autoCompact.summaryHint').replace('{percent}', String(state.value?.autoCompact?.thresholdPercent ?? AUTO_COMPACT_THRESHOLD_LIMITS.default))}
      </div>
      {current !== 'custom' && current !== 'tokenpilot-inspired' || showCustomEditor ? null : (
        <div className={css.settingsHint}>{t('custom.settingsHint')}</div>
      )}
      {current !== 'custom' && current !== 'tokenpilot-inspired' || draft === null || !showCustomEditor ? null : (
        <CustomPolicyEditor
          value={draft}
          disabled={busy || !state.writable || !contextCompressionAvailable}
          setValue={setDraft}
          save={() => saveCustom(structuredClone(draft))}
          reset={resetCustom}
          settle={(operation) => {
            setSaveError(null)
            setSaving(true)
            void operation().then(
              () => { setSaving(false) },
              (error: unknown) => {
                setSaving(false)
                setSaveError(error instanceof Error && error.message !== '' ? error.message : t('status.saveFailed'))
              },
            )
          }}
          t={t}
        />
      )}
      {current !== 'ptc' || ptcDraft === null || !showCustomEditor ? null : (
        <CustomPolicyEditor
          value={ptcDraft}
          disabled={busy || !state.writable || !contextCompressionAvailable}
          setValue={setPtcDraft}
          save={() => savePtcCustom(structuredClone(ptcDraft))}
          reset={resetPtcCustom}
          settle={(operation) => {
            setSaveError(null)
            setSaving(true)
            void operation().then(
              () => { setSaving(false) },
              (error: unknown) => {
                setSaving(false)
                setSaveError(error instanceof Error && error.message !== '' ? error.message : t('status.saveFailed'))
              },
            )
          }}
          t={t}
        />
      )}
      {saveError === null ? null : <div className={css.error} role="alert">{saveError}</div>}
      {/* star 快车道行（单源 _tools/star-row，改副本无效）：卡尾纯 DOM 挂载，随组件重渲染重建 */}
      <span ref={(n) => { if (n && !n.firstChild) n.appendChild(mountStarRow()) }} />
    </div>
  )
}

interface AutoCompactThresholdControlsProps {
  value: number
  disabled: boolean
  save: (thresholdPercent: number) => Promise<void>
  settle: (operation: () => Promise<void>) => void
  t: (key: ContextCompressionLocaleKey) => string
}

/**
 * The authoritative Auto Compact threshold editor for the context-compression
 * section. A typed number input and its save path are kept deliberately simple;
 * values outside the recommended 70–85 band warn without blocking.
 */
export function AutoCompactThresholdControls({ value, disabled, save, settle, t }: AutoCompactThresholdControlsProps) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => { setDraft(String(value)) }, [value])
  const parsed = Number(draft)
  // Number inputs legally produce value-equivalent drafts such as '8e1';
  // only the parsed value needs to be a valid threshold.
  const valid = isValidAutoCompactThresholdPercent(parsed)
  const risk = !valid
    ? 'autoCompact.invalid'
    : parsed < 70 ? 'autoCompact.riskLow'
      : parsed > 85 ? 'autoCompact.riskHigh'
        : undefined
  return (
    <section className={css.autoCompact} aria-labelledby="context-compression-autocompact-title">
      <h3 id="context-compression-autocompact-title" className={css.autoCompactTitle}>{t('autoCompact.title')}</h3>
      <p className={css.customNote}>{t('autoCompact.description')}</p>
      <label className={css.field}>
        <span>{t('autoCompact.inputLabel')}</span>
        <input
          type="number"
          value={draft}
          min={AUTO_COMPACT_THRESHOLD_LIMITS.min}
          max={AUTO_COMPACT_THRESHOLD_LIMITS.max}
          step={AUTO_COMPACT_THRESHOLD_LIMITS.step}
          disabled={disabled}
          aria-invalid={!valid}
          onChange={(event) => { setDraft(event.currentTarget.value) }}
        />
      </label>
      {risk === undefined ? null : (
        <div className={risk === 'autoCompact.invalid' ? css.error : css.autoCompactRisk} role={risk === 'autoCompact.invalid' ? 'alert' : 'note'}>
          {t(risk)}
        </div>
      )}
      <div className={css.actions}>
        <button
          type="button"
          disabled={disabled || !valid || parsed === value}
          onClick={() => { settle(() => save(parsed)) }}
        >
          {t('autoCompact.save')}
        </button>
      </div>
    </section>
  )
}

interface CodeSkeletonControlsProps {
  value: boolean
  disabled: boolean
  save: (enabled: boolean) => Promise<void>
  settle: (operation: () => Promise<void>) => void
  t: (key: ContextCompressionLocaleKey) => string
}

/**
 * The authoritative code-skeleton reducer gate for the context-compression
 * section. Deliberately minimal — an on/off select plus its own save path —
 * because the gate is orthogonal to every profile and carries no parameters.
 */
interface IntentSummaryControlsProps {
  value: boolean
  disabled: boolean
  save: (enabled: boolean) => Promise<void>
  settle: (operation: () => Promise<void>) => void
  t: (key: ContextCompressionLocaleKey) => string
}

/**
 * The turn-tail intent summary fold gate. Same deliberately minimal shape as
 * the code-skeleton gate: an on/off select with its own save path; the fold
 * itself is gated by the growth constants and the per-session /ctx-summary
 * override, none of which belong in this card.
 */
export function IntentSummaryControls({ value, disabled, save, settle, t }: IntentSummaryControlsProps) {
  return (
    <section className={css.autoCompact} aria-labelledby="context-compression-intentsummary-title">
      <h3 id="context-compression-intentsummary-title" className={css.autoCompactTitle}>{t('intentSummary.title')}</h3>
      <p className={css.customNote}>{t('intentSummary.description')}</p>
      <label className={css.field}>
        <span>{t('intentSummary.enabled')}</span>
        <select
          value={value ? 'on' : 'off'}
          disabled={disabled}
          onChange={(event) => { settle(() => save(event.currentTarget.value === 'on')) }}
        >
          <option value="on">{t('intentSummary.enabled.on')}</option>
          <option value="off">{t('intentSummary.enabled.off')}</option>
        </select>
      </label>
    </section>
  )
}

interface MonitorPanelControlsProps {
  value: boolean
  disabled: boolean
  save: (enabled: boolean) => Promise<void>
  settle: (operation: () => Promise<void>) => void
  t: (key: ContextCompressionLocaleKey) => string
}

/**
 * Visibility switch of the floating compression-monitor panel (FAB). The
 * panel itself is a body-level overlay driven by the monitor route; this card
 * only decides whether it mounts.
 */
export function MonitorPanelControls({ value, disabled, save, settle, t }: MonitorPanelControlsProps) {
  return (
    <section className={css.autoCompact} aria-labelledby="context-compression-monitorpanel-title">
      <h3 id="context-compression-monitorpanel-title" className={css.autoCompactTitle}>{t('monitorPanel.title')}</h3>
      <p className={css.customNote}>{t('monitorPanel.description')}</p>
      <label className={css.field}>
        <span>{t('monitorPanel.enabled')}</span>
        <select
          value={value ? 'on' : 'off'}
          disabled={disabled}
          onChange={(event) => { settle(() => save(event.currentTarget.value === 'on')) }}
        >
          <option value="on">{t('monitorPanel.enabled.on')}</option>
          <option value="off">{t('monitorPanel.enabled.off')}</option>
        </select>
      </label>
    </section>
  )
}

export function CodeSkeletonControls({ value, disabled, save, settle, t }: CodeSkeletonControlsProps) {
  return (
    <section className={css.autoCompact} aria-labelledby="context-compression-codeskeleton-title">
      <h3 id="context-compression-codeskeleton-title" className={css.autoCompactTitle}>{t('codeSkeleton.title')}</h3>
      <p className={css.customNote}>{t('codeSkeleton.description')}</p>
      <label className={css.field}>
        <span>{t('codeSkeleton.enabled')}</span>
        <select
          value={value ? 'on' : 'off'}
          disabled={disabled}
          onChange={(event) => { settle(() => save(event.currentTarget.value === 'on')) }}
        >
          <option value="on">{t('codeSkeleton.enabled.on')}</option>
          <option value="off">{t('codeSkeleton.enabled.off')}</option>
        </select>
      </label>
    </section>
  )
}

interface SedimentControlsProps {
  value: boolean
  /** 轮尾折叠的完整配置（来自持久态 sediment）：只用于展示端点现状与费用提示。 */
  fold?: SedimentSettings | undefined
  disabled: boolean
  save: (enabled: boolean) => Promise<void>
  settle: (operation: () => Promise<void>) => void
  t: (key: ContextCompressionLocaleKey) => string
}

/**
 * Turn-tail sedimentation gate (plan cci-sedimentation-triage T3.7): on/off
 * select with the display-impact disclosure in its description (M13) —
 * replaced spans leave the transcript view; originals stay in the log.
 */
export function SedimentControls({ value, fold, disabled, save, settle, t }: SedimentControlsProps) {
  const foldLine = (() => {
    if (fold === undefined) return null
    const mode = fold.foldMode ?? ''
    if (mode === '') return t('llm.route.off')
    const strata = fold.foldStrataModel?.trim() ?? ''
    const local35 = fold.foldLocal35Model?.trim() ?? ''
    if (mode === 'direct') {
      const base = fold.foldBaseUrl?.trim() ?? ''
      const route = [base, strata === '' ? '' : `≤2K: ${strata}`, local35 === '' ? '' : `2–8K: ${local35}`].filter(part => part !== '').join(' · ') || '—'
      return t('llm.route.direct').replace('{route}', route)
    }
    const route = [fold.foldStrataProvider ?? '', strata].filter(part => part !== '').join(' / ') || '—'
    return t('llm.route.host').replace('{route}', route)
  })()
  return (
    <section className={css.autoCompact} aria-labelledby="context-compression-sediment-title">
      <h3 id="context-compression-sediment-title" className={css.autoCompactTitle}>{t('sediment.title')}</h3>
      <p className={css.customNote}>{t('sediment.description')}</p>
      {foldLine === null ? null : <p className={css.customNote}>{t('sediment.enabled')} — {foldLine}</p>}
      <label className={css.field}>
        <span>{t('sediment.enabled')}</span>
        <select
          value={value ? 'on' : 'off'}
          disabled={disabled}
          onChange={(event) => { settle(() => save(event.currentTarget.value === 'on')) }}
        >
          <option value="on">{t('sediment.enabled.on')}</option>
          <option value="off">{t('sediment.enabled.off')}</option>
        </select>
      </label>
    </section>
  )
}
