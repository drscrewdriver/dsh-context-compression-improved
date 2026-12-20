/**
 * Session adapter for the takeover engine (plan cci-breakpoint-hot-compression
 * Phase 5, tasks_41/42).
 *
 * Everything that needs a live `Session` lives here so `decide.ts` and
 * `select.ts` stay pure: priced nodes from the conversation meter, the surface
 * head test, the natural-boundary candidates, and the digest coverage of the
 * compactable prefix.
 *
 * No mutation: this module reads. `pruneSession` and `compactRegion` are called
 * by the engine, never from here.
 *
 * @module runtime/takeover/plan
 */
import { BREAKPOINT_STUB_PREFIXES } from '../breakpoint/index.ts'
import { eventBySeq, sessionEvents } from '../session-events.ts'
import { digestStoreFor } from '../digest/store.ts'
import { coveredMessageIds, measureSpanCoverage, type CoverageNode, type CoverageReport } from './coverage.ts'
import type { PricedSurfaceNode } from './select.ts'

/** Minimal event face (loose on purpose: no Session import). */
export interface PlanEvent {
  readonly seq?: unknown
  readonly type?: unknown
  readonly data?: unknown
}

/** Minimal meter-node face (`ctx.tokenMeter.measure()` output). */
export interface PlanMeterNode {
  readonly seq?: unknown
  readonly tokens?: unknown
}

function dataOf(event: PlanEvent | undefined): Record<string, unknown> | undefined {
  const data = event?.data
  return typeof data === 'object' && data !== null ? data as Record<string, unknown> : undefined
}

/** Skyward-compatible seq read: number, bigint or numeric wrapper. */
function seqNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value === 'bigint') return Number(value)
  if (typeof value === 'object' && value !== null && typeof (value as { valueOf?: unknown }).valueOf === 'function') {
    const numeric = Number((value as { valueOf(): number }).valueOf())
    return Number.isFinite(numeric) ? numeric : undefined
  }
  return undefined
}

/** Project the meter's priced nodes onto the select module's shape. */
export function pricedNodes(measured: readonly PlanMeterNode[] | undefined): PricedSurfaceNode[] {
  const out: PricedSurfaceNode[] = []
  for (const node of measured ?? []) {
    const seq = seqNumber(node.seq)
    const tokens = typeof node.tokens === 'number' && Number.isFinite(node.tokens) && node.tokens > 0 ? node.tokens : 0
    if (seq === undefined) continue
    out.push({ seq, tokens })
  }
  return out
}

/** Whether the first surface event is the `system/message` head (never compacted). */
export function hasSystemHead(events: readonly PlanEvent[], nodes: readonly PricedSurfaceNode[]): boolean {
  const head = nodes[0]
  if (head === undefined) return false
  return eventBySeq(events, head.seq)?.type === 'system/message'
}

/** Plain text of one message-bearing event, '' for every other shape. */
function eventText(event: PlanEvent): string {
  const data = dataOf(event)
  if (data === undefined) return ''
  const raw = event.type === 'assistant/message' || event.type === 'tool/result' || event.type === 'system/message'
    ? data.message
    : data
  if (typeof raw !== 'object' || raw === null) return ''
  const content = (raw as Record<string, unknown>).content
  if (!Array.isArray(content)) return ''
  const parts: string[] = []
  for (const block of content) {
    if (typeof block !== 'object' || block === null) continue
    const record = block as Record<string, unknown>
    if (record.type === 'text' && typeof record.text === 'string') parts.push(record.text)
  }
  return parts.join('\n')
}

/**
 * Candidate cut boundaries from the live log.
 *
 * Three sources, exactly as spec E4: cards/stubs this plugin already landed (a
 * landed card is by construction a resume point), and the first surface node
 * after a completed turn. Breakpoint unit starts are added by the caller when it
 * already has a plan; this function never replans them.
 * @param events - the session's event snapshot.
 * @param nodes - the priced surface nodes (ascending).
 * @returns ascending, duplicate-free candidate seqs.
 */
export function surfaceBoundaries(events: readonly PlanEvent[], nodes: readonly PricedSurfaceNode[]): number[] {
  const surface = new Set(nodes.map(node => node.seq))
  const out = new Set<number>()
  let turnClosed = false
  for (const event of events) {
    const seq = seqNumber(event.seq)
    if (seq === undefined) continue
    if (event.type === 'turn/end') {
      turnClosed = true
      continue
    }
    if (!surface.has(seq)) continue
    if (turnClosed) {
      out.add(seq)
      turnClosed = false
    }
    if (event.type !== 'user/message') continue
    const head = eventText(event).trimStart()
    if (BREAKPOINT_STUB_PREFIXES.some(prefix => head.startsWith(prefix))) out.add(seq)
  }
  return [...out].sort((left, right) => left - right)
}

/**
 * Weighted digest coverage of the compactable prefix.
 *
 * The prefix ends where the retained tail begins (same tail accumulation the
 * selection uses), because only nodes that would actually be shadowed count.
 * @param sessionId - owning session (digest store key space).
 * @param nodes - priced surface nodes (ascending).
 * @param events - the session's event snapshot.
 * @param retainTokens - retained tail budget (the prefix stops there).
 * @returns the coverage report (`0` when the store cannot be read).
 */
export function prefixCoverage(
  sessionId: string | undefined,
  nodes: readonly PricedSurfaceNode[],
  events: readonly PlanEvent[],
  retainTokens: number,
): CoverageReport {
  const empty: CoverageReport = { coveredTokens: 0, totalTokens: 0, ratio: 0, messageIds: [], hasMessages: false }
  if (sessionId === undefined || nodes.length === 0) return empty
  const keep = Math.max(0, Number.isSafeInteger(retainTokens) ? retainTokens : 0)
  let accumulated = 0
  let cut = nodes.length
  for (let index = nodes.length - 1; index >= 0; index -= 1) {
    accumulated += nodes[index]?.tokens ?? 0
    cut = index
    if (accumulated >= keep) break
  }
  const span: CoverageNode[] = []
  const ids = new Set<string>()
  for (let index = 0; index < cut; index += 1) {
    const node = nodes[index]
    if (node === undefined) continue
    const event = eventBySeq(events, node.seq)
    const messageId = messageIdOf(event)
    span.push(messageId === undefined ? { seq: node.seq, tokens: node.tokens } : { seq: node.seq, messageId, tokens: node.tokens })
    if (messageId !== undefined) ids.add(messageId)
  }
  if (ids.size === 0) return measureSpanCoverage(span, new Set())
  try {
    const entries = digestStoreFor(sessionId).entriesFullyCoveredBy(ids)
    return measureSpanCoverage(span, coveredMessageIds(entries))
  } catch {
    // A corrupt or unreadable store is a coverage miss, never a failed turn.
    return measureSpanCoverage(span, new Set())
  }
}

/** `Message.id` carried by one event (`data.message.id` or `data.id`). */
function messageIdOf(event: PlanEvent | undefined): string | undefined {
  if (event === undefined) return undefined
  const data = dataOf(event)
  if (data === undefined) return undefined
  const message = data.message
  if (typeof message === 'object' && message !== null) {
    const id = (message as Record<string, unknown>).id
    if (typeof id === 'string' && id !== '') return id
  }
  const direct = data.id
  return typeof direct === 'string' && direct !== '' ? direct : undefined
}

/** The session's event snapshot as this module's loose shape. */
export function planEvents(session: unknown): readonly PlanEvent[] {
  return sessionEvents(session as never) as unknown as readonly PlanEvent[]
}