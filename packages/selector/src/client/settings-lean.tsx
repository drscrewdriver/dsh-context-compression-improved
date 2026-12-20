/**
 * G 组：lean 等效层（plan cci-breakpoint-hot-compression Phase 6, task_63；
 * spec §五 F6）。
 *
 * The savings tier is two different costs, and the widget says which is which:
 *
 *   - the compact ratio / headroom live in the ROW config → restart required;
 *   - the tool mask and the two prompt sections take effect on the next
 *     assembly (immediate).
 *
 * The deny list is a free-text list because the runtime drops unknown names
 * with a warn, and the per-name badges come from the live read-back
 * (`trimmed` / `blocked`): a name the Host will not mask must never render as
 * done. When no read-back is available the badges say so instead of guessing.
 *
 * @module dsh-context-compression-improved/client/settings-lean
 */
import { useEffect, useState } from 'react'
import css from './CompressionProfileSelector.module.css'
import type { SedimentSettingsPatch } from '../runtime/types.ts'
import type { ContextCompressionLocaleKey } from './locales.ts'

/** The exposed leasn subset, in the same shape the settings document stores it. */
export interface LeanValues {
  readonly leanSurface: 'auto' | 'on' | 'off'
  readonly leanPromptFree: boolean
  readonly leanToolDeny: readonly string[]
  readonly leanCompactRatio: number
  readonly leanCompactImmediate: boolean
  readonly leanNoPtc: boolean
}

/** Live mask read-back, when the client has one. */
export interface LeanMaskReadback {
  readonly trimmed: readonly string[]
  readonly blocked: readonly string[]
  readonly skipped: readonly string[]
}

export interface SettingsLeanProps {
  readonly values: LeanValues
  readonly disabled: boolean
  readonly save: (patch: SedimentSettingsPatch) => Promise<void>
  readonly settle: (operation: () => Promise<void>) => void
  readonly t: (key: ContextCompressionLocaleKey) => string
  /** Real outcome of the last `tools.restrict`; absent = not reported yet. */
  readonly mask?: LeanMaskReadback
}

/** Bounds mirrored from the settings boundary. */
export const LEAN_UI_BOUNDS = {
  ratio: { min: 0.15, max: 0.40 },
  denyMax: 16,
} as const

const SURFACE_VALUES = ['auto', 'on', 'off'] as const

/** Parse a comma/newline separated deny list into a normalized array. */
export function parseDenyList(input: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of input.split(/[\s,，]+/u)) {
    const name = raw.trim()
    if (name === '' || seen.has(name)) continue
    seen.add(name)
    out.push(name)
  }
  return out
}

