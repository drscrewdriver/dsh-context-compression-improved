/**
 * Digest runtime configuration registry.
 *
 * The engine (`dsh-context-compression-improved/compaction`) and the commands
 * run outside the pruner instance that owns the live settings document, so the
 * resolved digest knobs travel through this registry: a process-wide default
 * plus a per-session override noted at every `turn/end`.
 *
 * @module runtime/digest/runtime
 */
import type { CompressionProfile, SedimentSettings } from '../types.ts'

/** Resolved digest knobs (the six keys, all defaulted). */
export interface DigestConfig {
  readonly enabled: boolean
  readonly providerKind: 'aux' | 'main'
  readonly chunkMaxTokens: number
  readonly concurrency: number
  readonly coverageMin: number
  readonly budgetMs: number
}

/** Neutral defaults: everything off, nothing changes for an unconfigured host. */
export const DEFAULT_DIGEST_CONFIG: DigestConfig = Object.freeze({
  enabled: false,
  providerKind: 'aux',
  chunkMaxTokens: 3_500,
  concurrency: 2,
  coverageMin: 0.6,
  budgetMs: 20_000,
})

let globalConfig: DigestConfig = DEFAULT_DIGEST_CONFIG
const sessionConfigs = new Map<string, DigestConfig>()

/** Project the persisted sediment section onto the digest knobs. */
export function digestConfigFromSettings(settings: SedimentSettings | undefined): DigestConfig {
  if (settings === undefined) return DEFAULT_DIGEST_CONFIG
  return {
    enabled: settings.digestEnabled === true,
    providerKind: settings.digestProviderKind === 'main' ? 'main' : 'aux',
    chunkMaxTokens: settings.digestChunkMaxTokens ?? DEFAULT_DIGEST_CONFIG.chunkMaxTokens,
    concurrency: settings.digestConcurrency ?? DEFAULT_DIGEST_CONFIG.concurrency,
    coverageMin: settings.digestCoverageMin ?? DEFAULT_DIGEST_CONFIG.coverageMin,
    budgetMs: settings.digestBudgetMs ?? DEFAULT_DIGEST_CONFIG.budgetMs,
  }
}

/** Install the process-wide default (called from `apply`). */
export function setGlobalDigestConfig(config: DigestConfig): void {
  globalConfig = config
}

/** Note one session's frozen settings at `turn/end`. */
export function noteSessionDigestConfig(sessionId: string, config: DigestConfig): void {
  sessionConfigs.set(sessionId, config)
}

/** Release a session's override (session dispose). */
export function releaseSessionDigestConfig(sessionId: string): void {
  sessionConfigs.delete(sessionId)
}

/** Resolve the knobs the engine must honour for one session. */
export function digestConfigFor(sessionId: string | undefined): DigestConfig {
  if (sessionId === undefined) return globalConfig
  return sessionConfigs.get(sessionId) ?? globalConfig
}

/** The folded settings document last noted for a session (commands need it). */
const sessionSediment = new Map<string, SedimentSettings>()

/** Note the sediment section alongside the knobs. */
export function noteSessionSediment(sessionId: string, sediment: SedimentSettings | undefined): void {
  if (sediment === undefined) sessionSediment.delete(sessionId)
  else sessionSediment.set(sessionId, sediment)
}

/** The sediment section last noted for a session. */
export function sessionSedimentFor(sessionId: string | undefined): SedimentSettings | undefined {
  if (sessionId === undefined) return undefined
  return sessionSediment.get(sessionId)
}

/**
 * Resolved global-compaction takeover policy (plan cci-breakpoint-hot-
 * compression Phase 4, task_34). The engine lives outside the pruner instance
 * that owns the settings document, so the eleven keys travel through this
 * registry exactly like the digest knobs do: one process-wide default plus a
 * per-session override noted at `turn/end`.
 */
export interface TakeoverConfig {
  readonly enabled: boolean
  readonly triggerTokens: number
  readonly urgentTokens: number
  readonly upgradeConfirmed: boolean
  readonly retainTokens: number
  readonly headroomTokens: number
  readonly thresholdPercent: number | null
  readonly boundarySnap: 'natural' | 'round' | 'off'
  readonly earlyRequiresCoverage: boolean
  readonly throttleMs: number
  readonly maxPerTurn: number
}

/** Neutral defaults: OFF, so an unconfigured host delegates to the Host engine. */
export const DEFAULT_TAKEOVER_CONFIG: TakeoverConfig = Object.freeze({
  enabled: false,
  triggerTokens: 350_000,
  urgentTokens: 400_000,
  upgradeConfirmed: false,
  retainTokens: 20_000,
  headroomTokens: 20_000,
  thresholdPercent: null,
  boundarySnap: 'natural',
  earlyRequiresCoverage: true,
  throttleMs: 15_000,
  maxPerTurn: 2,
})

