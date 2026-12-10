/**
 * Forward task plan reader (plan cci-forward-task-reference Phase 1).
 *
 * Compression today only ever sees what HAPPENED. The progress board also knows
 * what is SUPPOSED to happen next, and that is the missing half of the "why was
 * this kept" question: a segment that advances a pending task is worth more than
 * one that closes an already-finished one.
 *
 * This module is the READ side and nothing else. It is a pure function of the
 * `progressAnchor` service plus the session id, synchronous by design (the
 * `turn/end` seam cannot await), and it never writes to the board.
 *
 * Three rules make it safe to wire into the sediment path:
 *  1. **fail to null, never throw** — an absent service, a foreign anchor
 *     version, a malformed skeleton or a disabled board all mean "no forward
 *     view", which the callers render as exactly what they rendered before;
 *  2. **trust nothing from the provider** — the live corpus (see plan findings)
 *     carries observer artifacts such as `自动同步：write · file_path=…` and
 *     four-fold escaped paths, so every string is length- and shape-checked;
 *  3. **hard caps everywhere** — the card and the prompt must not grow without
 *     bound because a board happens to be busy.
 *
 * @module runtime/forward/forward-plan
 */

/** Anchor contract version this reader understands (`anchor.js: ANCHOR_VERSION`). */
export const SUPPORTED_ANCHOR_VERSION = 1

/** Why no forward view was produced (recorded, never thrown). */
export type ForwardSkipReason =
  | 'service-absent'
  | 'version-mismatch'
  | 'skeleton-invalid'
  | 'board-disabled'
  | 'no-forward-content'
  /** `sediment.forwardEnabled === false`: the read never happened at all. */
  | 'disabled'

/** Upper bounds (spec §清洗规则 / §风险识别 3). */
export const FORWARD_LIMITS = {
  pending: 4,
  nextSteps: 3,
  files: 8,
  promptChars: 280,
  cardLines: 4,
  pathMax: 260,
  itemMax: 160,
} as const

/** One in-flight board item, scrubbed. */
export interface ForwardItem {
  readonly title: string
  readonly status: 'doing' | 'blocked'
  readonly percent: number
  readonly next?: string
}

/** Where the view came from and how complete it is. */
export interface ForwardProvenance {
  readonly source: 'handoff' | 'anchor-only'
  readonly revision: number
  readonly pending: number
  readonly nextSteps: number
  readonly files: number
  readonly promptChars: number
  /** Set when nothing was produced; the plan itself is then null. */
  readonly skipped?: ForwardSkipReason
  /**
   * Set only when the view was BORROWED from another session: this session's
   * board was never opened, so the reader fell back to the most recently
   * active board among the registered sessions. The card and the prompt say
   * so explicitly — a borrowed expectation must never pass as this session's.
   */
  readonly fromSessionId?: string
}

/** The forward view handed to the card, the prompt and the trace log. */
export interface ForwardPlan {
  readonly revision: number
  readonly summary: { readonly total: number, readonly done: number, readonly percent: number }
  readonly inFlight: readonly ForwardItem[]
  /** Todo titles first, then in-flight titles — the board's open work. */
  readonly pending: readonly string[]
  /** `inFlight[].next`, the literal "next step" strings. */
  readonly nextSteps: readonly string[]
  /** Sanitised file paths from `handoff.filesTouched`. */
  readonly files: readonly string[]
  /** Single-line block for `SegmentDenoiser.upcoming` ('' = inject nothing). */
  readonly promptText: string
  /** Bullet lines for the turn-tail card section (no leading `-`). */
  readonly cardLines: readonly string[]
  readonly provenance: ForwardProvenance
}

const REJECT_CHARS = ['`', ',', '$', '{', '}', '|', '<', '>', '\n', '[object ', '*', '?'] as const

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/** Collapse runs of backslashes and trim outer separators. */
function flattenSeparators(raw: string): string {
  return raw.replace(/\\+/gu, '\\').replace(/^\\+|\\+$/gu, '')
}