export function SettingsLean({ values, disabled, save, settle, t, mask }: SettingsLeanProps) {
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<LeanValues>(values)
  const [denyText, setDenyText] = useState(values.leanToolDeny.join('\n'))

  useEffect(() => { setDraft(values) }, [values])
  useEffect(() => { setDenyText(values.leanToolDeny.join('\n')) }, [values.leanToolDeny])

  const commit = (patch: SedimentSettingsPatch): void => {
    setError(null)
    settle(() => save(patch))
  }

  const badge = (name: string): string | undefined => {
    if (mask === undefined) return undefined
    if (mask.trimmed.includes(name)) return t('lean.masked')
    if (mask.blocked.includes(name)) return t('lean.unmaskable')
    if (mask.skipped.includes(name)) return t('lean.unknown')
    return t('lean.pending')
  }

  const names = parseDenyList(denyText)

  return (
    <section aria-labelledby="context-compression-lean-title">
      <h3 id="context-compression-lean-title" className={css.autoCompactTitle}>{t('lean.title')}</h3>
      <p className={css.customNote}>{t('lean.description')}</p>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <span style={{ minWidth: 220 }}>{t('lean.surfaceLabel')}</span>
        <select
          value={draft.leanSurface}
          disabled={disabled}
          aria-label={t('lean.surfaceLabel')}
          onChange={(event) => { commit({ leanSurface: event.currentTarget.value as LeanValues['leanSurface'] }) }}
        >
          {SURFACE_VALUES.map(value => (
            <option key={value} value={value}>{t(`lean.surface.${value}` as ContextCompressionLocaleKey)}</option>
          ))}
        </select>
      </label>
      <p className={css.savingsMuted}>{t('lean.surfaceHint')}</p>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <span style={{ minWidth: 220 }}>{t('lean.ratioLabel')}</span>
        <input
          type="number"
          min={LEAN_UI_BOUNDS.ratio.min}
          max={LEAN_UI_BOUNDS.ratio.max}
          step={0.05}
          value={draft.leanCompactRatio}
          disabled={disabled}
          aria-label={t('lean.ratioLabel')}
          onChange={(event) => {
            setDraft(current => ({ ...current, leanCompactRatio: Number(event.currentTarget.value) }))
          }}
          onBlur={() => {
            const next = Number(draft.leanCompactRatio)
            if (!Number.isFinite(next) || next < LEAN_UI_BOUNDS.ratio.min || next > LEAN_UI_BOUNDS.ratio.max) {
              setError(`${t('lean.ratioLabel')}: ${LEAN_UI_BOUNDS.ratio.min}..${LEAN_UI_BOUNDS.ratio.max}`)
              setDraft(current => ({ ...current, leanCompactRatio: values.leanCompactRatio }))
              return
            }
            if (next !== values.leanCompactRatio) commit({ leanCompactRatio: next })
          }}
        />
      </label>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <input
          type="checkbox"
          checked={draft.leanPromptFree}
          disabled={disabled}
          aria-label={t('lean.promptFreeLabel')}
          onChange={(event) => { commit({ leanPromptFree: event.currentTarget.checked }) }}
        />
        <span>{t('lean.promptFreeLabel')}</span>
        <span className={css.savingsMuted}>{t('lean.promptFreeHint')}</span>
      </label>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <input
          type="checkbox"
          checked={draft.leanCompactImmediate}
          disabled={disabled}
          aria-label={t('lean.immediateLabel')}
          onChange={(event) => { commit({ leanCompactImmediate: event.currentTarget.checked }) }}
        />
        <span>{t('lean.immediateLabel')}</span>
        <span className={css.savingsMuted}>{t('lean.immediateHint')}</span>
      </label>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <input
          type="checkbox"
          checked={draft.leanNoPtc}
          disabled={disabled}
          aria-label={t('lean.noPtcLabel')}
          onChange={(event) => { commit({ leanNoPtc: event.currentTarget.checked }) }}
        />
        <span>{t('lean.noPtcLabel')}</span>
        <span className={css.savingsMuted}>{t('lean.noPtcHint')}</span>
      </label>

      <label style={{ display: 'block', marginBottom: 4 }}>
        <span style={{ minWidth: 220, display: 'inline-block' }}>{t('lean.denyLabel')}</span>
        <textarea
          rows={4}
          value={denyText}
          disabled={disabled}
          aria-label={t('lean.denyLabel')}
          style={{ width: '100%', fontFamily: 'monospace' }}
          onChange={(event) => { setDenyText(event.currentTarget.value) }}
          onBlur={() => {
            const next = parseDenyList(denyText)
            if (next.length > LEAN_UI_BOUNDS.denyMax) {
              setError(`${t('lean.denyLabel')}: ≤${LEAN_UI_BOUNDS.denyMax}`)
              setDenyText(values.leanToolDeny.join('\n'))
              return
            }
            setDenyText(next.join('\n'))
            if (next.join('\n') !== values.leanToolDeny.join('\n')) commit({ leanToolDeny: next })
          }}
        />
      </label>
      <ul style={{ margin: '4px 0 8px', paddingLeft: 20 }}>
        {names.map(name => {
          const label = badge(name)
          return (
            <li key={name} style={{ fontFamily: 'monospace', fontSize: 12 }}>
              {name}
              {label === undefined ? ` — ${t('lean.maskUnavailable')}` : ` — ${label}`}
            </li>
          )
        })}
      </ul>
      <p className={css.savingsMuted}>{t('lean.denyHint')}</p>
      <p className={css.savingsMuted}>{t('lean.restartHint')}</p>
      <p className={css.savingsMuted}>{t('lean.notSidecar')}</p>
      {error === null ? null : <p className={css.error} role="alert">{error}</p>}
    </section>
  )
}