let globalTakeover: TakeoverConfig = DEFAULT_TAKEOVER_CONFIG
const sessionTakeover = new Map<string, TakeoverConfig>()

/** Project the persisted sediment section onto the takeover policy. */
export function takeoverConfigFromSettings(settings: SedimentSettings | undefined): TakeoverConfig {
  if (settings === undefined) return DEFAULT_TAKEOVER_CONFIG
  const threshold = settings.compactThresholdPercent
  return {
    enabled: settings.compactTakeover === true,
    triggerTokens: settings.compactTriggerTokens ?? DEFAULT_TAKEOVER_CONFIG.triggerTokens,
    urgentTokens: settings.compactUrgentTokens ?? DEFAULT_TAKEOVER_CONFIG.urgentTokens,
    upgradeConfirmed: settings.compactUpgradeConfirmed === true,
    retainTokens: settings.compactRetainTokens ?? DEFAULT_TAKEOVER_CONFIG.retainTokens,
    headroomTokens: settings.compactHeadroomTokens ?? DEFAULT_TAKEOVER_CONFIG.headroomTokens,
    thresholdPercent: threshold === undefined ? DEFAULT_TAKEOVER_CONFIG.thresholdPercent : threshold,
    boundarySnap: settings.compactBoundarySnap ?? DEFAULT_TAKEOVER_CONFIG.boundarySnap,
    earlyRequiresCoverage: settings.compactEarlyRequiresCoverage ?? DEFAULT_TAKEOVER_CONFIG.earlyRequiresCoverage,
    throttleMs: settings.takeoverThrottleMs ?? DEFAULT_TAKEOVER_CONFIG.throttleMs,
    maxPerTurn: settings.takeoverMaxPerTurn ?? DEFAULT_TAKEOVER_CONFIG.maxPerTurn,
  }
}

/** Install the process-wide default (called from `apply`). */
export function setGlobalTakeoverConfig(config: TakeoverConfig): void {
  globalTakeover = config
}

/** Note one session's frozen policy at `turn/end`. */
export function noteSessionTakeoverConfig(sessionId: string, config: TakeoverConfig): void {
  sessionTakeover.set(sessionId, config)
}

/** Release a session's override (session dispose keeps the map small). */
export function releaseSessionTakeoverConfig(sessionId: string): void {
  sessionTakeover.delete(sessionId)
}

/** Resolve the policy the engine must honour for one session. */
export function takeoverConfigFor(sessionId: string | undefined): TakeoverConfig {
  if (sessionId === undefined) return globalTakeover
  return sessionTakeover.get(sessionId) ?? globalTakeover
}

/** Outcome of the most recent compaction attempt for a session. */
export interface LastCompactionRecord {
  readonly at: number
  readonly route:
    | 'assembled'
    | 'host-fallback'
    | 'digest-disabled'
    /** Pressure band compacted after the coverage gate passed (task_41). */
    | 'takeover-early'
    /** Forced band compacted, throttle and per-turn cap permitting. */
    | 'takeover-urgent'
    /** Takeover was enabled but declined: below band / coverage / throttle / cap. */
    | 'takeover-deferred'
  readonly coverage?: number
  readonly compressibleSourceTokens?: number
  readonly compressibleOutTokens?: number
  readonly passthroughTokens?: number
  readonly digestRuns?: number
  readonly liveRuns?: number
  readonly ruleRuns?: number
  readonly reason?: string
  /** Watermarks the takeover decided on, for `/ctx-compact status`. */
  readonly triggerTokens?: number
  readonly urgentTokens?: number
  readonly retainTokens?: number
  /** Window facts the band was resolved against (absent = unknown window). */
  readonly windowTokens?: number
  readonly reservedOutputTokens?: number
}

const lastCompactions = new Map<string, LastCompactionRecord>()

/**
 * The last resolved takeover band per session (task_44).
 *
 * `/ctx-compact status` must be able to print the LIVE watermarks, and the
 * window that produced them is a per-session fact the config registry does not
 * carry (it is one process-wide policy). Kept next to the last-compaction row.
 */
export interface LastBandRecord {
  readonly mode: 'absolute' | 'ratio' | 'delegate'
  readonly reason: string
  readonly trigger?: number
  readonly urgent?: number
  readonly retain?: number
  readonly pressure?: number
  readonly windowTokens?: number
  readonly reservedOutputTokens?: number
}

const lastBands = new Map<string, LastBandRecord>()

