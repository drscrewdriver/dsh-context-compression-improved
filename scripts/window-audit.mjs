#!/usr/bin/env node
/**
 * window-audit.mjs — the two R1 numbers, measured instead of inferred
 * (plan cci-absorb-2026-12 task_3.1).
 *
 * Scans every `session*.jsonl(.zstd)` under `$DSH_HOME/sessions` and reports:
 *
 *   switches      request/context entries whose contextWindow differs from the
 *                 previous one in the same session (window switches)
 *   unseen        of those, how many named a provider\0model that was neither
 *                 in the last-known cache nor seen earlier in this session
 *   unseenRatio   unseen / switches (denominator named)
 *   intersection  sessions with >=1 switch AND a window < 400k
 *   windowDist    the distinct contextWindow values seen (latest per session)
 *
 * The two denominators are reported separately: sessions scanned for windows vs
 * sessions scanned for events. They differ when a session has no request/context.
 *
 * Usage: node scripts/window-audit.mjs [--dir <sessionsDir>] [--json]
 * @module scripts/window-audit
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
const SMALL_WINDOW = 400_000

function parseArgs(argv) {
  const args = { dir: process.env.DSH_HOME === undefined || process.env.DSH_HOME === '' ? join(homedir(), '.dsh', 'sessions') : join(process.env.DSH_HOME, 'sessions'), json: false }
  for (let index = 2; index < argv.length; index += 1) {
    if (argv[index] === '--dir') { args.dir = argv[index + 1]; index += 1 } else if (argv[index] === '--json') args.json = true
  }
  return args
}

/** Every session log below `root`, depth-first, sorted for determinism. */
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

/** Decode one session log into event objects (bad lines skipped). */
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

function main() {
  const args = parseArgs(process.argv)
  const files = sessionFiles(args.dir)
  const lastKnown = new Map()
  const windowDist = new Map()
  let switches = 0
  let unseen = 0
  let windowSessions = 0
  let sessionsWithSwitch = 0
  let intersection = 0
  const details = []
  for (const file of files) {
    const events = sessionEvents(file)
    let previous
    let latest
    let sessionSwitches = 0
    let sessionUnseen = 0
    const seenRoutes = new Set()
    for (const event of events) {
      if (event?.type !== 'request/context') continue
      const data = event.data ?? {}
      const key = `${String(data.provider)}\0${String(data.model)}`
      const window = typeof data.contextWindow === 'number' ? data.contextWindow : undefined
      if (window !== undefined) {
        windowDist.set(window, (windowDist.get(window) ?? 0) + 1)
        latest = window
      }
      seenRoutes.add(key)
      if (previous !== undefined && window !== undefined && previous !== window) {
        switches += 1
        sessionSwitches += 1
        if (!lastKnown.has(key) && !seenRoutes.has(key)) {
          unseen += 1
          sessionUnseen += 1
        }
      }
      if (window !== undefined) lastKnown.set(key, window)
      previous = window ?? previous
    }
    if (latest !== undefined) windowSessions += 1
    if (sessionSwitches > 0) {
      sessionsWithSwitch += 1
      if (latest !== undefined && latest < SMALL_WINDOW) {
        intersection += 1
        details.push({ file, window: latest, switches: sessionSwitches, unseen: sessionUnseen })
      }
    }
  }
  const result = {
    sessionsScanned: files.length,
    windowSessions,
    sessionsWithSwitch,
    switches,
    unseen,
    unseenRatio: switches === 0 ? 0 : unseen / switches,
    intersection,
    intersectionSessions: details,
    windowDist: [...windowDist.entries()].sort((left, right) => right[1] - left[1]).map(([window, count]) => ({ window, count })),
    source: args.dir,
  }
  if (args.json) {
    console.log(JSON.stringify(result, null, 2))
    return
  }
  console.log(`window-audit: sessions=${String(files.length)} (window-bearing ${String(windowSessions)})`)
  console.log(`switches=${String(switches)}, unseen=${String(unseen)}, unseenRatio=${(result.unseenRatio * 100).toFixed(1)}%`)
  console.log(`intersection(<400k ∩ has-switch)=${String(intersection)} of ${String(sessionsWithSwitch)} switching sessions`)
  console.log('windowDist: ' + result.windowDist.slice(0, 10).map(entry => `${String(entry.window)}×${String(entry.count)}`).join(', '))
}

main()
