/**
 * Full-page Settings surface backed by the same durable selector state.
 *
 * Since v0.20.0 this module is ORCHESTRATION ONLY (spec §1, plan A):
 *
 *   status header → A profiles → B threshold → C capabilities → D routing → E advanced
 *
 * Every block is its own component fed by props; the section owns the save
 * plumbing (the `settle` wrapper) and nothing else. The retired
 * turn-tail intent-summary block is gone — a one-time banner explains where
 * it went (localStorage `cci.intent-summary-retired.v1`, D4).
 *
 * @module dsh-context-compression-improved/client/settings-section
 */

import { useEffect, useState } from 'react'
import css from './CompressionProfileSelector.module.css'
import {
  AUTO_COMPACT_THRESHOLD_LIMITS,
  type CompressionProfile,
  type CustomCompressionPolicyV3,
} from '../profiles.ts'
import type { CompressionProfileSelectorProps } from './CompressionProfileSelector.tsx'
import type { ContextCompressionLocaleKey } from './locales.ts'
import { foldChannelReady } from '../runtime/fold-route.ts'
import { SettingsGroup } from './SettingsGroup.tsx'
import { SettingsStatusHeader } from './settings-status-header.tsx'
import { SettingsProfiles } from './settings-profiles.tsx'
import { SettingsThreshold } from './settings-threshold.tsx'
import { SettingsCapabilities } from './settings-capabilities.tsx'
import { SettingsRouting } from './settings-routing.tsx'
import { SettingsTakeover, type TakeoverValues } from './settings-takeover.tsx'
import { SettingsLean, type LeanValues } from './settings-lean.tsx'
import { SettingsSegment, type SegmentValues } from './settings-segment.tsx'
import { LEAN_FALLBACKS, SEGMENT_FALLBACKS, TAKEOVER_FALLBACKS } from '../profiles.ts'
import { SavingsCard } from './savings-card'
import { GuidePanel, GuideRestartButton, guideSteps, isGuideSkipped } from './guide.tsx'
import { CCI_GUIDE_STEPS } from './guide-steps.ts'
import { CustomPolicyEditor, editableCustom } from './CustomPolicyEditor.tsx'
import { mountStarRow } from './star-row-copy'

/** Full-page Settings surface backed by the same durable selector state. */
export function ContextCompressionSettingsSection(props: CompressionProfileSelectorProps) {
  return <SettingsCompressionProfileControls {...props} />
}

/** D4 one-time banner key. */
export const INTENT_RETIRED_FLAG = 'cci.intent-summary-retired.v1'

/**
 * One-time notice for users who had the retired intent-summary gate on.
 *
 * Not a first-run modal (spec §4): it is a dismissible strip at the top of the
 * settings section that says what retired, that the automatic migration went
 * to sediment `llm-first`, and where the endpoint lives now.
 */
export function IntentSummaryRetiredNotice({ t }: { t: (key: ContextCompressionLocaleKey) => string }) {
  const readDismissed = (): boolean => {
    try { return typeof localStorage !== 'undefined' && localStorage.getItem(INTENT_RETIRED_FLAG) === '1' } catch { return false }
  }
  const [dismissed, setDismissed] = useState(readDismissed)
  if (dismissed) return null
  return (
    <section className={css.llmNotice} role="status" aria-labelledby="context-compression-intent-retired-title">
      <h3 id="context-compression-intent-retired-title" className={css.autoCompactTitle}>
        {t('intentRetired.title')}
      </h3>
      <p className={css.customNote}>{t('intentRetired.description')}</p>
      <p className={css.customNote}>
        <a className={css.anchorLink} href="#context-compression-routing">{t('intentRetired.goRouting')}</a>
      </p>
      <button
        type="button"
        className={css.btnChip}
        onClick={() => {
          try { localStorage.setItem(INTENT_RETIRED_FLAG, '1') } catch { /* storage unavailable — hide for this mount */ }
          setDismissed(true)
        }}
      >
        {t('intentRetired.dismiss')}
      </button>
    </section>
  )
}