/** Last segment of a path in either separator style. */
function basenameOf(path: string): string {
  return path.slice(Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')) + 1)
}

/**
 * A trustworthy file basename carries a non-leading dot (so `.dsh` and plain
 * directory names fall out) and stays short enough to be a real name.
 * @param basename - the last path segment.
 */
function trustedBasename(basename: string): boolean {
  return basename.includes('.') && !basename.startsWith('.') && !basename.endsWith('.') && basename.length <= 120
}

/**
 * Normalise one path, or drop it.
 *
 * Accepted shapes are the three the board actually produces — a Windows drive
 * path (`X:\…`, also written `X:/…`), a POSIX drive mount (`/c/…`), and an
 * explicit relative path (`./rel.ext`). Everything else (bare `/tmp/…`, mount
 * roots, directories, globs, observer dumps) is discarded rather than guessed.
 * @param raw - the provider string, verbatim.
 * @returns the normalised path, or null when it is not a trustworthy file path.
 */
export function sanitizePath(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  let candidate = raw.trim()
  if (candidate === '') return null
  if (candidate.length > FORWARD_LIMITS.pathMax) return null
  for (const bad of REJECT_CHARS) {
    if (candidate.includes(bad)) return null
  }
  // An explicit relative path keeps the board's own `./` style — rewriting it
  // to `.\x` would make the card quote a path the host never printed. Drive
  // forms are normalised to `\` because that is how the host renders them.
  if (/^\.\//u.test(candidate) || /^\.\\/u.test(candidate)) {
    const relative = candidate.replace(/\\+/gu, '\\')
    if (!trustedBasename(basenameOf(relative))) return null
    return relative
  }
  candidate = candidate.replace(/\/+|\\+/gu, '\\')
  const posixDrive = /^\\([a-zA-Z])\\(.*)$/u.exec(candidate)
  if (posixDrive !== null && posixDrive[1] !== undefined && posixDrive[2] !== undefined) {
    candidate = `${posixDrive[1].toUpperCase()}:${'\\'}${posixDrive[2]}`
  }
  const drive = /^[a-zA-Z]:\\.+$/u.test(candidate)
  if (!drive) return null
  candidate = flattenSeparators(candidate)
  // A file has an extension: `.dsh` and `dsh-union-search` are directories.
  if (!trustedBasename(basenameOf(candidate))) return null
  return candidate
}

/** One scrubbed line of board prose, or null when there is nothing to say. */
function sanitizeLine(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const line = raw.replace(/[\r\n]+/gu, ' ').replace(/\s{2,}/gu, ' ').trim()
  if (line === '') return null
  for (const bad of REJECT_CHARS) {
    if (line.includes(bad)) return null
  }
  return line.length > FORWARD_LIMITS.itemMax ? line.slice(0, FORWARD_LIMITS.itemMax) : line
}

function pushUnique(target: string[], seen: Set<string>, value: string, limit: number): void {
  if (target.length >= limit) return
  if (seen.has(value)) return
  seen.add(value)
  target.push(value)
}

/**
 * Cut the assembled block down to the budget ON AN ITEM BOUNDARY.
 *
 * A raw slice can stop inside a path (`…\union-search-`), and a half path is a
 * false literal the model happily copies into 【事实】 — worse than saying
 * nothing. Dropping the whole trailing item costs one line and keeps every
 * surviving token real.
 * @param text - the joined block.
 * @param budget - maximum characters.
 */
function trimBlock(text: string, budget: number): string {
  if (text.length <= budget) return text
  const head = text.slice(0, budget)
  const boundary = Math.max(head.lastIndexOf('; '), head.lastIndexOf(' | '))
  if (boundary > 0) return head.slice(0, boundary)
  const space = head.lastIndexOf(' ')
  return space > 0 ? head.slice(0, space) : head
}

/**
 * Build the forward view from an anchor and its handoff.
 *
 * `handoff.objective` is deliberately unused: with `goal.objective` empty the
 * provider falls back to the FIRST board item, which is usually already done —
 * feeding that to the compressor as an expectation manufactures exactly the
 * "future written as past" failure this plan is meant to avoid.
 * @param anchor - the `progressAnchor` snapshot (board + time layers).
 * @param handoff - the archive handoff, when the service exposes one.
 * @returns the plan, or null with a `skipped` reason recorded on `onSkip`.
 */
export function buildForwardPlan(
  anchor: unknown,
  handoff: unknown,
  onSkip?: (reason: ForwardSkipReason) => void,
): ForwardPlan | null {
  const snap = asRecord(anchor)
  if (snap === undefined) {
    onSkip?.('skeleton-invalid')
    return null
  }
  const board = asRecord(snap.board)
  const summary = asRecord(board?.summary)
  const time = asRecord(snap.time)
  const total = summary?.total
  const done = summary?.done
  const percent = summary?.percent
  const skeletonOk = board !== undefined
    && typeof board.enabled === 'boolean'
    && summary !== undefined
    && isFiniteNumber(total)
    && isFiniteNumber(done)
    && isFiniteNumber(percent)
    && time !== undefined
  if (!skeletonOk || !isFiniteNumber(total) || !isFiniteNumber(done) || !isFiniteNumber(percent)) {
    onSkip?.('skeleton-invalid')
    return null
  }
  if (board.enabled !== true) {
    onSkip?.('board-disabled')
    return null
  }

  const revision = isFiniteNumber(snap.revision) ? snap.revision : 0
  const hand = asRecord(handoff)
  const pending: string[] = []
  const pendingSeen = new Set<string>()
  for (const raw of Array.isArray(hand?.nextItems) ? hand.nextItems : []) {
    const line = sanitizeLine(raw)
    if (line !== null) pushUnique(pending, pendingSeen, line, FORWARD_LIMITS.pending)
  }

  const inFlight: ForwardItem[] = []
  const anchorInFlight = Array.isArray(board.inFlight) ? board.inFlight : []
  for (const raw of anchorInFlight) {
    const item = asRecord(raw)
    if (item === undefined) continue
    const status = item.status
    if (status !== 'doing' && status !== 'blocked') continue
    const title = sanitizeLine(item.title)
    if (title === null) continue
    pushUnique(pending, pendingSeen, title, FORWARD_LIMITS.pending)
    inFlight.push({
      title,
      status,
      percent: isFiniteNumber(item.percent) ? Math.trunc(item.percent) : 0,
      ...(sanitizeLine(item.next) === null ? {} : { next: sanitizeLine(item.next) ?? '' }),
    })
    if (inFlight.length >= 6) break
  }

  const nextSteps: string[] = []
  const nextSeen = new Set<string>()
  for (const item of inFlight) {
    const next = item.next
    if (next === undefined || next === '') continue
    pushUnique(nextSteps, nextSeen, next, FORWARD_LIMITS.nextSteps)
  }
  const handInFlight = Array.isArray(hand?.inFlight) ? hand.inFlight : []
  for (const raw of handInFlight) {
    const item = asRecord(raw)
    const next = item === undefined ? null : sanitizeLine(item.next)
    if (next !== null) pushUnique(nextSteps, nextSeen, next, FORWARD_LIMITS.nextSteps)
  }

  const files: string[] = []
  const fileSeen = new Set<string>()
  for (const raw of Array.isArray(hand?.filesTouched) ? hand.filesTouched : []) {
    const path = sanitizePath(raw)
    if (path === null || fileSeen.has(path)) continue
    fileSeen.add(path)
    files.push(path)
    if (files.length >= FORWARD_LIMITS.files) break
  }

  const cardLines: string[] = []
  const cardSeen = new Set<string>()
  for (const line of [...pending, ...nextSteps]) {
    if (cardLines.length >= FORWARD_LIMITS.cardLines) break
    pushUnique(cardLines, cardSeen, line, FORWARD_LIMITS.cardLines)
  }

  const promptParts: string[] = []
  if (pending.length > 0) promptParts.push(`Pending: ${pending.join('; ')}`)
  if (nextSteps.length > 0) promptParts.push(`Next steps: ${nextSteps.join('; ')}`)
  if (files.length > 0) promptParts.push(`Recent files: ${files.join('; ')}`)
  const promptText = trimBlock(promptParts.join(' | '), FORWARD_LIMITS.promptChars)

  if (pending.length === 0 && nextSteps.length === 0 && files.length === 0) {
    onSkip?.('no-forward-content')
    return null
  }

  return {
    revision,
    summary: { total, done, percent },
    inFlight,
    pending,
    nextSteps,
    files,
    promptText,
    cardLines,
    provenance: {
      source: hand === undefined ? 'anchor-only' : 'handoff',
      revision,
      pending: pending.length,
      nextSteps: nextSteps.length,
      files: files.length,
      promptChars: promptText.length,
    },
  }
}

/** The narrow service face this reader needs; the real one is wider. */
interface ForwardAnchorService {
  readonly version?: unknown
  get?: (sessionId: string) => unknown
  list?: (atMs?: number) => unknown
  handoff?: (sessionId: string) => unknown
  archive?: (sessionId: string) => unknown
}

/**
 * How many foreign boards one fallback read may build.
 *
 * `list()` builds an anchor per registered session, and `archiveViewOf` caches
 * its head, so a handful is cheap — but "a handful" has to be a constant, or a
 * host with many boards pays for every one of them on every turn/end.
 */
const FALLBACK_CANDIDATES = 3

/**
 * Read the anchor service, tolerating a provider that registered a FACTORY.
 *
 * cordis stores a provided value verbatim (`lib/index.js:799`) and `get` only
 * traces objects that carry a tracker, so a provider written as
 * `provide(name, () => api)` hands consumers a FUNCTION. progress-union
 * <= 0.11.1 did exactly that; this unwrap keeps an already-shipped consumer
 * working against it. Remove once the fixed provider (0.11.2+) is everywhere.
 * @param ctx - the plugin context (only `get` is used).
 * @returns the service value, or undefined when it is absent or unreadable.
 */
export function resolveAnchorService(
  ctx: { get: (key: string) => unknown },
): unknown {
  let raw: unknown
  try {
    raw = ctx.get('progressAnchor')
  } catch {
    return undefined
  }
  if (typeof raw !== 'function') return raw
  try {
    return (raw as () => unknown)()
  } catch {
    return undefined
  }
}

/**
 * The handoff view of one session: the service's own reader, then the archive
 * reader, then whatever the anchor snapshot carried.
 * @param svc - the anchor service.
 * @param sid - the session id as a string.
 * @param snap - that session's anchor record, for the last-resort read.
 * @returns the handoff object, or undefined.
 */
function handoffOf(
  svc: ForwardAnchorService,
  sid: string,
  snap: Record<string, unknown>,
): unknown {
  try {
    const direct = svc.handoff?.(sid)
    if (direct !== undefined && direct !== null) return direct
    const archiveView = asRecord(svc.archive?.(sid))
    return archiveView?.handoff
  } catch {
    return snap.archive === undefined ? undefined : asRecord(snap.archive)?.handoff
  }
}

/**
 * One session's forward view, with its skip reason CAPTURED rather than
 * reported: a fallback attempt must not log the failures it then repairs.
 * @param svc - the anchor service.
 * @param sid - the session id as a string.
 * @param capture - receives the first reason nothing was produced.
 * @returns the plan, or null.
 */
function readOne(
  svc: ForwardAnchorService,
  sid: string,
  capture: (reason: ForwardSkipReason) => void,
): ForwardPlan | null {
  let anchor: unknown
  try {
    anchor = svc.get?.(sid)
  } catch {
    capture('skeleton-invalid')
    return null
  }
  const snap = asRecord(anchor)
  if (snap === undefined) {
    capture('skeleton-invalid')
    return null
  }
  if (snap.version !== SUPPORTED_ANCHOR_VERSION) {
    capture('version-mismatch')
    return null
  }
  return buildForwardPlan(snap, handoffOf(svc, sid, snap), capture)
}

/** `session-` + the first 8 characters of the id — short enough for one line. */
function shortSessionId(sid: string): string {
  const bare = sid.startsWith('session-') ? sid.slice('session-'.length) : sid
  return `session-${bare.slice(0, 8)}`
}

/**
 * Re-label a borrowed plan so neither the card nor the prompt can pass another
 * session's expectations off as this session's.
 *
 * The source line takes the first card slot (the view still stops at
 * `cardLines`) and the prompt gets a `[session-xxxxxxxx]` prefix, re-trimmed to
 * the same hard cap.
 * @param plan - the plan built from the foreign anchor.
 * @param sid - the session it was borrowed FROM.
 * @returns the relabelled plan.
 */
function withSource(plan: ForwardPlan, sid: string): ForwardPlan {
  const short = shortSessionId(sid)
  const promptText = trimBlock(`[${short}] ${plan.promptText}`, FORWARD_LIMITS.promptChars)
  const cardLines = [
    `来自会话 ${short} 的进度板（当前会话未开板）`,
    ...plan.cardLines,
  ].slice(0, FORWARD_LIMITS.cardLines)
  return {
    ...plan,
    promptText,
    cardLines,
    provenance: { ...plan.provenance, promptChars: promptText.length, fromSessionId: sid },
  }
}

/**
 * Borrow the most recently active OPEN board from another session.
 *
 * Only enabled boards whose anchor version matches are considered, ordered by
 * the anchor's own `updatedAt` (newest first, session id breaking ties), and at
 * most `FALLBACK_CANDIDATES` of them are built. The first candidate that yields
 * a plan wins; a candidate with nothing to say is skipped, not reported.
 * @param svc - the anchor service.
 * @param ownSid - this session's id, never eligible as a source.
 * @returns the relabelled plan, or null when no other board has anything.
 */
function readFallback(svc: ForwardAnchorService, ownSid: string): ForwardPlan | null {
  if (typeof svc.list !== 'function') return null
  let anchors: unknown
  try {
    anchors = svc.list(Date.now())
  } catch {
    return null
  }
  if (!Array.isArray(anchors)) return null
  const candidates = anchors
    .map(asRecord)
    .filter((a): a is Record<string, unknown> => a !== undefined
      && a.version === SUPPORTED_ANCHOR_VERSION
      && String(a.sessionId) !== ownSid
      && asRecord(a.board)?.enabled === true)
    .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0)
      || String(a.sessionId).localeCompare(String(b.sessionId)))
    .slice(0, FALLBACK_CANDIDATES)
  for (const snap of candidates) {
    const sid = String(snap.sessionId)
    const plan = buildForwardPlan(snap, handoffOf(svc, sid, snap))
    if (plan !== null) return withSource(plan, sid)
  }
  return null
}

