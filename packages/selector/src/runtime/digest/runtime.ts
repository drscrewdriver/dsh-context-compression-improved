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
import type { SedimentSettings } from '../types.ts'

/** Resolved digest knobs (the six keys, all defaulted). */
export interface DigestConfig {
  readonly enabled: boolean
  readonly providerKind: 'aux' | 'main'
  readonly chunkMaxTokens: number
  readonly concurrency: number
  readonly coverageMin: number
  readonly budgetMs: number
  /**
   * Verbatim human text inside the assembled summary. Absent reads as ON: the
   * section only ever ADDS human words that the summary would otherwise
   * rewrite, so an older config object (or a test fixture) gets it too.
   */
  readonly protectedUserEnabled?: boolean
}

/** Neutral defaults: everything off, nothing changes for an unconfigured host. */
export const DEFAULT_DIGEST_CONFIG: DigestConfig = Object.freeze({
  enabled: false,
  providerKind: 'aux',
  chunkMaxTokens: 3_500,
  concurrency: 2,
  coverageMin: 0.6,
  budgetMs: 20_000,
  protectedUserEnabled: true,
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
    ...(settings.digestProtectedUser === undefined ? {} : { protectedUserEnabled: settings.digestProtectedUser }),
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

/** Outcome of the most recent compaction attempt for a session. */
export interface LastCompactionRecord {
  readonly at: number
  readonly route: 'assembled' | 'host-fallback' | 'digest-disabled'
  readonly coverage?: number
  readonly compressibleSourceTokens?: number
  readonly compressibleOutTokens?: number
  readonly passthroughTokens?: number
  readonly digestRuns?: number
  readonly liveRuns?: number
  readonly ruleRuns?: number
  readonly reason?: string
}

const lastCompactions = new Map<string, LastCompactionRecord>()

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

/** Test seam. */
export function resetDigestRuntime(): void {
  globalConfig = DEFAULT_DIGEST_CONFIG
  sessionConfigs.clear()
  sessionSediment.clear()
  lastCompactions.clear()
  pausedSessions.clear()
  forceLiveSessions.clear()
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
