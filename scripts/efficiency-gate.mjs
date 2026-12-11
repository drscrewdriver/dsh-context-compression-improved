#!/usr/bin/env node
/**
 * efficiency-gate.mjs — deterministic efficiency gate (plan cci-absorb-2026-12 R4).
 *
 * Three deterministic metrics, one tolerance constant, no wall-clock judgement:
 *
 *   replayRetainedRatio  Σretained / Σsource over the frozen corpus' cards
 *   cardBytes            Σ card characters over the same corpus
 *   recallFailRate       (noMatch + error) / calls from `recall-audit --expect`
 *
 * Wall clock is printed as advisory only. `DEFAULT_TOLERANCE = 0.20` is the ONE
 * tolerance used by both `--check` and `--rebaseline` (owner ruling: +20%, not 3%,
 * because R2 deliberately adds verbatim user text to cards).
 *
 * Modes:
 *   --check        compare against .bench-baseline.json (default)
 *   --rebaseline   write a new baseline (local only; refuses in CI, dirty tree,
 *                  or a degradation beyond the tolerance)
 *   --self-test    assert the +19% / +20% / +21% boundaries and the recall floor
 *
 * @module scripts/efficiency-gate
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')
const BASELINE = join(ROOT, '.bench-baseline.json')
const REPLAY = join(HERE, 'turntail-replay.mjs')
const RECALL = join(HERE, 'recall-audit.mjs')

/** Owner ruling 2026-12-14: allow +20% over the baseline, not +3%. */
export const DEFAULT_TOLERANCE = 0.20
/** Absolute floor for recall regressions (a relative +20% of 2% is noise). */
export const RECALL_ABSOLUTE_FLOOR = 0.01

/** Files whose text is model-facing (shared with verify-release's gate). */
export const MODEL_FACING_SOURCES = [
  'packages/selector/src/runtime/turn-tail/card.ts',
  'packages/selector/src/runtime/retrieve.ts',
  'packages/selector/src/runtime/sediment-card.ts',
  'packages/selector/src/runtime/tail-trim.ts',
  'packages/selector/src/runtime/tool-names.ts',
  'packages/selector/src/runtime/sediment-publish.ts',
  'packages/selector/src/runtime/digest/protected-user.ts',
  'packages/selector/src/runtime/digest/assemble.ts',
]

/** Diff faces that can move the replay ratio (the only full-replay trigger). */
const RATIO_AFFECTING = [
  'packages/selector/src/runtime/turn-tail/',
  'packages/selector/src/runtime/sediment-',
  'packages/selector/src/reducers.ts',
]

const args = new Set(process.argv.slice(2))

function git(argv) {
  return execFileSync('git', argv, { cwd: ROOT, encoding: 'utf8' }).trim()
}

/** Previous release tag, or '' when this is the first tagged history. */
function previousTag() {
  try {
    return git(['describe', '--tags', '--abbrev=0', 'HEAD^'])
  } catch {
    return ''
  }
}

/** Files changed since the previous tag (empty when no tag). */
function changedFiles() {
  const prev = previousTag()
  if (prev === '') return { prev: '', files: [] }
  const out = git(['diff', '--name-only', `${prev}..HEAD`])
  return { prev, files: out === '' ? [] : out.split('\n') }
}

function hits(files, prefixes) {
  return files.filter(file => prefixes.some(prefix => file.startsWith(prefix)))
}

/** The frozen corpus location (never in the repo; DSH_HOME by default). */
function corpusPath() {
  if (process.env.CCI_BENCH_CORPUS !== undefined && process.env.CCI_BENCH_CORPUS !== '') return process.env.CCI_BENCH_CORPUS
  const home = process.env.DSH_HOME !== undefined && process.env.DSH_HOME !== '' ? process.env.DSH_HOME : join(homedir(), '.dsh')
  return join(home, 'cci-bench-corpus.jsonl')
}

function corpusSha(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

/**
 * The audit's JSON is the LAST line of its stdout: the human report shares the
 * same stream. Pick that line rather than the whole buffer.
 * @param stdout - combined stdout text.
 * @returns the parsed record.
 */
function lastJsonLine(stdout) {
  const lines = stdout.split('\n').map(line => line.trim()).filter(line => line.startsWith('{'))
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      return JSON.parse(lines[index])
    } catch {
      // keep looking upward: a report line may look like JSON
    }
  }
  throw new Error('recall-audit produced no JSON line')
}

/**
 * Run the recall audit and return its body whatever its exit status.
 * @returns the audit record.
 */