/**
 * Read the forward view of one session through the host's service registry.
 *
 * The function is a pure synchronous read: `turn/end` must never wait on
 * anything, and it never writes to the board.
 *
 * A session whose board was never opened has no expectation of its own — that
 * is the common case on a host where only one session ever ran the board. Only
 * then (and only then) does the reader borrow another session's OPEN board, and
 * the borrow is labelled on both the card and the prompt. Absence, a foreign
 * version and a malformed skeleton are NOT repairable by borrowing: they are
 * reported as they are, because pooling unrelated boards would dilute this
 * turn's focus with somebody else's.
 * @param ctx - the plugin context (only `get` is used).
 * @param sid - the session id as a string.
 * @param onSkip - receives the reason when nothing was produced (for the trace).
 * @returns the plan, or null when there is no usable forward view.
 */
export function readForwardPlan(
  ctx: { get: (key: string) => unknown },
  sid: string,
  onSkip?: (reason: ForwardSkipReason) => void,
): ForwardPlan | null {
  const service = resolveAnchorService(ctx)
  const api = asRecord(service)
  if (api === undefined) {
    onSkip?.('service-absent')
    return null
  }
  if (api.version !== SUPPORTED_ANCHOR_VERSION) {
    onSkip?.('version-mismatch')
    return null
  }
  const svc = service as ForwardAnchorService
  if (typeof svc.get !== 'function') {
    onSkip?.('skeleton-invalid')
    return null
  }

  let reason: ForwardSkipReason | undefined
  const capture = (next: ForwardSkipReason): void => { reason ??= next }
  const own = readOne(svc, sid, capture)
  if (own !== null) return own
  // Only "this session never opened its board" is fixable across sessions.
  if (reason === 'board-disabled') {
    const borrowed = readFallback(svc, sid)
    if (borrowed !== null) return borrowed
  }
  if (reason !== undefined) onSkip?.(reason)
  return null
}

