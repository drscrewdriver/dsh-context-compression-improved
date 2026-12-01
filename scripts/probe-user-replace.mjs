/**
 * MP-7 risk gate probe (plan turntail-fix, task_0.1): does the host accept a
 * positional `surfaceOp: {op:'replace'}` over a `user/message` range?
 *
 * Noise folding (spec B) replaces progress-union reminders — themselves
 * `user/message` events — with ONE `user/message` marker. The host's surface
 * validation is the only authority on whether that pairing is legal, so this
 * probe drives `foldSurface` (the pure replay used by Session itself) over a
 * synthetic log and asserts the replaced node leaves the surface.
 *
 * Run: node scripts/probe-user-replace.mjs
 * Exit 0 = accepted (B's publishing path is viable).
 */
import { foldSurface } from '@deepseek-ai/dsh-session'

const notice = (seq) => ({
  seq,
  type: 'user/message',
  surfaceOp: 'append',
  data: { role: 'user', content: [{ type: 'text', text: '任务进度上报协议 ' + seq }] },
})

const events = [
  { seq: 0, type: 'system/message', surfaceOp: 'append', data: { role: 'system', content: [{ type: 'text', text: 'system' }] } },
  { seq: 1, type: 'user/message', surfaceOp: 'append', data: { role: 'user', content: [{ type: 'text', text: 'real user turn' }] } },
  notice(2),
  notice(3),
  // The replacement: ONE marker user/message over the notice run 2-3. No
  // compaction/prune manifest is required by the surface fold itself; the real
  // publisher still writes one first (same as every other cut).
  {
    seq: 4,
    type: 'user/message',
    surfaceOp: { op: 'replace', startSeq: 2, endSeq: 3 },
    sourceEventSeqs: [2, 3],
    data: { role: 'user', content: [{ type: 'text', text: '[progress-notice 已折叠]' }] },
  },
]

const state = foldSurface(events)
const nodes = state.nodes.map(Number)
const ok = !nodes.includes(2) && !nodes.includes(3) && nodes.includes(4)

console.log(JSON.stringify({ surfaceNodes: nodes, replaced: ok }, null, 2))
if (!ok) {
  console.error('MP-7 FAILED: host refused the user/message replacement range')
  process.exit(1)
}
console.log('MP-7 PASS: host accepts a user/message range replacement')
