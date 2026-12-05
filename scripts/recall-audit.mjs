#!/usr/bin/env node
/**
 * Recall audit for `context_compression_retrieve` (plan cci-recall-hardening).
 *
 * Two modes, one classification vocabulary:
 *
 *   --expect   Read a frozen sample (`_retrieve_audit.json`) and re-derive the
 *              §14.2 verdicts from the recorded tool output. This is the
 *              regression fixture: it must keep printing
 *              `67 calls: 50 ok / 3 no-match / 14 error`.
 *
 *   (default)  Walk `~/.dsh/sessions/<workspace>/<session>/session.v4.jsonl.zstd`,
 *              decompress every zstd frame, pair `tool/call` with its
 *              `tool/result` by callId, and classify each retrieve call the
 *              same way. This is the live measurement: the acceptance bar is
 *              `no-match + error < 5%`.
 *
 * The classifier reads the TOOL OUTPUT, not the current source, so an audit of
 * historical sessions stays honest about what the tool answered back then.
 *
 * Usage:
 *   node scripts/recall-audit.mjs --expect
 *   node scripts/recall-audit.mjs [--sessions <dir>] [--json]
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { zstdDecompressSync } from 'node:zlib'

const RETRIEVE = 'context_compression_retrieve'
const SAMPLE = '_retrieve_audit.json'
const ZSTD_MAGIC = 0xfd2fb528

/** Verdict classes. `ok`/`no-match` are successes, everything else is an error. */
const CLASSES = Object.freeze({
  OK: 'ok',
  NO_MATCH: 'no-match',
  SEQ_NOT_SERVABLE: 'error:seq-not-servable',
  REF_FORMAT: 'error:ref-format',
  TAILTRIM_INVALID: 'error:tailtrim-invalid',
  RANGE_OUT_OF_BOUNDS: 'error:range-out-of-bounds',
  CROSS_SESSION: 'error:cross-session',
  ROUTING: 'error:routing',
  OTHER: 'error:other',
})

const isNoMatch = verdict => verdict === CLASSES.NO_MATCH

/**
 * Classify one recorded tool reply.
 *
 * A SUCCESSFUL recall can contain the word `Error:` — it is quoting the very
 * tool output it recovered. So the success shapes are matched FIRST and only a
 * reply that is not a successful envelope is treated as a refusal. (Getting
 * this order wrong silently reclassified three good recalls as errors when
 * this script was first written.)
 */
