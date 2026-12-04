/**
 * Path-addressed document ops shared by BOTH settings arms (the legacy bridge
 * scope and the 0.1.7+ configForms scope).
 *
 * History: each arm carried its own copy of this loop, and both copies were
 * written when `presetOptions` was the only path-addressed writer. When the
 * sediment switches moved to path writes (C1 — replacing the whole section
 * erased its sibling knobs), `['sediment', 'mode']` fell straight through the
 * `head !== 'presetOptions'` guard, so the write silently did nothing and the
 * UI reverted to the persisted value. One shared implementation, no head
 * whitelist, is the fix.
 */
export interface PathOp {
  readonly path: readonly string[]
  readonly op: string
  readonly value?: unknown
}

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Write `value` at `path`, copying every object on the way down. */
function writePath(node: Record<string, unknown>, path: readonly string[], value: unknown): Record<string, unknown> | undefined {
  const [head, ...rest] = path as [string, ...string[]]
  if (rest.length === 0) return { ...node, [head]: value }
  const child = node[head]
  // A scalar already living at that key must not be silently overwritten by a
  // deeper write — that would drop data the caller never asked about.
  if (child !== undefined && !isPlainRecord(child)) return undefined
  const next = writePath(isPlainRecord(child) ? child : {}, rest, value)
  return next === undefined ? undefined : { ...node, [head]: next }
}

/** Delete the leaf at `path`; an absent leaf is a no-op, not a failure. */
function clearPath(node: Record<string, unknown>, path: readonly string[]): Record<string, unknown> | undefined {
  const [head, ...rest] = path as [string, ...string[]]
  if (rest.length === 0) {
    const { [head]: _dropped, ...kept } = node
    return kept
  }
  const child = node[head]
  if (child === undefined) return { ...node }
  if (!isPlainRecord(child)) return undefined
  const next = clearPath(child, rest)
  return next === undefined ? undefined : { ...node, [head]: next }
}

/**
 * Apply `ops` to a shallow-cloned settings document and return the new
 * document, or `undefined` when any op is malformed or would have to clobber a
 * non-object value (fail-closed: the caller must not persist a partial write).
 */
export function applyPathOps(
  doc: Record<string, unknown>,
  ops: readonly PathOp[],
): Record<string, unknown> | undefined {
  let next = doc
  for (const op of ops) {
    const path = op.path
    if (!Array.isArray(path) || path.length === 0 || path.some(seg => typeof seg !== 'string' || seg.length === 0)) {
      return undefined
    }
    if (op.op === 'set') {
      const written = writePath(next, path, op.value)
      if (written === undefined) return undefined
      next = written
    } else if (op.op === 'unset') {
      const cleared = clearPath(next, path)
      if (cleared === undefined) return undefined
      next = cleared
    } else {
      return undefined
    }
  }
  return next
}
