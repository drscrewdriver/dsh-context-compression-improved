#!/usr/bin/env node
/**
 * rich-share.mjs — R6 behaviour-change quantification (plan task_4.4).
 *
 * Runs `computeTurnDelta()` at TURN boundaries over real session logs — not over
 * generated cards, because a rich-only turn never generated one. Three states:
 *
 *   text-only   no rich block at all           → old path, bytes unchanged
 *   mixed       rich + >=1 compactable part    → card + placeholder line
 *   rich-only   rich and nothing compactable   → still skipped, reason 'rich-only'
 *
 * Output: { turns, withRich, richOnly, mixed, richOnlyRatio, mixedRatio } to
 * `.scratch/rich-share.txt` (and stdout). `text-only == turns - withRich` holds
 * by construction; the three ratios sum to 1.
 *
 * Usage: node scripts/rich-share.mjs [--dir <sessionsDir>] [--out <report>] [--json]
 * @module scripts/rich-share
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

const HERE = new URL('.', import.meta.url)
const load = specifier => import(new URL(specifier, HERE).href)
const { computeTurnDelta, hasRichContentBlocks, richBlockFactsOf, visibleTextOf } = await load('../packages/selector/src/runtime/turn-tail/delta.ts')

const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
const SURFACE_TYPES = new Set(['user/message', 'assistant/message', 'tool/result', 'turn/end'])

function parseArgs(argv) {
  const home = process.env.DSH_HOME === undefined || process.env.DSH_HOME === '' ? join(homedir(), '.dsh') : process.env.DSH_HOME
  const args = { dir: join(home, 'sessions'), out: join(process.cwd(), '.scratch', 'rich-share.txt'), json: false }
  for (let index = 2; index < argv.length; index += 1) {
    if (argv[index] === '--dir') { args.dir = argv[index + 1]; index += 1 } else if (argv[index] === '--out') { args.out = argv[index + 1]; index += 1 } else if (argv[index] === '--json') args.json = true
  }
  return args
}

function sessionFiles(root) {
  const out = []
  const walk = (dir) => {
    if (!existsSync(dir)) return
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name)
      const stat = statSync(path)
      if (stat.isDirectory()) walk(path)
      else if (/session.*\.jsonl(\.zstd)?$/u.test(name)) out.push(path)
    }
  }
  walk(root)
  return out
}

function sessionEvents(path) {
  const raw = readFileSync(path)
  const text = raw.subarray(0, 4).equals(ZSTD_MAGIC) ? zstdDecompressSync(raw).toString('utf8') : raw.toString('utf8')
  const events = []
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (trimmed === '') continue
    try { events.push(JSON.parse(trimmed)) } catch { /* partial tail line */ }
  }
  return events
}

/** Project one raw event into the delta's event shape (best effort, read-only). */
function projectEvent(event) {
  const type = event.type
  if (!SURFACE_TYPES.has(type)) return null
  const data = event.data ?? {}
  const content = data.content ?? data.message?.content
  const text = typeof content === 'string' ? content : visibleTextOf(content)
  const facts = hasRichContentBlocks(content) ? richBlockFactsOf(content) : []
  return {
    seq: event.seq,
    type,
    text: type === 'assistant/message' ? visibleTextOf(content) : (text ?? ''),
    ...(facts.length === 0 ? {} : { hasRichBlocks: true, richBlocks: facts }),
    ...(data.source === undefined ? {} : { source: data.source }),
  }
}

function main() {
  const args = parseArgs(process.argv)
  let turns = 0
  let withRich = 0
  let richOnly = 0
  let mixed = 0
  for (const file of sessionFiles(args.dir)) {
    const groups = new Map()
    for (const event of sessionEvents(file)) {
      const type = event.type
      if (!SURFACE_TYPES.has(type)) continue
      if (type === 'turn/end') continue
      const turn = event.data?.turn
      if (typeof turn !== 'number') continue
      const projected = projectEvent(event)
      if (projected === null) continue
      const list = groups.get(turn) ?? []
      list.push(projected)
      groups.set(turn, list)
    }
    for (const [, events] of groups) {
      turns += 1
      const delta = computeTurnDelta(events, 0)
      if (!delta.hasRichBlocks) continue
      withRich += 1
      if (delta.segments.length === 0 && delta.errorLines.length === 0) richOnly += 1
      else mixed += 1
    }
  }
  const textOnly = turns - withRich
  const result = {
    turns,
    withRich,
    richOnly,
    mixed,
    textOnly,
    richOnlyRatio: turns === 0 ? 0 : richOnly / turns,
    mixedRatio: turns === 0 ? 0 : mixed / turns,
    textOnlyRatio: turns === 0 ? 0 : textOnly / turns,
  }
  mkdirSync(dirname(args.out), { recursive: true })
  writeFileSync(args.out, JSON.stringify(result, null, 2) + '\n')
  if (args.json) console.log(JSON.stringify(result))
  else {
    console.log(`rich-share: turns=${String(turns)} withRich=${String(withRich)} richOnly=${String(richOnly)} mixed=${String(mixed)}`)
    console.log(`richOnlyRatio=${(result.richOnlyRatio * 100).toFixed(2)}% mixedRatio=${(result.mixedRatio * 100).toFixed(2)}% textOnly==turns-withRich ${textOnly === turns - withRich ? 'OK' : 'VIOLATED'}`)
  }
}

main()
