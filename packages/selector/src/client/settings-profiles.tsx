/**
 * A 组：档位选择（spec §1）。
 *
 * Three groups (4 / 3 / 3) instead of one flat 10-card grid: the everyday
 * tiers first, the cost-aware tiers next, and the experimental/comparison
 * tiers behind a collapse so the page's first screen stays decidable.
 *
 * @module dsh-context-compression-improved/client/settings-profiles
 */
import { useState } from 'react'
import css from './CompressionProfileSelector.module.css'
import { COMPRESSION_PROFILES, type CompressionProfile } from '../profiles.ts'
import type { ContextCompressionLocaleKey } from './locales.ts'

/** Group split of the ten profiles, in display order. */
export const PROFILE_GROUPS: ReadonlyArray<{ key: 'main' | 'advanced' | 'experimental', members: readonly CompressionProfile[] }> = [
  { key: 'main', members: ['off', 'native', 'balanced', 'cache-strict'] },
  { key: 'advanced', members: ['savings', 'adaptive', 'tokenpilot-inspired'] },
  { key: 'experimental', members: ['ptc', 'flash-tuned', 'custom'] },
]

export interface SettingsProfilesProps {
  readonly current: CompressionProfile
  readonly disabled: boolean
  readonly select: (profile: CompressionProfile) => void
  readonly t: (key: ContextCompressionLocaleKey) => string
}

/** The A group: grouped profile cards with a collapsible experimental row. */
export function SettingsProfiles({ current, disabled, select, t }: SettingsProfilesProps) {
  const [showExperimental, setShowExperimental] = useState(false)
  return (
    <div>
      {PROFILE_GROUPS.map(group => {
        const collapsed = group.key === 'experimental' && !showExperimental
        return (
          <div key={group.key} className={css.profileGroup}>
            <div className={css.profileGroupHead}>
              <span className={css.profileGroupTitle}>{t(`profileGroup.${group.key}`)}</span>
              {group.key === 'experimental' ? (
                <button type="button" className={css.btnChip} aria-expanded={showExperimental}
                  onClick={() => { setShowExperimental(value => !value) }}>
                  {showExperimental ? t('group.collapse') : t('group.expand')}
                </button>
              ) : null}
            </div>
            {collapsed ? null : (
              <div className={css.profileGrid}>
                {group.members.filter(profile => (COMPRESSION_PROFILES as readonly string[]).includes(profile)).map(profile => {
                  const selected = profile === current
                  return (
                    <button key={profile} type="button" className={css.profileCard} aria-pressed={selected}
                      disabled={disabled} onClick={() => { select(profile) }}>
                      <span className={css.profileCardTop}>
                        <span className={css.profileCardTitle}>{t(`profile.${profile}`)}</span>
                        {selected ? <span className={css.profileCurrent}>{t('profile.current')}</span> : null}
                      </span>
                      <span className={css.profileCardDetail}>{t(`detail.${profile}`)}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