function recallAudit() {
  let stdout
  try {
    stdout = execFileSync('node', [RECALL, '--expect', '--json'], { cwd: ROOT, encoding: 'utf8' })
  } catch (error) {
    const captured = error && typeof error === 'object' ? error.stdout : undefined
    if (typeof captured !== 'string' || captured.trim() === '') throw error
    stdout = captured
  }
  return lastJsonLine(stdout)
}

/**
 * Run the frozen corpus once and derive the three deterministic metrics.
 * @param corpus - frozen JSONL path.
 */
function measure(corpus) {
  const started = performance.now()
  const replay = JSON.parse(execFileSync('node', [REPLAY, '--corpus', corpus, '--json'], {
    cwd: ROOT, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024,
  }))
  let retained = 0
  let source = 0
  let cardBytes = 0
  for (const row of replay.rows ?? []) {
    retained += row.retained ?? 0
    source += row.source ?? 0
    cardBytes += row.cardChars ?? 0
  }
  // `recall-audit --expect` exits 1 when the fail rate misses its target: that
  // is a MEASUREMENT, not a crash. Without this the gate dies on a corpus whose
  // recall is bad exactly when the number matters most.
  const recall = recallAudit()
  const calls = recall.total ?? 0
  return {
    replayRetainedRatio: source === 0 ? 0 : retained / source,
    cardBytes,
    recallFailRate: calls === 0 ? 0 : ((recall.noMatch ?? 0) + (recall.error ?? 0)) / calls,
    wallClockMs: Math.round(performance.now() - started),
  }
}

/** Relative degradation; higher means worse. Ratio uses the inverse direction. */
export function degradeOf(kind, baseline, now) {
  if (kind === 'replayRetainedRatio') return baseline === 0 ? 0 : (baseline - now) / baseline
  return baseline === 0 ? (now === 0 ? 0 : Number.POSITIVE_INFINITY) : (now - baseline) / baseline
}

/**
 * Judge three metrics against a baseline. Boundaries are strict: exactly +20%
 * passes, +20%+ε fails.
 */
export function judgeMetrics(baseline, now) {
  const failures = []
  const ratioDegrade = degradeOf('replayRetainedRatio', baseline.replayRetainedRatio, now.replayRetainedRatio)
  if (ratioDegrade > DEFAULT_TOLERANCE) failures.push(`replayRetainedRatio -${(ratioDegrade * 100).toFixed(1)}%`)
  const bytesDegrade = degradeOf('cardBytes', baseline.cardBytes, now.cardBytes)
  if (bytesDegrade > DEFAULT_TOLERANCE) failures.push(`cardBytes +${(bytesDegrade * 100).toFixed(1)}%`)
  const recallLimit = Math.max(baseline.recallFailRate * (1 + DEFAULT_TOLERANCE), baseline.recallFailRate + RECALL_ABSOLUTE_FLOOR)
  if (now.recallFailRate > recallLimit) {
    failures.push(`recallFailRate ${(now.recallFailRate * 100).toFixed(2)}% > ${(recallLimit * 100).toFixed(2)}%`)
  }
  return { failures, ratioDegrade, bytesDegrade }
}

function pct(baseline, now) {
  if (baseline === 0) return now === 0 ? '0.0%' : 'new'
  return `${degradeOf('replayRetainedRatio', baseline, now) >= 0 ? '+' : ''}${((degradeOf('replayRetainedRatio', baseline, now)) * 100).toFixed(1)}%`
}

function printMetrics(baseline, now) {
  console.log(`replayRetainedRatio: ${now.replayRetainedRatio.toFixed(4)} (baseline ${baseline.replayRetainedRatio.toFixed(4)}, Δ ${pct(baseline.replayRetainedRatio, now.replayRetainedRatio)})`)
  console.log(`cardBytes: ${String(now.cardBytes)} (baseline ${String(baseline.cardBytes)}, Δ ${pct(baseline.cardBytes, now.cardBytes)})`)
  console.log(`recallFailRate: ${(now.recallFailRate * 100).toFixed(2)}% (baseline ${(baseline.recallFailRate * 100).toFixed(2)}%)`)
  console.log(`wallClockMs: ${String(now.wallClockMs)} (advisory, not gated)`)
}

