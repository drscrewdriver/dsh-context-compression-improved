/**
 * Lean-tier activation (plan cci-breakpoint-hot-compression Phase 6, task_57;
 * spec §五 F1/F6).
 *
 * One question, one answer, two callers: the composition-time row config and the
 * runtime pruner/command surfaces must agree on whether the lean tier is on, or
 * the row could say 0.25 while the runtime still applies the takeover bands (two
 * trigger policies braking each other).
 *
 *   `leanSurface: 'on'`            → on
 *   `leanSurface: 'off'`           → off
 *   `leanSurface: 'auto'`/absent   → on iff the resolved profile is `savings`
 *
 * @module runtime/lean/active
 */
import type { CompressionProfile } from '../../profiles.ts'
import { LEAN_DEFAULTS } from '../config.ts'

/** The lean knobs this module reads (a `SedimentSettings` subset). */
export interface LeanSettingsLike {
  readonly leanSurface?: 'auto' | 'on' | 'off'
  readonly leanPromptFree?: boolean
  readonly leanToolDeny?: readonly string[]
  readonly leanCompactRatio?: number
  readonly leanCompactImmediate?: boolean
  readonly leanNoPtc?: boolean
}

/** Effective lean state, safe to serialize into a status line. */
export interface LeanView {
  /** Whether the tier applies to this session right now. */
  readonly active: boolean
  /** The configured surface mode (`auto` when unset). */
  readonly surface: 'auto' | 'on' | 'off'
  /** `leanCompactRatio`, clamped into 0.15..0.40. */
  readonly ratio: number
  /** Whether this plugin's two prompt sections are suppressed. */
  readonly promptFree: boolean
  /** Effective `tools.restrict({deny})` list (fresh array, never the default). */
  readonly deny: readonly string[]
  /** Whether the runtime `compactIfNeeded` override carries the ratio band. */
  readonly compactImmediate: boolean
  /** Whether `tools.presentAs` is forbidden for this tier. */
  readonly noPtc: boolean
  /** Stable machine-readable why (`surface-on` / `surface-off` / `profile-savings` / `profile-other`). */
  readonly reason: string
}

/**
 * Whether the lean tier is active for one profile.
 * @param settings - the resolved sediment section (absent knobs use defaults).
 * @param profile - the resolved compression profile.
 * @returns true when the lean tier applies.
 */
export function leanActive(settings: LeanSettingsLike | undefined, profile: CompressionProfile | undefined): boolean {
  const surface = settings?.leanSurface ?? LEAN_DEFAULTS.leanSurface
  if (surface === 'on') return true
  if (surface === 'off') return false
  return profile === 'savings'
}

/**
 * Resolve every effective lean knob in one pass.
 *
 * Clamping lives here rather than at each consumer: the settings parser already
 * rejects out-of-range values, but the row config is also composed from a
 * document that may have been written by an older version.
 * @param settings - the resolved sediment section.
 * @param profile - the resolved compression profile.
 * @returns the effective view.
 */
export function resolveLeanView(settings: LeanSettingsLike | undefined, profile: CompressionProfile | undefined): LeanView {
  const surface = settings?.leanSurface ?? LEAN_DEFAULTS.leanSurface
  const active = leanActive(settings, profile)
  const rawRatio = settings?.leanCompactRatio
  const ratio = typeof rawRatio === 'number' && Number.isFinite(rawRatio)
    ? Math.min(0.40, Math.max(0.15, rawRatio))
    : LEAN_DEFAULTS.leanCompactRatio
  const configuredDeny = settings?.leanToolDeny
  const deny = configuredDeny === undefined
    ? [...LEAN_DEFAULTS.leanToolDeny]
    : configuredDeny.slice(0, 16)
  return {
    active,
    surface,
    ratio,
    promptFree: active && (settings?.leanPromptFree ?? LEAN_DEFAULTS.leanPromptFree),
    deny: active ? deny : [],
    compactImmediate: active && (settings?.leanCompactImmediate ?? LEAN_DEFAULTS.leanCompactImmediate),
    noPtc: settings?.leanNoPtc ?? LEAN_DEFAULTS.leanNoPtc,
    reason: surface === 'on' ? 'surface-on' : surface === 'off' ? 'surface-off' : profile === 'savings' ? 'profile-savings' : 'profile-other',
  }
}
/** The process-wide default resolved at composition time. */
let globalView: LeanView = resolveLeanView(undefined, undefined)

/** Per-session overrides noted when the pruner freezes a session's settings. */
const sessionViews = new Map<string, LeanView>()

/**
 * Install the process-wide view (called from the plugin entry).
 * @param view - the resolved view for the deployment document.
 */
export function setGlobalLeanView(view: LeanView): void {
  globalView = view
}

/**
 * Note one session's frozen view at `turn/end`.
 * @param sessionId - owning session.
 * @param view - the view resolved from that session's frozen settings.
 */
export function noteSessionLeanView(sessionId: string, view: LeanView): void {
  sessionViews.set(sessionId, view)
}

/**
 * Release a session's override.
 * @param sessionId - disposed session.
 */
export function releaseSessionLeanView(sessionId: string): void {
  sessionViews.delete(sessionId)
}

/**
 * Resolve the view the runtime must honour for one session.
 * @param sessionId - session id, or `undefined` for the process default.
 * @returns the effective lean view.
 */
export function leanViewFor(sessionId: string | undefined): LeanView {
  if (sessionId === undefined) return globalView
  return sessionViews.get(sessionId) ?? globalView
}

/** Reset every registry entry (tests only). */
export function resetLeanViews(): void {
  globalView = resolveLeanView(undefined, undefined)
  sessionViews.clear()
}