/** Compact record for the turn-tail index line (content-free by construction). */
export function forwardSkipRecord(reason: ForwardSkipReason): ForwardProvenance {
  return {
    source: 'anchor-only',
    revision: 0,
    pending: 0,
    nextSteps: 0,
    files: 0,
    promptChars: 0,
    skipped: reason,
  }
}

/** Caches one session's `upcoming` block across the segments of a turn. */
export interface ForwardPromptMemo {
  /**
   * The expectation block for `(sid, turn)`, reading the board at most once.
   * @param sid - the session id as a string.
   * @param turn - the segment's turn number.
   * @returns the block, or '' when there is nothing to inject.
   */
  prompt: (sid: string, turn: number) => string
}

/**
 * Memoise the forward block by `sessionId:turn` on top of a synchronous reader.
 *
 * `SegmentDenoiser` calls `upcoming(turn)` once per offered segment, so a busy
 * turn would walk the board four to six times — and, because the board mutates
 * while a turn is in flight, different segments of the SAME turn would then be
 * prompted with different blocks. That is the one thing a prefix-cached prompt
 * hates most: the shared prefix changes mid-turn.
 *
 * The key is the turn and NOT the revision (an early draft of this plan said
 * `sessionId:revision`): a revision is only known after the read, so keying on
 * it can never skip the read it is meant to skip. Turning the read into an
 * injected callback keeps the cache honest and testable — the caller observes
 * exactly how many walks a rollout costs.
 *
 * A throwing reader is swallowed and its result cached for that turn: the board
 * is optional, and retrying a broken service once per segment is worse than
 * waiting for the next turn to try again.
 * @param read - the synchronous board read, expected to be `readForwardPlan`.
 * @returns a stateful memo bound to one plugin instance.
 */
export function createForwardPromptMemo(
  read: (sid: string) => ForwardPlan | null,
): ForwardPromptMemo {
  let key: string | undefined
  let value = ''
  return {
    prompt(sid: string, turn: number): string {
      const next = `${sid}:${String(turn)}`
      if (key === next) return value
      let plan: ForwardPlan | null
      try {
        plan = read(sid)
      } catch {
        plan = null
      }
      key = next
      value = plan?.promptText ?? ''
      return value
    },
  }
}