function selfTest() {
  const base = { replayRetainedRatio: 1, cardBytes: 1_000, recallFailRate: 0.02 }
  const at = (delta) => ({ replayRetainedRatio: 1 - delta, cardBytes: 1_000 * (1 + delta), recallFailRate: 0.02 })
  const cases = [
    ['+19%', at(0.19), true],
    ['+20%', at(0.20), true],
    ['+21%', at(0.21), false],
  ]
  let failed = 0
  for (const [label, now, ok] of cases) {
    const verdict = judgeMetrics(base, now).failures.length === 0
    const good = verdict === ok
    if (!good) failed += 1
    console.log(`boundary ${label}: judge=${verdict ? 'pass' : 'fail'} expected=${ok ? 'pass' : 'fail'} ${good ? 'OK' : 'MISMATCH'}`)
  }
  const recallPass = { replayRetainedRatio: 1, cardBytes: 1_000, recallFailRate: 0.024 }
  const recallFloor = { replayRetainedRatio: 1, cardBytes: 1_000, recallFailRate: 0.0301 }
  const pass = judgeMetrics(base, recallPass).failures.length === 0
  const fail = judgeMetrics(base, recallFloor).failures.length > 0
  if (!pass || !fail) failed += 1
  console.log(`recall boundary: +20% (0.024) ${pass ? 'pass' : 'FAIL'}, 0.0301 ${fail ? 'fail' : 'FAIL'}`)
  if (failed > 0) process.exitCode = 1
}

function main() {
  if (args.has('--self-test')) {
    selfTest()
    return
  }
  if (args.has('--rebaseline')) {
    if ((process.env.CI ?? '') !== '') {
      console.error('efficiency: REFUSED (--rebaseline is local-only)')
      process.exitCode = 2
      return
    }
    if (git(['status', '--porcelain']) !== '') {
      console.error('efficiency: REFUSED (working tree is dirty; commit the phase first)')
      process.exitCode = 2
      return
    }
    const corpus = corpusPath()
    if (!existsSync(corpus)) {
      console.log(`efficiency: SKIPPED (no frozen corpus at ${corpus})`)
      return
    }
    const now = measure(corpus)
    const previous = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : null
    if (previous !== null) {
      const { failures, ratioDegrade, bytesDegrade } = judgeMetrics(previous, now)
      printMetrics(previous, now)
      if (failures.length > 0) {
        console.error(`efficiency: REFUSED (degradation beyond +${(DEFAULT_TOLERANCE * 100).toFixed(0)}%: ${failures.join(', ')})`)
        process.exitCode = 1
        return
      }
      for (const degrade of [ratioDegrade, bytesDegrade]) {
        if (degrade > 0.10) console.log(`perf(tolerance-used): ${(degrade * 100).toFixed(1)}% (within +${(DEFAULT_TOLERANCE * 100).toFixed(0)}%)`)
      }
    }
    const baseline = {
      corpusSha256: corpusSha(corpus),
      replayRetainedRatio: now.replayRetainedRatio,
      recallFailRate: now.recallFailRate,
      cardBytes: now.cardBytes,
    }
    writeFileSync(BASELINE, JSON.stringify(baseline, null, 2) + '\n')
    console.log(`efficiency: baseline written to ${BASELINE}`)
    return
  }

  const corpus = corpusPath()
  if (!existsSync(BASELINE)) {
    console.log('efficiency: SKIPPED (no baseline)')
    return
  }
  if (!existsSync(corpus)) {
    console.log(`efficiency: SKIPPED (no frozen corpus at ${corpus})`)
    return
  }
  const baseline = JSON.parse(readFileSync(BASELINE, 'utf8'))
  if (baseline.corpusSha256 !== corpusSha(corpus)) {
    console.log('efficiency: SKIPPED (corpus changed)')
    return
  }
  const { prev, files } = changedFiles()
  if (prev !== '') {
    const ratioFiles = hits(files, RATIO_AFFECTING)
    if (ratioFiles.length === 0) {
      console.log('efficiency: SKIPPED (no ratio-affecting diff)')
      return
    }
  }
  const now = measure(corpus)
  printMetrics(baseline, now)
  const { failures } = judgeMetrics(baseline, now)
  if (failures.length > 0) {
    console.error(`efficiency: FAIL (${failures.join(', ')}; tolerance +${(DEFAULT_TOLERANCE * 100).toFixed(0)}%)`)
    process.exitCode = 1
    return
  }
  console.log(`efficiency: PASS (tolerance +${(DEFAULT_TOLERANCE * 100).toFixed(0)}%)`)
}

const invokedDirectly = process.argv[1] !== undefined
  && import.meta.url === pathToFileURL(process.argv[1]).href
if (invokedDirectly) main()
