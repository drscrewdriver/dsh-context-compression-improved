/**
 * Superseded runtime-context snapshot folding.
 *
 * The DSH host projects the plugin-owned runtime context into the session as
 * `user/message` events carrying
 * `source: { kind: 'runtime-context', form: 'snapshot', sections: [...] }`.
 * Every text change (a progress-union observer revision, a nudge tier flip)
 * appends a WHOLE new snapshot: one measured session held 68 of them / 114k
 * characters, most of it byte-identical copies of the static sections.
 *
 * The newest snapshot supersedes every earlier one, so this module keeps each
 * section exactly once — at its newest version — and replaces the superseded
 * snapshot events with a small marker. A snapshot keeps the sections that no
 * later snapshot carries anymore (for example a one-time kickoff block), so
 * section text is never dropped, only de-duplicated. The original events stay
 * in the append-only session log and remain reachable through retrieve.
 *
 * Pure: the caller decides when to publish; this module writes nothing.
 *
 * @module runtime/snapshot-fold
 */

/** One section of a runtime-context snapshot. */
export interface SnapshotSection {
  readonly name: string
  readonly text: string
}

/** Minimal event projection this planner needs. */
export interface SnapshotEventLike {
  readonly seq: number
  readonly type: string
  readonly data?: {
    readonly source?: {
      readonly kind?: unknown
      readonly form?: unknown
      readonly sections?: unknown
    }
    readonly content?: unknown
  }
}

/** One superseded snapshot and the exact replacement text that folds it. */
export interface SnapshotFoldPlan {
  readonly seq: number
  /** Section names this snapshot keeps because no later snapshot carries them. */
  readonly sectionsKept: readonly string[]
  readonly replacementText: string
  readonly charsBefore: number
  readonly charsAfter: number
  readonly savedChars: number
}

/** Planning knobs. */
export interface SnapshotFoldOptions {
  /**
   * Fold only when the batch saves at least this many characters. Rewriting a
   * mid-history event breaks the prompt-cache prefix, so a fold has to pay for
   * itself; small savings are left to accumulate across passes.
   */
  readonly minSavedChars?: number
}

/** Default batch gate: one cache break must reclaim a meaningful block. */
export const DEFAULT_SNAPSHOT_FOLD_MIN_SAVED_CHARS = 4_000

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Parse the sections array of one snapshot; `null` when the shape is unreadable. */
export function snapshotSections(event: SnapshotEventLike): readonly SnapshotSection[] | null {
  if (event.type !== 'user/message') return null
  const source = event.data?.source
  if (!isRecord(source)) return null
  // `form: 'snapshot'` is the host's own provenance for the "Current runtime
  // context" projection; earlier hosts without sections are left untouched.
  if (source.form !== 'snapshot') return null
  const raw = source.sections
  if (!Array.isArray(raw) || raw.length === 0) return null
  const sections: SnapshotSection[] = []
  for (const entry of raw) {
    if (!isRecord(entry)) return null
    if (typeof entry.name !== 'string' || entry.name === '') return null
    sections.push({ name: entry.name, text: typeof entry.text === 'string' ? entry.text : '' })
  }
  return sections
}

/** Code points of every text block on a message. */
function contentChars(event: SnapshotEventLike): number {
  const content = event.data?.content
  if (!Array.isArray(content)) return 0
  let total = 0
  for (const block of content) {
    if (!isRecord(block)) continue
    if (block.type !== 'text' || typeof block.text !== 'string') continue
    total += Array.from(block.text).length
  }
  return total
}

function codePoints(text: string): number {
  return Array.from(text).length
}

/** Render the replacement body for one superseded snapshot. */
export function renderFoldedSnapshot(seq: number, sections: readonly SnapshotSection[]): string {
  const marker = `[superseded runtime-context snapshot · seq ${String(seq)}]`
  if (sections.length === 0) return marker
  // Kept sections are exactly the ones the newest snapshot no longer carries;
  // the marker states that once, and each kept section keeps its own wrapper.
  const body = sections.map(section => section.text).filter(text => text !== '').join('\n\n')
  return body === '' ? marker : `${marker}\n\n${body}`
}

/**
 * Plan the fold of every superseded runtime-context snapshot on the surface.
 *
 * @param events - the session event projection (append-only log order).
 * @param surfaceSeqs - seqs currently on the surface; only those are selectable.
 * @param options - batch gate and thresholds.
 * @returns the plans to publish, oldest first; `[]` when nothing pays off.
 */
export function planSnapshotFolds(
  events: readonly SnapshotEventLike[],
  surfaceSeqs: readonly number[],
  options: SnapshotFoldOptions = {},
): readonly SnapshotFoldPlan[] {
  const minSaved = options.minSavedChars ?? DEFAULT_SNAPSHOT_FOLD_MIN_SAVED_CHARS
  const onSurface = new Set(surfaceSeqs)
  const parseBySeq = new Map<number, { seq: number; sections: readonly SnapshotSection[]; chars: number }>()
  for (const event of events) {
    if (!onSurface.has(event.seq)) continue
    const sections = snapshotSections(event)
    if (sections === null) continue
    parseBySeq.set(event.seq, { seq: event.seq, sections, chars: contentChars(event) })
  }
  const snapshots = [...parseBySeq.values()].sort((a, b) => a.seq - b.seq)
  if (snapshots.length <= 1) return []
  const newest = snapshots[snapshots.length - 1]
  if (newest === undefined) return []

  // Newest occurrence of every section name: the only version worth keeping.
  const newestSeqOfName = new Map<string, number>()
  for (const snapshot of snapshots) {
    for (const section of snapshot.sections) newestSeqOfName.set(section.name, snapshot.seq)
  }

  const plans: SnapshotFoldPlan[] = []
  let totalSaved = 0
  for (const snapshot of snapshots) {
    if (snapshot.seq === newest.seq) continue
    // A section may repeat inside one snapshot; keep only its last copy.
    const byName = new Map<string, SnapshotSection>()
    for (const section of snapshot.sections) byName.set(section.name, section)
    const kept: SnapshotSection[] = []
    for (const section of byName.values()) {
      if (newestSeqOfName.get(section.name) !== snapshot.seq) continue
      kept.push(section)
    }
    const replacementText = renderFoldedSnapshot(snapshot.seq, kept)
    const charsAfter = codePoints(replacementText)
    const savedChars = snapshot.chars - charsAfter
    if (savedChars <= 0) continue
    plans.push({
      seq: snapshot.seq,
      sectionsKept: kept.map(section => section.name),
      replacementText,
      charsBefore: snapshot.chars,
      charsAfter,
      savedChars,
    })
    totalSaved += savedChars
  }
  if (plans.length === 0) return []
  if (totalSaved < Math.max(0, minSaved)) return []
  return plans
}