export function SettingsCompressionProfileControls({
  useCompression, select, saveCustom, resetCustom, savePtcCustom, resetPtcCustom, saveAutoCompact,
  saveCodeSkeleton, saveSediment, saveSedimentPatch, saveSedimentMode, saveForward, saveMonitorPanel,
  savePresetOptions, t,
}: CompressionProfileSelectorProps) {
  const state = useCompression(snapshot => snapshot)
  // Harness 0.1.5 dropped browser-side agentPreset from session summaries, so
  // the old Minimal-preset gate has no data source; the selector stays enabled.
  const selectorAvailable = true
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [draft, setDraft] = useState<CustomCompressionPolicyV3 | null>(null)
  const [ptcDraft, setPtcDraft] = useState<CustomCompressionPolicyV3 | null>(null)
  // 引导开合状态必须在最早的 `return null` 之前声明：hook 顺序对每次渲染恒定。
  const [guideOpen, setGuideOpen] = useState(() => !isGuideSkipped('context-compression'))
  const current = state.value?.profile ?? 'balanced'
  const sediment = state.value?.sediment
  const sedimentMode = sediment?.mode ?? ((sediment?.foldMode ?? '') === '' ? 'mechanical' : 'llm-first')
  // The fold channel also counts as configured when the runtime borrows the
  // estimator route under `llm-first` — see runtime/fold-route.ts.
  const sedimentRouteConfigured = foldChannelReady(sediment, state.value?.presetOptions)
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
  const writable = state.writable && selectorAvailable
  const selectProfile = (profile: CompressionProfile): void => {
    if (!writable || profile === current) return
    setSaveError(null)
    setSaving(true)
    void select(profile).then(
      () => { setSaving(false) },
      (error: unknown) => {
        setSaving(false)
        setSaveError(error instanceof Error && error.message !== '' ? error.message : t('status.saveFailed'))
      },
    )
  }
  const settle = (operation: () => Promise<void>): void => {
    setSaveError(null)
    setSaving(true)
    void operation().then(
      () => { setSaving(false) },
      (error: unknown) => {
        setSaving(false)
        setSaveError(error instanceof Error && error.message !== '' ? error.message : t('status.saveFailed'))
      },
    )
  }
  const threshold = state.value?.autoCompact?.thresholdPercent ?? AUTO_COMPACT_THRESHOLD_LIMITS.default
  const cardMerge = (state.value as { cardMerge?: { enabled?: boolean, mergeMaxCards?: number, mergeMinTokens?: number, mergeBreakEven?: number } } | undefined)?.cardMerge
  // Group F values: the persisted takeover keys with the shipped defaults
  // filled in, so the widget always edits a complete band (never `undefined`).
  const lean: LeanValues = {
    leanSurface: sediment?.leanSurface ?? LEAN_FALLBACKS.leanSurface,
    leanPromptFree: sediment?.leanPromptFree ?? LEAN_FALLBACKS.leanPromptFree,
    leanToolDeny: sediment?.leanToolDeny ?? [...LEAN_FALLBACKS.leanToolDeny],
    leanCompactRatio: sediment?.leanCompactRatio ?? LEAN_FALLBACKS.leanCompactRatio,
    leanCompactImmediate: sediment?.leanCompactImmediate ?? LEAN_FALLBACKS.leanCompactImmediate,
    leanNoPtc: sediment?.leanNoPtc ?? LEAN_FALLBACKS.leanNoPtc,
  }

  const segment: SegmentValues = {
    segmentPrecompute: sediment?.segmentPrecompute ?? SEGMENT_FALLBACKS.segmentPrecompute,
    segmentApplyAt: sediment?.segmentApplyAt ?? SEGMENT_FALLBACKS.segmentApplyAt,
    segmentTtlMs: sediment?.segmentTtlMs ?? SEGMENT_FALLBACKS.segmentTtlMs,
    segmentCacheMax: sediment?.segmentCacheMax ?? SEGMENT_FALLBACKS.segmentCacheMax,
    segmentDiskCache: sediment?.segmentDiskCache ?? SEGMENT_FALLBACKS.segmentDiskCache,
    segmentMinTokens: sediment?.segmentMinTokens ?? SEGMENT_FALLBACKS.segmentMinTokens,
    segmentCacheGate: sediment?.segmentCacheGate ?? SEGMENT_FALLBACKS.segmentCacheGate,
    segmentMaxPerTurn: sediment?.segmentMaxPerTurn ?? SEGMENT_FALLBACKS.segmentMaxPerTurn,
  }

  const takeover: TakeoverValues = {
    compactTakeover: sediment?.compactTakeover ?? TAKEOVER_FALLBACKS.compactTakeover,
    compactTriggerTokens: sediment?.compactTriggerTokens ?? TAKEOVER_FALLBACKS.compactTriggerTokens,
    compactUrgentTokens: sediment?.compactUrgentTokens ?? TAKEOVER_FALLBACKS.compactUrgentTokens,
    compactUpgradeConfirmed: sediment?.compactUpgradeConfirmed ?? TAKEOVER_FALLBACKS.compactUpgradeConfirmed,
    compactRetainTokens: sediment?.compactRetainTokens ?? TAKEOVER_FALLBACKS.compactRetainTokens,
    compactHeadroomTokens: sediment?.compactHeadroomTokens ?? TAKEOVER_FALLBACKS.compactHeadroomTokens,
    compactThresholdPercent: sediment?.compactThresholdPercent ?? TAKEOVER_FALLBACKS.compactThresholdPercent,
    compactBoundarySnap: sediment?.compactBoundarySnap ?? TAKEOVER_FALLBACKS.compactBoundarySnap,
    compactEarlyRequiresCoverage: sediment?.compactEarlyRequiresCoverage
      ?? TAKEOVER_FALLBACKS.compactEarlyRequiresCoverage,
    takeoverThrottleMs: sediment?.takeoverThrottleMs ?? TAKEOVER_FALLBACKS.takeoverThrottleMs,
    takeoverMaxPerTurn: sediment?.takeoverMaxPerTurn ?? TAKEOVER_FALLBACKS.takeoverMaxPerTurn,
  }

  return (
    <section className={css.settingsSection}>
      <h2 className={css.settingsTitle}>{t('settings.title')}</h2>
      <p className={css.settingsDescription}>{t('settings.description')}</p>
      {/* 引导重启入口放在设置面上方：贴士也渲染在同一位置，跳过之后一眼就能重开。 */}
      <p className={css.guideRestartRow}>
        <GuideRestartButton ns="context-compression" onOpen={() => { setGuideOpen(true) }} />
      </p>
      {guideOpen && (
        <GuidePanel
          ns="context-compression"
          steps={guideSteps(CCI_GUIDE_STEPS)}
          onClose={() => { setGuideOpen(false) }}
        />
      )}
      <IntentSummaryRetiredNotice t={t} />
      <SettingsStatusHeader
        profileLabel={t(`profile.${current}`)}
        thresholdPercent={threshold}
        netSavedTokens={undefined}
        mode={sedimentMode}
        routeConfigured={sedimentRouteConfigured}
        t={t}
      />
      <SettingsGroup title={t('group.profiles')} defaultOpen>
        <SettingsProfiles
          current={current}
          disabled={busy || !writable}
          select={selectProfile}
          t={t}
        />
      </SettingsGroup>
      <SettingsGroup title={t('group.threshold')} defaultOpen>
        <SettingsThreshold
          value={threshold}
          disabled={busy || !writable}
          save={saveAutoCompact}
          settle={settle}
          t={t}
        />
      </SettingsGroup>
      <SettingsGroup title={t('group.capabilities')} defaultOpen>
        <SettingsCapabilities
          profile={current}
          codeSkeleton={state.value?.codeSkeleton?.enabled ?? false}
          sedimentEnabled={sediment?.enabled ?? false}
          sedimentMode={sedimentMode}
          sedimentRouteConfigured={sedimentRouteConfigured}
          forwardEnabled={sediment?.forwardEnabled !== false}
          monitorPanel={state.value?.monitorPanel?.enabled ?? false}
          presetOptions={state.value?.presetOptions}
          cardMerge={cardMerge}
          disabled={busy || !writable}
          saveCodeSkeleton={saveCodeSkeleton}
          saveSediment={saveSediment}
          saveSedimentMode={saveSedimentMode}
          saveForward={saveForward}
          saveMonitorPanel={saveMonitorPanel}
          savePresetOptions={savePresetOptions}
          settle={settle}
          t={t}
        />
      </SettingsGroup>
      <SettingsGroup title={t('group.routing')} defaultOpen>
        <SettingsRouting
          profile={current}
          presetOptions={state.value?.presetOptions}
          sediment={sediment}
          mode={sedimentMode}
          disabled={busy || !writable}
          savePresetOptions={savePresetOptions}
          settle={settle}
          t={t}
        />
      </SettingsGroup>
      <SettingsGroup title={t('group.advanced')} defaultOpen>
        <SavingsCard t={t} />
        <div className={css.pricing}>{t('pricing.disclosure')}</div>
        {current !== 'custom' && current !== 'tokenpilot-inspired' || draft === null || !writable ? null : (
          <CustomPolicyEditor value={draft} disabled={busy} setValue={setDraft}
            save={() => saveCustom(structuredClone(draft))}
            reset={async () => {
              // E group: destructive reset asks once (RiskConfirmation behaviour,
              // native confirm keeps the dependency surface unchanged).
              try {
                if (typeof window !== 'undefined' && window.confirm(t('custom.resetConfirm'))) resetCustom()
              } catch { /* confirm unavailable — treat as dismissed */ }
            }}
            settle={settle} t={t} />
        )}
        {current !== 'ptc' || ptcDraft === null || !writable ? null : (
          <CustomPolicyEditor value={ptcDraft} disabled={busy} setValue={setPtcDraft}
            save={() => savePtcCustom(structuredClone(ptcDraft))} reset={resetPtcCustom} settle={settle} t={t} />
        )}
      </SettingsGroup>
      {/* F 组：全量压缩接管（digestEnabled 总开关 + 十一键），放在最后：
          它只在 digest 打开后才改变行为，前面的 A–E 都是常规配置。 */}
      <SettingsGroup title={t('group.takeover')} defaultOpen={false}>
        <SettingsTakeover
          digestEnabled={sediment?.digestEnabled === true}
          values={takeover}
          disabled={busy || !writable}
          save={saveSedimentPatch}
          settle={settle}
          t={t}
        />
      </SettingsGroup>
      {/* G 组：lean 等效层（节省档）。放在接管之后：它是与块四互斥的另一套触发政策。 */}
      <SettingsGroup title={t('group.lean')} defaultOpen={false}>
        <SettingsLean
          values={lean}
          disabled={busy || !writable}
          save={saveSedimentPatch}
          settle={settle}
          t={t}
        />
      </SettingsGroup>
      {/* H 组：断点预压缩的缓存/落卡参数（checklist S2）。放在最后：它是
          块二那条管线的代价上界，容器开关关掉时其余字段都不生效。 */}
      <SettingsGroup title={t('group.segment')} defaultOpen={false}>
        <SettingsSegment
          values={segment}
          disabled={busy || !writable}
          save={saveSedimentPatch}
          settle={settle}
          t={t}
        />
      </SettingsGroup>
      {saveError === null ? null : <div className={css.error} role="alert">{saveError}</div>}
      {/* star 快车道行（单源 _tools/star-row，改副本无效）：卡尾纯 DOM 挂载，随组件重渲染重建。
          Must live on the ACTIVE settings section: CompressionProfileControls
          (where this ref originally lived) is not registered in any slot and is
          tree-shaken out of the client bundle. */}
      <span ref={(n) => { if (n && !n.firstChild) n.appendChild(mountStarRow()) }} />
    </section>
  )
}