/** Record the band one takeover decision was resolved against. */
export function recordLastBand(sessionId: string | undefined, record: LastBandRecord): void {
  if (sessionId === undefined) return
  lastBands.set(sessionId, record)
}

/** The last resolved band for one session (absent = never decided). */
export function lastBandFor(sessionId: string | undefined): LastBandRecord | undefined {
  if (sessionId === undefined) return undefined
  return lastBands.get(sessionId)
}

/** Record one compaction attempt (read by `/ctx-compact status`). */
export function recordLastCompaction(sessionId: string | undefined, record: LastCompactionRecord): void {
  if (sessionId === undefined) return
  lastCompactions.set(sessionId, record)
}

/** The last recorded compaction attempt. */
export function lastCompactionFor(sessionId: string | undefined): LastCompactionRecord | undefined {
  if (sessionId === undefined) return undefined
  return lastCompactions.get(sessionId)
}

/**
 * Active profile, noted from the persisted document at install time.
 *
 * The compaction engine lives outside the pruner that owns the settings
 * document, and its audit row needs the profile the user actually selected
 * (`/ctx-compact status` reads the same value). Neutral default when nothing
 * has been noted yet.
 */
let globalProfile: CompressionProfile = 'balanced'

/** Install the process-wide profile (called from `apply`, same seam as the config). */
export function setGlobalProfile(profile: CompressionProfile | undefined): void {
  globalProfile = profile ?? 'balanced'
}

/** Resolve the profile the engine must stamp on its audit rows. */
export function profileForSession(_sessionId: string | undefined): CompressionProfile {
  return globalProfile
}

/**
 * Takeover throttle / per-turn cap bookkeeping (spec E3 step 3).
 *
 * Kept here next to the policy it constrains so the engine stays stateless
 * between calls: one row per session, replaced when the turn advances (a new
 * turn starts with a fresh budget).
 */
export interface TakeoverRunState {
  readonly turn: number
  readonly runs: number
  readonly lastAt: number
}

const takeoverRuns = new Map<string, TakeoverRunState>()

/** Read the current turn's counter (absent = no run yet this turn). */
export function takeoverRunState(sessionId: string | undefined, turn: number | undefined): TakeoverRunState | undefined {
  if (sessionId === undefined || turn === undefined) return undefined
  const state = takeoverRuns.get(sessionId)
  if (state === undefined || state.turn !== turn) return undefined
  return state
}

/** Book one takeover compaction for this turn. */
export function noteTakeoverRun(sessionId: string | undefined, turn: number | undefined, at: number): void {
  if (sessionId === undefined || turn === undefined) return
  const state = takeoverRuns.get(sessionId)
  const runs = state !== undefined && state.turn === turn ? state.runs + 1 : 1
  takeoverRuns.set(sessionId, { turn, runs, lastAt: at })
}

/** Release one session's takeover bookkeeping (session dispose). */
export function releaseTakeoverRunState(sessionId: string | undefined): void {
  if (sessionId === undefined) return
  takeoverRuns.delete(sessionId)
}

/** Test seam. */
export function resetDigestRuntime(): void {
  globalConfig = DEFAULT_DIGEST_CONFIG
  sessionConfigs.clear()
  sessionSediment.clear()
  lastCompactions.clear()
  lastBands.clear()
  takeoverRuns.clear()
  globalProfile = 'balanced'
  pausedSessions.clear()
  forceLiveSessions.clear()
  globalTakeover = DEFAULT_TAKEOVER_CONFIG
  sessionTakeover.clear()
}

/**
 * Per-session commands: `/ctx-compact now` bypasses the digest cache for its
 * own call only, and `/ctx-digest pause|resume` toggles background work without
 * touching the persisted settings document.
 */
const pausedSessions = new Set<string>()
const forceLiveSessions = new Set<string>()

/** Whether background digesting is paused for this session. */
export function isDigestPaused(sessionId: string): boolean {
  return pausedSessions.has(sessionId)
}

/** Pause/resume background digesting for one session. */
export function setDigestPaused(sessionId: string, paused: boolean): void {
  if (paused) pausedSessions.add(sessionId)
  else pausedSessions.delete(sessionId)
}

/** Whether the next compaction for this session must ignore the cache. */
export function isDigestForceLive(sessionId: string): boolean {
  return forceLiveSessions.has(sessionId)
}

/** Set/clear the one-shot cache bypass. */
export function setDigestForceLive(sessionId: string, forceLive: boolean): void {
  if (forceLive) forceLiveSessions.add(sessionId)
  else forceLiveSessions.delete(sessionId)
}

/** Consume the one-shot cache bypass (true once per `/ctx-compact now`). */
export function takeDigestForceLive(sessionId: string): boolean {
  const value = forceLiveSessions.delete(sessionId)
  return value
}