function classify(resultText) {
  const text = String(resultText ?? '')
  if (/^source: session:\/\//.test(text) || /^source: session:\/\//m.test(text)) {
    if (/\[no matches/.test(text) || /absence here does not mean it never happened/.test(text)) {
      return CLASSES.NO_MATCH
    }
    return CLASSES.OK
  }
  if (/\[no matches/.test(text) || /absence here does not mean it never happened/.test(text)) {
    return CLASSES.NO_MATCH
  }
  if (/no event with seq \d+/.test(text)) return CLASSES.SEQ_NOT_SERVABLE
  if (/boundary event with no recoverable text body/.test(text)) return CLASSES.SEQ_NOT_SERVABLE
  if (/carries no textual content blocks/.test(text)) return CLASSES.SEQ_NOT_SERVABLE
  if (/is not a recoverable text event|is not a tool\/result in the current session/.test(text)) {
    return CLASSES.SEQ_NOT_SERVABLE
  }
  if (/ref must be session:\/\//.test(text)) return CLASSES.REF_FORMAT
  if (/not a published tailtrim group|not a valid published TailTrim group/.test(text)) {
    return CLASSES.TAILTRIM_INVALID
  }
  if (/start_line \d+ is (outside|beyond)/.test(text)) return CLASSES.RANGE_OUT_OF_BOUNDS
  if (/cross-session recall is not enabled|may only read the caller's current session/.test(text)) {
    return CLASSES.CROSS_SESSION
  }
  if (/only `run_code` is callable directly|unknown tool/.test(text)) return CLASSES.ROUTING
  if (/^Error:|^Error\b/m.test(text)) return CLASSES.OTHER
  return CLASSES.OTHER
}

/** Split a concatenated zstd file into frames and decompress each one. */
function decompressFrames(buffer) {
  const frames = []
  let start = -1
  for (let offset = 0; offset + 3 < buffer.length; offset++) {
    if (buffer.readUInt32LE(offset) !== ZSTD_MAGIC) continue
    if (start >= 0) frames.push(buffer.subarray(start, offset))
    start = offset
    offset += 3
  }
  if (start >= 0) frames.push(buffer.subarray(start))
  const parts = []
  for (const frame of frames) {
    try {
      parts.push(zstdDecompressSync(frame).toString('utf8'))
    } catch {
      // A torn trailing frame is normal for a live session; skip it.
    }
  }
  return parts.join('')
}

/** Every `session.v4.jsonl.zstd` under a sessions root. */
function findSessionLogs(root) {
  const found = []
  const walk = dir => {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (entry.name === 'session.v4.jsonl.zstd') found.push(path)
    }
  }
  walk(root)
  return found
}

/** Pair tool calls with results inside one decoded log, then classify retrieves. */
function auditLog(text) {
  const calls = new Map()
  const verdicts = []
  for (const line of text.split('\n')) {
    if (line === '') continue
    let record
    try {
      record = JSON.parse(line)
    } catch {
      continue
    }
    if (record.type === 'tool/call') {
      calls.set(String(record.data?.callId), String(record.data?.name ?? ''))
      continue
    }
    if (record.type !== 'tool/result') continue
    const callId = String(record.data?.message?.toolCallId ?? '')
    if (calls.get(callId) !== RETRIEVE) continue
    const blocks = record.data?.message?.content
    const resultText = Array.isArray(blocks)
      ? blocks.filter(block => block?.type === 'text').map(block => block.text).join('\n')
      : ''
    verdicts.push({
      callId,
      at: Number(record.time) || 0,
      verdict: classify(resultText),
    })
  }
  return verdicts
}

function summarize(verdicts) {
  const counts = new Map()
  for (const entry of verdicts) counts.set(entry.verdict, (counts.get(entry.verdict) ?? 0) + 1)
  const total = verdicts.length
  const ok = verdicts.filter(entry => entry.verdict === CLASSES.OK).length
  const noMatch = verdicts.filter(entry => isNoMatch(entry.verdict)).length
  const error = total - ok - noMatch
  return { total, ok, noMatch, error, counts }
}

function printSummary(label, summary) {
  const ratio = summary.total === 0 ? 0 : ((summary.noMatch + summary.error) / summary.total) * 100
  console.log(`${label}: ${String(summary.total)} calls: ${String(summary.ok)} ok / ${String(summary.noMatch)} no-match / ${String(summary.error)} error`)
  console.log(`  no-match+error = ${ratio.toFixed(1)}% (target < 5%)`)
  for (const [verdict, count] of [...summary.counts].sort((left, right) => right[1] - left[1])) {
    console.log(`  ${verdict}: ${String(count)}`)
  }
  return ratio
}

function runExpect(json) {
  const rows = JSON.parse(readFileSync(json, 'utf8'))
  const retrieves = rows.filter(row => row.name === RETRIEVE)
  const verdicts = retrieves.map(row => ({ callId: row.file, verdict: classify(row.res) }))
  const summary = summarize(verdicts)
  printSummary('--expect', summary)
  return summary
}

function runScan(root, sinceMs) {
  const logs = findSessionLogs(root)
  const verdicts = []
  let unreadable = 0
  for (const log of logs) {
    try {
      verdicts.push(...auditLog(decompressFrames(readFileSync(log))))
    } catch {
      unreadable += 1
    }
  }
  const inWindow = sinceMs === undefined ? verdicts : verdicts.filter(entry => entry.at >= sinceMs)
  const summary = summarize(inWindow)
  console.log(`sessions scanned: ${String(logs.length)} (unreadable: ${String(unreadable)})`)
  if (sinceMs !== undefined) {
    console.log(`window: calls at or after ${new Date(sinceMs).toISOString()}`)
    printSummary('all-time (historical baggage included)', summarize(verdicts))
  }
  printSummary('live', summary)
  return summary
}

function main(argv) {
  const args = new Set(argv)
  const rootIndex = argv.indexOf('--sessions')
  const root = rootIndex >= 0 ? argv[rootIndex + 1] : join(homedir(), '.dsh', 'sessions')
  const sinceIndex = argv.indexOf('--since')
  const sinceMs = sinceIndex >= 0 ? Date.parse(argv[sinceIndex + 1]) : undefined
  const summary = args.has('--expect') ? runExpect(SAMPLE) : runScan(root, sinceMs)
  if (args.has('--json')) console.log(JSON.stringify(summary))
  // Exit non-zero only when the acceptance bar is missed, so the script is
  // usable as a gate rather than a report nobody reads.
  const ratio = summary.total === 0 ? 0 : (summary.noMatch + summary.error) / summary.total
  return ratio < 0.05 ? 0 : 1
}

process.exit(main(process.argv.slice(2)))
