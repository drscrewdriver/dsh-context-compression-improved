/** Browser-safe settings decoding shared by the client entry and node tests. */

import {
  canonicalizeCustomPolicy,
  COMPRESSION_PROFILES,
  DEFAULT_CUSTOM_COMPRESSION_POLICY,
  DEFAULT_PTC_COMPRESSION_POLICY,
  decodeAutoCompactSettings,
  decodeCodeSkeletonSettings,
  decodeMonitorPanelSettings,
  decodePresetOptionsSettings,
  decodeSedimentSettings,
  isCustomCompressionPolicy,
  isPlainRecord,
  migrateLegacyIntentSummary,
  type CompressionProfile,
  type ContextCompressionSettings,
} from '../profiles.ts'

/**
 * Decode one stored context-compression settings document with exactly the
 * runtime schema's strictness: a plain object with only the known top-level keys
 * (`profile`, `custom`, `ptcCustom`, `autoCompact`, `codeSkeleton`, `monitorPanel`,
 * `sediment`, `presetOptions`), a supported profile, a valid Custom
 * document canonicalized to v3 exactly as the runtime resolver would, a
 * strictly-shaped autoCompact section (absent inherits the 80% default), and
 * a strictly-shaped codeSkeleton gate (absent inherits its default). `custom`
 * and `ptcCustom` are absent-inherits-default as well: on the configForms
 * path the Host only exposes the raw entry-config user layer, so a document
 * that stored `profile` alone is a valid partial document. Present-but-invalid
 * sections still reject the whole document (it decodes to `undefined`).
 */
export function decodeSettings(value: unknown): ContextCompressionSettings | undefined {
  if (!isPlainRecord(value)) return undefined
  const keys = Object.keys(value)
  // 'intentSummary' is TOLERATED, never read: the gate retired in v0.20.0, but a
  // settings document written by an older build must still decode (rejecting it
  // would report the whole section unreadable). C2 precedent: retired keys stay
  // in the accepted set and are ignored.
  if (keys.some(key => key !== 'profile' && key !== 'custom' && key !== 'ptcCustom' && key !== 'autoCompact' && key !== 'codeSkeleton' && key !== 'intentSummary' && key !== 'monitorPanel' && key !== 'sediment' && key !== 'presetOptions')) {
    return undefined
  }
  const profile = (value as { profile?: unknown }).profile
  const hasCustom = Object.hasOwn(value, 'custom')
  const customRaw = (value as { custom?: unknown }).custom
  // ABSENT (no own property) → the same Balanced-equivalent default the Host
  // input schema carries. PRESENT → must be a valid policy and is
  // canonicalized to v3; a present `undefined`/`null` is invalid, exactly like
  // the runtime's assertPresentSection (Object.hasOwn).
  const custom = !hasCustom
    ? structuredClone(DEFAULT_CUSTOM_COMPRESSION_POLICY)
    : isCustomCompressionPolicy(customRaw) ? canonicalizeCustomPolicy(customRaw) : undefined
  const hasPtcCustom = Object.hasOwn(value, 'ptcCustom')
  const ptcCustomRaw = (value as { ptcCustom?: unknown }).ptcCustom
  const ptcCustom = !hasPtcCustom
    ? DEFAULT_PTC_COMPRESSION_POLICY
    : isCustomCompressionPolicy(ptcCustomRaw) ? canonicalizeCustomPolicy(ptcCustomRaw) : undefined
  const autoCompact = decodeAutoCompactSettings((value as { autoCompact?: unknown }).autoCompact)
  const codeSkeleton = decodeCodeSkeletonSettings((value as { codeSkeleton?: unknown }).codeSkeleton)
  const monitorPanel = decodeMonitorPanelSettings((value as { monitorPanel?: unknown }).monitorPanel)
  const decodedSediment = decodeSedimentSettings((value as { sediment?: unknown }).sediment)
  // D4: legacy intent-summary -> sediment{enabled, mode:'llm-first'}, derived
  // from the WHOLE raw document (C5) and never written back.
  const sediment = decodedSediment === undefined
    ? undefined
    : migrateLegacyIntentSummary(value, decodedSediment)
  const presetOptions = decodePresetOptionsSettings((value as { presetOptions?: unknown }).presetOptions)
  return typeof profile === 'string'
    && (COMPRESSION_PROFILES as readonly string[]).includes(profile)
    && isCustomCompressionPolicy(custom)
    && ptcCustom !== undefined
    && autoCompact !== undefined
    && codeSkeleton !== undefined
    && monitorPanel !== undefined
    && sediment !== undefined
    ? {
        profile: profile as CompressionProfile,
        custom,
        ptcCustom,
        autoCompact,
        codeSkeleton,
        ...monitorPanel === undefined ? {} : { monitorPanel },
        sediment,
        ...presetOptions === undefined ? {} : { presetOptions },
      }
    : undefined
}
