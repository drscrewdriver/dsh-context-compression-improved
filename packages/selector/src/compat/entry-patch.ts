/**
 * Entry-patch shape adapter — the ONE seam where this package touches
 * `applyEntryPatches`'s return value.
 *
 * The same 1.2.0 swap that dropped `entryListSchema` (see
 * `./entry-list-yaml.ts`) also changed this export's return type:
 *
 *  - <= 1.1.0 returns the patched `EntryOptions[]` directly;
 *  - 1.2.0 returns `{ data: EntryOptions[], index: PatchIndex }`.
 *
 * Both call sites in `preset-overlay.ts` want the entry list and nothing else.
 * Skipping this adapter would be worse than the import failure it replaces: the
 * `{ data, index }` envelope would be assigned straight into a preset's
 * `plugins` (or rendered into the overlay file) and silently corrupt the user's
 * preset instead of failing loudly.
 */
import type { EntryOptions } from '@deepseek-ai/cordis-plugin-loader'

/**
 * Unwrap whatever `applyEntryPatches` returned into plain entry rows.
 *
 * `PatchIndex` is deliberately not exposed: this package only ever inserts one
 * group of rows, so it has no use for the ownership index. If a future call
 * site needs it, widen this return type here rather than at the call sites.
 */
export function patchedRows(result: unknown): EntryOptions[] {
  if (Array.isArray(result)) return result as EntryOptions[]
  const envelope = result as { data?: unknown } | null | undefined
  if (envelope !== null && typeof envelope === 'object' && Array.isArray(envelope.data)) {
    return envelope.data as EntryOptions[]
  }
  throw new TypeError(
    'context-compression selector: applyEntryPatches returned neither an entry list nor a { data } envelope',
  )
}
