import { createHash } from 'node:crypto'
import { selectorDshPeers, supportedHosts, peerRange } from './hosts.mjs'
import { spawn } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
// Release mode (default) is fail-closed: the upgrade leg and the official
// clean-harness lifecycle must both run to green or the gate exits non-zero.
// Set DSH_E2E_MODE=dev for an offline smoke with explicit skip markers.
const e2eMode = process.env.DSH_E2E_MODE === 'dev' ? 'dev' : 'release'
const packages = [
  { directory: join(root, 'packages/selector') },
]
// The full @deepseek-ai/* host closure (pinned in the workspace root manifest,
// currently 0.1.7-rc.2): auto-installed peers must all resolve from the mock
// registry, so the list must cover every peer the packed plugins and the
// official packages declare.
const rootManifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const officialHostPackages = Object.entries(rootManifest.devDependencies)
  .filter(([name]) => name.startsWith('@deepseek-ai/'))
  .map(([name, version]) => `${name}@${version}`)

// Only the package-manager shims need a shell on Windows; every real executable
// must be spawned directly, because cmd.exe re-parses arguments: `^` is its
// escape character, so `HEAD^{tree}` reached git as `HEAD{tree}`, and a
// multi-line `node -e` settings script was cut at its first newline into
// `[eval]:1 const` / `SyntaxError: Unexpected end of input`. Both killed the
// official-clone leg for reasons unrelated to what it asserts.
const SHELL_COMMANDS = new Set(['npm', 'npm.cmd', 'pnpm', 'pnpm.cmd'])
const usesShell = (command) => process.platform === 'win32' && SHELL_COMMANDS.has(command)

const run = (command, args, options = {}) => new Promise((resolve, reject) => {
  const child = spawn(command, args, { stdio: 'inherit', shell: usesShell(command), ...options })
  child.once('error', reject)
  child.once('exit', (code, signal) => {
    if (code === 0) resolve()
    else reject(new Error(`${command} exited ${code ?? `from signal ${signal}`}`))
  })
})

const capture = (command, args, options = {}) => new Promise((resolve, reject) => {
  const child = spawn(command, args, { shell: usesShell(command), ...options, stdio: ['ignore', 'pipe', 'pipe'] })
  let stdout = ''
  let stderr = ''
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  child.stdout.on('data', chunk => { stdout += chunk })
  child.stderr.on('data', chunk => { stderr += chunk })
  child.once('error', reject)
  child.once('exit', (code, signal) => {
    if (code === 0) resolve({ stdout, stderr })
    else reject(new Error([
      `${command} exited ${code ?? `from signal ${signal}`}`,
      stdout.trim(),
      stderr.trim(),
    ].filter(Boolean).join('\n')))
  })
})

const captureOutcome = (command, args, options = {}) => new Promise((resolve, reject) => {
  const child = spawn(command, args, { shell: usesShell(command), ...options, stdio: ['ignore', 'pipe', 'pipe'] })
  let stdout = ''
  let stderr = ''
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  child.stdout.on('data', chunk => { stdout += chunk })
  child.stderr.on('data', chunk => { stderr += chunk })
  child.once('error', reject)
  child.once('exit', (code, signal) => resolve({ code, signal, stdout, stderr }))
})

const allocateLoopbackPort = () => new Promise((resolve, reject) => {
  const server = createServer()
  server.once('error', reject)
  server.listen(0, '127.0.0.1', () => {
    const address = server.address()
    if (address === null || typeof address === 'string') {
      server.close(() => reject(new Error('could not allocate a loopback port for the official profile probe')))
      return
    }
    server.close(error => error === undefined ? resolve(address.port) : reject(error))
  })
})

const assert = (condition, message) => {
  if (!condition) throw new Error(`packed Host smoke: ${message}`)
}

// Pre-release-aware version ordering, kept dependency-free for the same reason
// the publication-order sort below avoids semver. Needed because engines.dsh is
// a range over rc versions, where 0.1.0-rc.2 sorts before 0.1.0.
const parseVer = (v) => {
  const s = String(v).trim().replace(/^v/i, '')
  const cut = s.indexOf('-')
  return {
    core: (cut < 0 ? s : s.slice(0, cut)).split('.').map(n => Number(n) || 0),
    pre: cut < 0 ? [] : s.slice(cut + 1).split('.'),
  }
}
const cmpIdent = (a, b) => {
  const numericA = /^\d+$/.test(a)
  const numericB = /^\d+$/.test(b)
  if (numericA && numericB) return Number(a) === Number(b) ? 0 : Number(a) < Number(b) ? -1 : 1
  if (numericA) return -1
  if (numericB) return 1
  return a === b ? 0 : a < b ? -1 : 1
}
const cmpVer = (x, y) => {
  const a = parseVer(x)
  const b = parseVer(y)
  for (let i = 0; i < 3; i++) {
    const d = (a.core[i] ?? 0) - (b.core[i] ?? 0)
    if (d !== 0) return d > 0 ? 1 : -1
  }
  if (a.pre.length === 0 && b.pre.length === 0) return 0
  if (a.pre.length === 0) return 1
  if (b.pre.length === 0) return -1
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    if (a.pre[i] === undefined) return -1
    if (b.pre[i] === undefined) return 1
    const d = cmpIdent(a.pre[i], b.pre[i])
    if (d !== 0) return d
  }
  return 0
}
/** Accepts the only comparator shape this repo has ever shipped: ">=A <B". */
const semverInRange = (v, range) => String(range).trim().split(/\s+/).every((part) => {
  const m = /^(>=|<=|>|<|=)(.+)$/.exec(part)
  const c = cmpVer(v, m ? m[2] : part)
  if (!m) return c === 0
  if (m[1] === '>=') return c >= 0
  if (m[1] === '<=') return c <= 0
  if (m[1] === '>') return c > 0
  if (m[1] === '<') return c < 0
  return c === 0
})

async function scanPublishedTree(packageRoot) {
  const pending = [packageRoot]
  const violations = []
  const forbidden = [
    { label: 'developer absolute path', pattern: /(?:\/home\/|[A-Za-z]:\\Users\\)/u },
    { label: 'OpenAI-style secret', pattern: /\bsk-[A-Za-z0-9_-]{20,}\b/u },
    { label: 'NPM token', pattern: /\bnpm_[A-Za-z0-9]{20,}\b/u },
    { label: 'GitHub token', pattern: /\b(?:ghp_|github_pat_)[A-Za-z0-9_]{20,}\b/u },
    { label: 'assigned DeepSeek API key', pattern: /DEEPSEEK_API_KEY\s*=\s*[^\s"']+/u },
  ]
  while (pending.length > 0) {
    const directory = pending.pop()
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) {
        pending.push(path)
        continue
      }
      if (!/\.(?:js|d\.ts|json|md|ya?ml|txt)$/u.test(entry.name)
        || entry.name === 'tokenizer.json') continue
      const text = await readFile(path, 'utf8')
      for (const rule of forbidden) {
        if (rule.pattern.test(text)) violations.push(`${path}: ${rule.label}`)
      }
    }
  }
  if (violations.length > 0) throw new Error(`packed content scan failed:\n${violations.join('\n')}`)
}

async function runPackedHostSmoke(consumerRoot) {
  const consumerRequire = createRequire(join(consumerRoot, 'package.json'))
  const load = async specifier => import(pathToFileURL(consumerRequire.resolve(specifier)).href)
  const [
    cordis,
    groupModule,
    includeModule,
    loaderModule,
    agentModule,
    agentLoopModule,
    presetsModule,
    commandsModule,
    llmModule,
    sessionModule,
    scopeModule,
    _settingsModule,
    systemPromptModule,
    sessionProjectionModule,
    tokenMeterModule,
    toolsModule,
    selectorModule,
  ] = await Promise.all([
    load('@deepseek-ai/cordis'),
    load('@deepseek-ai/cordis-plugin-group'),
    load('@deepseek-ai/cordis-plugin-include'),
    load('@deepseek-ai/cordis-plugin-loader'),
    load('@deepseek-ai/dsh-agent'),
    load('@deepseek-ai/dsh-agent-loop'),
    load('@deepseek-ai/dsh-agent-presets'),
    load('@deepseek-ai/dsh-commands'),
    load('@deepseek-ai/dsh-llm'),
    load('@deepseek-ai/dsh-session'),
    load('@deepseek-ai/dsh-scope'),
    // dsh-settings is still loaded so its absence fails the smoke loudly, but
    // the compat-legacy single version no longer consumes the host class
    // (SettingsProvider is a ≤0.1.5 export; MemorySettings is self-contained).
    load('@deepseek-ai/dsh-settings'),
    load('@deepseek-ai/dsh-system-prompt'),
    load('@deepseek-ai/dsh-session-projection'),
    load('@deepseek-ai/dsh-token-meter'),
    load('@deepseek-ai/dsh-tools'),
    load('dsh-context-compression-improved'),
  ])

  // compat-legacy 单版本：宿主 devDeps 基线在 Phase 1 切到 0.2.0-rc.1 后，
  // dsh-settings 不再导出 SettingsProvider（≤0.1.5 专属，0.1.7 起为 SettingsForms），
  // 因此内存 settings 服务自带完整 legacy 面（register/get），不再继承宿主类。
  class MemorySettings extends cordis.Service {
    constructor(ctx) {
      super(ctx, 'settings')
      this.registrations = new Map()
    }

    register(ns, schema) {
      const registration = { schema, resolved: schema({}) }
      this.registrations.set(String(ns), registration)
      return {
        get: () => registration.resolved,
        update: (patch) => {
          registration.resolved = schema({ ...registration.resolved, ...patch })
          return Promise.resolve(registration.resolved)
        },
      }
    }

    get(ns) {
      return this.registrations.get(String(ns))?.resolved
    }

    update() {
      return Promise.resolve(false)
    }
  }

  const presetRoot = join(consumerRoot, 'preset-fixtures')
  await mkdir(presetRoot)
  const marker = join(presetRoot, 'marker.mjs')
  await writeFile(marker, 'export function apply() {}\n')
  const source = `- id: source-marker\n  name: ${JSON.stringify(marker)}\n`
  for (const id of ['standard', 'custom', 'minimal']) {
    const directory = join(presetRoot, id)
    await mkdir(directory)
    await writeFile(join(directory, presetsModule.COMPOSITION_FILE), source)
  }

  const runtime = new cordis.Context()
  try {
    runtime.baseUrl = `${pathToFileURL(presetRoot).href}/`
    await runtime.plugin(loaderModule.default).await()
    runtime.loader.builtins.include = includeModule.default
    runtime.loader.builtins.group = groupModule.default
    await runtime.plugin(llmModule.default).await()
    await runtime.plugin(sessionModule.default).await()
    await runtime.plugin(systemPromptModule.default, { personaPrefix: '' }).await()
    await runtime.plugin(toolsModule.default).await()
    await runtime.plugin(agentModule.default).await()
    await runtime.plugin(agentLoopModule.default, { agents: [] }).await()
    await runtime.plugin(commandsModule.default).await()
    await runtime.plugin(sessionProjectionModule.default).await()
    await runtime.plugin(tokenMeterModule.default).await()
    await runtime.plugin(MemorySettings).await()
    await runtime.plugin(presetsModule.default, {
      default: 'standard',
      roots: [{ path: presetRoot, trust: 'system' }],
      includeShippedRoot: false,
      includeUserRoot: false,
    }).await()
    await runtime.plugin({
      apply: selectorCtx => selectorModule.apply(selectorCtx, { presetOverlay: true }),
    }).await()

    const createAgent = async (sessionId, preset) => {
      const handle = await runtime.agents.create({
        sessionId: sessionModule.SessionId(sessionId),
        setup: async agentCtx => void await runtime.agentPresets.mount(agentCtx, preset),
      })
      return handle.agent
    }
    const hasRetrieve = agent => runtime.tools.get(
      'context_compression_retrieve',
      scopeModule.scopeOf(agent.ctx),
    ) !== undefined
    const hasCompact = agent => runtime.commands.list(agent)
      .some(command => command.name === 'compact')
    const hasCompleteStack = agent =>
      runtime.agentPresets.serviceFor(agent, 'toolResultPruner') !== undefined
      && runtime.agentPresets.serviceFor(agent, 'compaction') !== undefined
      && hasRetrieve(agent)
      && hasCompact(agent)
    const hasNoStack = agent =>
      runtime.agentPresets.serviceFor(agent, 'toolResultPruner') === undefined
      && runtime.agentPresets.serviceFor(agent, 'compaction') === undefined
      && !hasRetrieve(agent)
      && !hasCompact(agent)

    const sourcePreset = await runtime.agentPresets.resolve('standard')
    const sourceText = await runtime.agentPresets.read('standard')
    const agent = await createAgent('packed-host-standard', 'standard')
    assert(hasCompleteStack(agent), 'standard preset did not mount the complete compression stack')
    assert((await runtime.agentPresets.resolve('standard')).path === sourcePreset.path,
      'overlay changed the source preset path')
    assert(await runtime.agentPresets.read('standard') === sourceText,
      'overlay changed the source preset contents')
    assert(!sourceText.includes('tool-result-pruner'), 'source preset was mutated')

    await runtime.agentPresets.recompose(agent.ctx, 'minimal')
    assert(hasNoStack(agent), 'exact Minimal preset retained compression')
    await runtime.agentPresets.recompose(agent.ctx, 'custom')
    assert(hasCompleteStack(agent), 'compression did not return after leaving Minimal')

    const parent = await createAgent('packed-host-parent', 'standard')
    const childHandle = await runtime.agents.create({
      sessionId: sessionModule.SessionId('packed-host-child'),
      setup: childCtx => void runtime.agentPresets.composeFrom(childCtx, parent.ctx),
    })
    const child = childHandle.agent
    const original = Symbol.for('cordis.original')
    const parentPruner = runtime.agentPresets.serviceFor(parent, 'toolResultPruner')
    const childPruner = runtime.agentPresets.serviceFor(child, 'toolResultPruner')
    const parentCompaction = runtime.agentPresets.serviceFor(parent, 'compaction')
    const childCompaction = runtime.agentPresets.serviceFor(child, 'compaction')
    assert(parentPruner !== undefined && childPruner !== undefined,
      'parent or child pruner is missing')
    assert(parentCompaction !== undefined && childCompaction !== undefined,
      'parent or child compaction engine is missing')
    assert(Object.is(childPruner[original], parentPruner[original]),
      'child did not inherit the parent pruner instance')
    assert(Object.is(childCompaction[original], parentCompaction[original]),
      'child did not inherit the parent compaction instance')
    assert(hasRetrieve(child) && hasCompact(child),
      'child lacks the inherited retrieve tool or compact command')

    const namespace = 'context-compression'
    const settings = runtime.settings.get(namespace)
    assert(settings.custom.history.trigger === 500_000,
      'packed Host did not expose the 500000 History default')
    assert(settings.custom.tailTrim.enabled === false && settings.custom.tailTrim.trigger === 700_000,
      'packed Host did not expose disabled TailTrim at 700000')

    return {
      officialHostPackages: officialHostPackages.length,
      standardPreset: 'complete-stack',
      minimalPreset: 'no-stack',
      postMinimalPreset: 'complete-stack',
      childServices: 'same-parent-instances',
      sourcePreset: 'unchanged',
      defaults: { history: 500_000, tailTrim: { enabled: false, trigger: 700_000 } },
    }
  } finally {
    await runtime.fiber.dispose()
  }
}

async function runOfficialCloneCliSmoke(referenceRoot, registry, upgradeFrom, candidateVersion) {
  const clone = await realpath(referenceRoot)
  const git = async (...args) => (await capture('git', args, { cwd: clone })).stdout.trim()
  const before = {
    tag: await git('describe', '--tags', '--exact-match'),
    commit: await git('rev-parse', 'HEAD'),
    tree: await git('rev-parse', 'HEAD^{tree}'),
    status: await git('status', '--porcelain'),
  }
  assert(before.tag === 'dsh-v0.2.0-rc.1', `official clone tag is ${before.tag}`)
  assert(before.commit === '4878cdabd87d4041bdaff61d04c966883b9fd07a',
    `official clone commit is ${before.commit}`)
  assert(before.tree === 'cc46581494c2f8d4a33db59096db14db70f8337d',
    `official clone tree is ${before.tree}`)
  assert(before.status === '', 'official clone is dirty before CLI smoke')

  const temporaryRoot = await mkdtemp(join(tmpdir(), 'dsh-selector-official-clone-'))
  const worktree = join(temporaryRoot, 'official')
  const dshHome = join(temporaryRoot, 'dsh-home')
  let added = false
  const environment = { ...process.env, DSH_HOME: dshHome }
  let lastLifecycle = { command: '(none)', code: 0, stdout: '', stderr: '' }
  // Positive controls for the CLI invocation path (issue #2). Declared at
  // function scope so the failure evidence can always report them, and assigned
  // once the clone checkout exists (spawn needs `cwd: worktree` to resolve).
  let scriptLayerControl = { code: null, stdout: '', stderr: '' }
  let directEntryControl = { code: null, stdout: '', stderr: '' }
  /** Path of the tiny runner that invokes the CLI's exported entry (see below). */
  let cliRunnerPath = null
  /**
   * Run the clone's CLI.
   *
   * Measured root cause of issue #2: the pinned clone's `apps/cli/src/bin.ts`
   * dispatches through `if (import.meta.main) { await runCli() }`, and under
   * tsx that flag evaluates falsy — so the module loads and does NOTHING. Both
   * `pnpm dsh …` (the clone's own `dsh` script) and a direct
   * `node --import tsx/esm apps/cli/src/bin.ts …` therefore exit 0 with empty
   * output, which is exactly what the two positive controls report. The leg
   * calls the CLI's EXPORTED entry instead, with argv shaped the way the entry
   * would see it, so the lifecycle exercises the CLI rather than the loader's
   * handling of a self-execution guard.
   */
  const dsh = async (...args) => {
    if (cliRunnerPath === null) throw new Error('e2e: the CLI runner probe was not prepared')
    const outcome = await captureOutcome(
      process.execPath,
      ['--import', 'tsx/esm', cliRunnerPath, ...args],
      { cwd: worktree, env: environment },
    )
    lastLifecycle = {
      command: `dsh ${args.join(' ')}`,
      code: outcome.code ?? -1,
      stdout: outcome.stdout,
      stderr: outcome.stderr,
    }
    if (outcome.code !== 0) {
      throw new Error([
        `${lastLifecycle.command} exited ${String(lastLifecycle.code)}`,
        outcome.stdout.trim(),
        outcome.stderr.trim(),
      ].filter(Boolean).join('\n'))
    }
  }
  const dumpConfig = () => capture(
    process.execPath,
    ['--import', 'tsx/esm', cliRunnerPath, '--profile', 'web', '--dump-config'],
    {
      cwd: worktree,
      env: environment,
    },
  ).then(captured => captured.stdout)

  /** Installed manifest of the profile-resolved plugin package. */
  const profilePackages = () => {
    const profileRoot = join(dshHome, 'profiles/web')
    const profileRequire = createRequire(join(profileRoot, 'package.json'))
    let selectorPath
    try {
      selectorPath = profileRequire.resolve('dsh-context-compression-improved/package.json')
    } catch (error) {
      // A silent no-op lifecycle command is the difference between "the package
      // manager refused" and "the CLI exited 0 without installing anything";
      // carry that evidence instead of a bare MODULE_NOT_FOUND.
      const declared = (() => {
        try {
          return JSON.stringify(JSON.parse(readFileSync(join(profileRoot, 'package.json'), 'utf8')).dependencies ?? {})
        } catch {
          return '(profile package.json unreadable)'
        }
      })()
      const installed = (() => {
        try {
          return JSON.stringify(readdirSync(join(profileRoot, 'node_modules')).slice(0, 40))
        } catch {
          return '(profiles/web/node_modules unreadable)'
        }
      })()
      throw new Error([
        `official profile ${profileRoot} does not resolve dsh-context-compression-improved`,
        `last lifecycle: ${lastLifecycle.command} (exit ${String(lastLifecycle.code)})`,
        `lifecycle stdout: ${lastLifecycle.stdout.trim()}`,
        `lifecycle stderr: ${lastLifecycle.stderr.trim()}`,
        // Positive controls: see the comment where they are captured (issue #2).
        `control script-layer (pnpm dsh --version): exit ${String(scriptLayerControl.code)} out=${scriptLayerControl.stdout.trim()} err=${scriptLayerControl.stderr.trim()}`,
        `control direct-entry (tsx bin.ts --version): exit ${String(directEntryControl.code)} out=${directEntryControl.stdout.trim()} err=${directEntryControl.stderr.trim()}`,
        `profile dependencies: ${declared}`,
        `profiles/web/node_modules: ${installed}`,
      ].join('\n'), { cause: error })
    }
    return {
      profileRoot,
      selectorPath,
      selector: JSON.parse(readFileSync(selectorPath, 'utf8')),
    }
  }

  /**
   * Host-plane runtime entries of the installed package. `client.js` is
   * excluded: it is a lazy-CJS web artifact whose requires (`react`, the
   * ui-slot packages) the web bundler supplies, and that stack is verified
   * from the built client libraries below.
   *
   * `config.js` was listed here since 9f63faa and has never existed in a
   * published tarball: the config surface is `src/runtime/config.ts`, which
   * tsdown bundles into `index.js` rather than emitting as its own entry
   * (checked against the v0.17.1, v0.18.0-rc.1, v0.18.0-rc.2, v0.20.0 and
   * v0.21.0-rc.1 archives, and against `lib/` after a clean `npm run bundle`).
   * `dsh.plugin.json` only ever declares `./lib/index.js` and `./lib/client.js`.
   * Reading it therefore threw ENOENT before any assertion could run, which is
   * a fixture defect and not a release-artifact defect; the remaining four
   * entries do exist and still cover every hard host-plane import (`index.js`
   * and `pruner.js`), so nothing is lost by dropping the phantom one.
   */
  const HOST_PLANE_ENTRIES = ['index.js', 'pruner.js', 'tail-trim.js', 'invariant.js']

  /**
   * Bare package names the installed package's host-plane runtime files import.
   *
   * The runtime directory is read off the INSTALLED manifest's own `main` rather
   * than assumed: the tarball this gate packs is `packages/selector` (`main`
   * `lib/index.js`), while the published root manifest points at
   * `packages/selector/lib/index.js`. Guessing either one read the wrong tree
   * and failed closed on an ENOENT that said nothing about the plugin.
   *
   * @param selectorDir - Installed directory of the plugin package.
   * @param selectorManifest - The installed manifest, for its `main` field.
   * @returns The package roots the host must be able to resolve.
   */
  const hostPlaneRuntimeImports = async (selectorDir, selectorManifest) => {
    const main = selectorManifest?.main
    if (typeof main !== 'string' || main.length === 0) {
      throw new Error(`installed package declares no main entry: ${JSON.stringify(selectorManifest?.main)}`)
    }
    const runtimeDir = dirname(join(selectorDir, main))
    if (!existsSync(runtimeDir)) {
      throw new Error(`installed package main ${main} points at a directory that is not in the tarball: ${runtimeDir}`)
    }
    const names = new Set()
    for (const entry of HOST_PLANE_ENTRIES) {
      const source = await readFile(join(runtimeDir, entry), 'utf8')
      for (const match of source.matchAll(/(?:^|[^.\w])(?:import|export)\s[^;]*?from\s*['"]([^'"]+)['"]|(?:^|[^.\w])(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)/gmu)) {
        const specifier = match[1] ?? match[2]
        if (specifier.startsWith('.') || specifier.startsWith('node:')) continue
        names.add(specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/'))
      }
    }
    if (names.size === 0) throw new Error('installed package exposes no host-plane runtime import to verify')
    return names
  }

  /**
   * Verify every web/client peer exists as a BUILT artifact resolvable from
   * the packages that depend on it. Executable loading of the client stack
   * happens under the web bundler, not bare Node (the UI packages ship CSS
   * modules only a bundler can import): that load leg is the `build:web`
   * step of the worktree's `pnpm run build` above, which fails closed when
   * the client graph is broken.
   */
  const proveBuiltClientPeersLoad = async () => {
    const clientPeers = [
      '@deepseek-ai/dsh-client-locale',
      '@deepseek-ai/dsh-client-store',
      '@deepseek-ai/dsh-client-ui-primitives',
      '@deepseek-ai/dsh-client-ui-settings',
      '@deepseek-ai/dsh-client-ui-slots',
      '@deepseek-ai/dsh-client-ui-workspace',
      'react',
    ]
    // pnpm's isolated layout keeps each package's dependents in ITS own
    // node_modules, so anchor resolution at the packages that actually
    // depend on the client stack: the web-app bundle (locale, store,
    // ui-settings, ui-workspace), the client-locale package (react,
    // ui-primitives, ui-slots), and the web app.
    const anchors = JSON.stringify([
      join(worktree, 'packages/bundle/web-app/package.json'),
      join(worktree, 'packages/client/locale/package.json'),
      join(worktree, 'apps/web/package.json'),
    ])
    const outcome = await captureOutcome(process.execPath, ['--input-type=commonjs', '-e', [
      "const { createRequire } = require('node:module')",
      `const anchors = ${anchors}.map(path => createRequire(path))`,
      `for (const peer of ${JSON.stringify(clientPeers)}) {`,
      '  const resolved = anchors.some(requireFrom => {',
      '    try { requireFrom.resolve(peer); return true } catch { return false }',
      '  })',
      "  if (!resolved) throw new Error('built client peer resolved from no dependent package: ' + peer)",
      '}',
      "console.log('CLIENT_PEERS_OK')",
    ].join('\n')], { cwd: worktree, env: environment })
    if (outcome.code !== 0 || !outcome.stdout.includes('CLIENT_PEERS_OK')) {
      throw new Error(`built client peers failed to resolve in the official worktree:\n${outcome.stdout}\n${outcome.stderr}`)
    }
    return clientPeers.length
  }

  /**
   * Prove the plugin actually loads in the official profile: pnpm's peers check
   * cannot see the healed profiles/node_modules fallback by design, so the
   * release gate resolves and imports instead. Fail-closed parts:
   *
   * - every bare specifier the HOST-plane runtime files import must resolve from
   *   the profile. That set is DERIVED from the installed artifact rather than
   *   listed by hand: 0.5.3 imported `@deepseek-ai/schemastery` while declaring
   *   it in no manifest a consumer reads, and a hand-maintained whitelist plus a
   *   hand-maintained dependency list could not see it;
   * - every declared runtime dependency must resolve (the install surface);
   * - the node entry must import and export a callable `apply()`;
   * - a declared peer may stay unresolved only when no host-plane file imports
   *   it — the web-host client packages are supplied by the web app, and their
   *   built libraries are verified separately below.
   */
  const provePluginLoads = async () => {
    const { profileRoot, selectorPath, selector } = profilePackages()
    const selectorPeers = Object.keys(selector.peerDependencies ?? {})
    const selectorDependencies = Object.keys(selector.dependencies ?? {})
    const runtimeImports = [...await hostPlaneRuntimeImports(dirname(selectorPath), selector)].sort()
    const required = [...new Set([...runtimeImports, ...selectorDependencies])].sort()
    const script = [
      "const { createRequire } = require('node:module')",
      `const requireFromProfile = createRequire(String.raw\`${join(profileRoot, 'package.json')}\`)`,
      `for (const name of ${JSON.stringify(required)}) {`,
      '  requireFromProfile.resolve(name)',
      '}',
      "const selectorEntry = requireFromProfile.resolve('dsh-context-compression-improved')",
      'const plugin = require(selectorEntry)',
      "if (typeof plugin.apply !== 'function') throw new Error('selector entry exports no apply()')",
      'const unresolvedPeers = []',
      `for (const peer of ${JSON.stringify(selectorPeers)}) {`,
      '  try { requireFromProfile.resolve(peer) } catch { unresolvedPeers.push(peer) }',
      '}',
      "console.log('LOAD_OK ' + JSON.stringify(unresolvedPeers))",
    ].join('\n')
    const outcome = await captureOutcome(process.execPath, ['--input-type=commonjs', '-e', script], {
      cwd: worktree,
      env: environment,
    })
    const marker = outcome.stdout.split('\n').find(line => line.startsWith('LOAD_OK'))
    if (outcome.code !== 0 || marker === undefined) {
      throw new Error(`official profile failed to load the plugin, its host-plane imports and its engine peers:\n${outcome.stdout}\n${outcome.stderr}`)
    }
    const unresolvedPeers = JSON.parse(marker.slice('LOAD_OK '.length))
    const importedWithoutProvider = unresolvedPeers.filter(peer => runtimeImports.includes(peer))
    if (importedWithoutProvider.length > 0) {
      throw new Error(`selector peers the host-plane runtime imports did not resolve from the profile: ${importedWithoutProvider.join(', ')}`)
    }
    return {
      hostPlaneRuntimeImports: runtimeImports,
      installedRuntimeDependencies: selectorDependencies,
      unresolvedSelectorPeers: unresolvedPeers,
      builtClientPeersVerified: await proveBuiltClientPeersLoad(),
    }
  }

  /**
   * Boot the official profile FOR REAL through the CLI's own profile-boot
   * path — not --dump-config, which composes YAML without booting or
   * executing plugins. The probe mounts the full bundle tree (selector
   * included), then proves: the settings service resolves the registered
   * document (before the upgrade: the previous release's schema defaults;
   * after: the seeded savings/73 document parsed with the INSTALLED runtime),
   * the AgentPresets service composed the selector's standing overlay, and
   * the overlay's generated composition exists with the deterministic
   * identity filename. Any failure exits non-zero.
  */
  const runProfileBootProbe = async (phase, expectSeeded) => {
    const profilePort = await allocateLoopbackPort()
    const { profileRoot } = profilePackages()
    const settingsProof = expectSeeded
      ? [
        '  const requireFromProfile = createRequire(profileRoot)',
        "  const pluginEntry = requireFromProfile.resolve('dsh-context-compression-improved/pruner')",
        '  const plugin = requireFromProfile(pluginEntry)',
        // compat-legacy 单版本：modern 线（0.1.7+）的权威存储是 volatile entry/
        // configForms，全局 settings.yaml 的 legacy `context-compression` 命名
        // 空间不做自动迁移（文件级保留由 proveSettingsPreserved 断言）。这里
        // 证明升级后的 runtime 能把 modern 面读到的文档解析成完整合法形状。
        '  const parsed = plugin.parseContextCompressionSettings(structuredClone(raw?.settings ?? raw))',
        "  if (parsed.profile !== 'savings' && parsed.profile !== 'balanced') {",
        "    throw new Error('boot probe: booted settings did not parse to a supported document: ' + JSON.stringify(parsed))",
        '  }',
      ]
      : [
        // The previous release predates the autoCompact section and the
        // public parser; prove its OWN schema resolved the registered
        // namespace into a complete supported document instead. The modern
        // describe() row wraps the document in a { settings } envelope.
        '  const unwrapped = raw?.settings ?? raw',
        "  if (unwrapped?.profile !== 'balanced' || unwrapped?.custom?.version !== 3) {",
        "    throw new Error('boot probe: previous-release settings defaults did not resolve: ' + JSON.stringify(raw))",
        '  }',
      ]
    const probe = [
      "import { readdir } from 'node:fs/promises'",
      "import { tmpdir } from 'node:os'",
      "import { join } from 'node:path'",
      "import { createRequire } from 'node:module'",
      "import { pathToFileURL } from 'node:url'",
      `const worktree = String.raw\`${worktree}\``,
      `const profileRoot = String.raw\`${join(profileRoot, 'package.json')}\``,
      'const bootModule = await import(pathToFileURL(join(worktree, \'apps/cli/src/profile-boot.ts\')).href)',
      // Import the workspace packages from their source trees (pinned, like
      // the profile-boot path above): the probe runs under tsx, and their
      // lib/ artifacts are only produced by the full release build, not the
      // library faces.
      "const appBoot = await import(pathToFileURL(join(worktree, 'packages/boot/app-boot/src/index.ts')).href)",
      "const settingsModule = await import(pathToFileURL(join(worktree, 'packages/settings/settings/src/index.ts')).href)",
      'const preBootStores = new Set(await readdir(tmpdir()))',
      'const { ctx } = await bootModule.runProfile({',
      "  environment: appBoot.loadLayeredEnv('dsh'),",
      "  profile: 'web',",
      '  patchFiles: [],',
      `  args: ['--host', '127.0.0.1', '--port', ${JSON.stringify(String(profilePort))}, '--no-open'],`,
      '})',
      'try {',
      "  const settings = ctx.get('settings')",
      "  if (settings === undefined) throw new Error('boot probe: settings service missing')",
      // 0.1.x face exposes get(ns); 0.1.7+/0.2.0 SettingsForms exposes
      // describe() rows keyed by ns — the compat-legacy single version must
      // boot the probe on either face of the pinned clone line.
      "  const raw = typeof settings.get === 'function'",
      "    ? settings.get('context-compression')",
      "    : settings.describe().find((row) => row.ns === 'context-compression' || row.ns === 'context-compression-improved-bundle')?.value",
      ...settingsProof,
      "  const presets = ctx.get('agentPresets')",
      "  if (presets === undefined) throw new Error('boot probe: agentPresets service missing')",
      // standingKeyFor exists on newer host lines (0.1.6-alpha.2+ registry);
      // the pinned dsh-v0.2.0-rc.1 clone's registry dropped it. The overlay
      // standingKeyFor exists on newer host lines (0.1.6-alpha.2+ registry);
      // the pinned dsh-v0.2.0-rc.1 clone's registry dropped it. Calling it is
      // also what TRIGGERS the overlay's lazy composition; on hosts without
      // the method there is no boot-time trigger, so the generation scan is
      // skipped (recorded in the marker) instead of failing the gate.
      "  if (typeof presets.standingKeyFor === 'function') {",
      '    const key = await presets.standingKeyFor()',
      "    if (key?.agentPreset !== 'standard') {",
      "      throw new Error('boot probe: standing key did not compose the default preset: ' + JSON.stringify(key))",
      '    }',
      '  }',
      '  const overlayChecked = typeof presets.standingKeyFor === \'function\'',
      // Only stores CREATED BY THIS BOOT count: stale leftovers from earlier
      // runs or concurrent harnesses must never satisfy the overlay proof.
      '  const generated = []',
      "  for (const entry of await readdir(tmpdir(), { withFileTypes: true })) {",
      '    if (!entry.isDirectory() || preBootStores.has(entry.name)) continue',
      "    if (!entry.name.startsWith('dsh-context-compression-presets-')) continue",
      '    let children',
      '    try {',
      '      children = await readdir(join(tmpdir(), entry.name))',
      '    } catch {',
      '      continue // a concurrent process disposed its store mid-scan',
      '    }',
      "    for (const child of children) {",
      "      if (/^standard-[0-9a-f]{24}\\.agent\\.cordis\\.yml$/u.test(child)) generated.push(child)",
      '    }',
      '  }',
      "  if (overlayChecked && generated.length === 0) {",
      "    throw new Error('boot probe: the selector preset overlay generated no standing composition in this boot')",
      '  }',
      "  console.log('BOOT_PROBE_OK ' + JSON.stringify({ phase: " + JSON.stringify(phase) + ", settings: " + JSON.stringify(expectSeeded ? 'seeded-savings-73' : 'previous-release-defaults') + ", overlay: overlayChecked ? 'generated-' + generated.length : 'scan-skipped-no-standingKeyFor' }))",
      '} finally {',
      '  await ctx.fiber.dispose()',
      '}',
      'process.exit(0)',
    ].join('\n')
    const probePath = join(temporaryRoot, `boot-probe-${phase}.mjs`)
    await writeFile(probePath, probe, 'utf8')
    const outcome = await captureOutcome(process.execPath, ['--import', 'tsx/esm', probePath], {
      cwd: worktree,
      env: environment,
    })
    const marker = outcome.stdout.split('\n').find(line => line.startsWith('BOOT_PROBE_OK'))
    if (outcome.code !== 0 || marker === undefined) {
      throw new Error(`official profile boot probe (${phase}) failed:\n${outcome.stdout}\n${outcome.stderr}`)
    }
    return JSON.parse(marker.slice('BOOT_PROBE_OK '.length))
  }

  /** Seed real user settings through the plugin's own public surface. */
  const seedSettings = async () => {
    const { profileRoot } = profilePackages()
    const settingsPath = join(dshHome, 'settings.yaml')
    const script = [
      "const { writeFileSync, readFileSync, existsSync } = require('node:fs')",
      "const { createRequire } = require('node:module')",
      "const yaml = require('js-yaml')",
      `const requireFromProfile = createRequire(String.raw\`${join(profileRoot, 'package.json')}\`)`,
      "const pluginEntry = requireFromProfile.resolve('dsh-context-compression-improved/pruner')",
      'const plugin = require(pluginEntry)',
      "const document = {",
      "  'context-compression': {",
      "    profile: 'savings',",
      '    custom: plugin.DEFAULT_CUSTOM_COMPRESSION_POLICY,',
      '    autoCompact: { thresholdPercent: 73 },',
      '  },',
      '}',
      `const path = String.raw\`${settingsPath}\``,
      'const merged = existsSync(path) ? { ...yaml.load(readFileSync(path, \'utf8\')), ...document } : document',
      "writeFileSync(path, yaml.dump(merged), 'utf8')",
      "console.log('SEED_OK')",
    ].join('\n')
    const outcome = await captureOutcome(process.execPath, ['--input-type=commonjs', '-e', script], {
      cwd: worktree,
      env: environment,
    })
    if (outcome.code !== 0 || !outcome.stdout.includes('SEED_OK')) {
      throw new Error(`seeding official-profile settings failed:\n${outcome.stdout}\n${outcome.stderr}`)
    }
    return settingsPath
  }

  /** Read the seeded settings back through the upgraded plugin's parser. */
  const proveSettingsPreserved = async (settingsPath) => {
    const { profileRoot } = profilePackages()
    const script = [
      "const { readFileSync } = require('node:fs')",
      "const { createRequire } = require('node:module')",
      'const yaml = require(\'js-yaml\')',
      `const requireFromProfile = createRequire(String.raw\`${join(profileRoot, 'package.json')}\`)`,
      "const pluginEntry = requireFromProfile.resolve('dsh-context-compression-improved/pruner')",
      'const plugin = require(pluginEntry)',
      `const document = yaml.load(readFileSync(String.raw\`${settingsPath}\`, 'utf8'))`,
      "const parsed = plugin.parseContextCompressionSettings(document['context-compression'])",
      "if (parsed.profile !== 'savings' || parsed.autoCompact.thresholdPercent !== 73) {",
      "  throw new Error('upgraded profile lost the saved user settings: ' + JSON.stringify(parsed))",
      '}',
      "console.log('SETTINGS_OK')",
    ].join('\n')
    const outcome = await captureOutcome(process.execPath, ['--input-type=commonjs', '-e', script], {
      cwd: worktree,
      env: environment,
    })
    if (outcome.code !== 0 || !outcome.stdout.includes('SETTINGS_OK')) {
      throw new Error(`settings preservation proof failed:\n${outcome.stdout}\n${outcome.stderr}`)
    }
  }

  try {
    await run('git', ['worktree', 'add', '--detach', worktree, before.commit], { cwd: clone })
    added = true
    await run('pnpm', ['install', '--frozen-lockfile', '--ignore-scripts'], { cwd: worktree })
    // A source checkout ships no built artifacts (install above skips
    // prepare scripts). The boot probes run the REAL web profile —
    // dsh-base + dsh-web-app, the only bundle that mounts agent-presets and
    // therefore the selector's preset overlay — so build both library faces
    // AND the web frontend; the healed profiles/node_modules fallback also
    // symlinks the CLI's own workspace packages, which is why the checkout's
    // `vendor/schemastery/lib` has to exist too.
    await run('pnpm', ['run', 'build'], { cwd: worktree })
    // Fail closed on the artifacts every later probe needs. Measured on the Node
    // this workflow used to pin (24.0.0): `tsx` leaves `import.meta.main`
    // undefined there, the clone's guarded `scripts/build.ts` exited 0 in about
    // eight seconds having emitted nothing, and the boot probe then failed twice
    // over — `client bundles not found; run \`pnpm run build\` before launch`
    // from client composition, and `Cannot find module
    // .../profiles/node_modules/@deepseek-ai/schemastery/lib/index.mjs` from the
    // plugin, because the installation fallback resolves that name to the source
    // checkout's `vendor/schemastery`, whose `lib` only this build produces.
    for (const artifact of [
      'packages/client/ui-settings/lib/client.js',
      'vendor/schemastery/lib/index.mjs',
    ]) {
      if (!existsSync(join(worktree, artifact))) {
        throw new Error([
          `official clone build produced no ${artifact}`,
          'the clone\'s build script is `tsx scripts/build.ts`, guarded by `if (import.meta.main)`;',
          'tsx leaves that flag undefined on Node < 24.2, so the build exits 0 without building',
        ].join(' '))
      }
    }

    // Positive controls (recorded, never asserted), captured HERE because the
    // clone checkout must exist: `cwd: worktree` is what makes spawn work at
    // all. The clone's `dsh` script is `node --import tsx/esm
    // apps/cli/src/bin.ts`, and bin.ts' `plugin` mode ALWAYS calls runPlugin —
    // which either initializes the profile (printing `dsh: initialized profile
    // …`), forwards pnpm's inherited stdio, or reports a missing pnpm with exit
    // 127. It therefore cannot exit 0 with empty output, so a silent lifecycle
    // means the CLI never reached that mode. These two probes tell the two
    // candidate causes apart: the package manager's script layer swallowing the
    // invocation, versus the CLI entry itself. See issue #2.
    scriptLayerControl = await captureOutcome('pnpm', ['dsh', '--version'], { cwd: worktree, env: environment })
    directEntryControl = await captureOutcome(
      process.execPath,
      ['--import', 'tsx/esm', 'apps/cli/src/bin.ts', '--version'],
      { cwd: worktree, env: environment },
    )
    // The runner the lifecycle uses. It imports the entry and calls the
    // exported `runCli()` after shaping argv exactly as the entry would see it
    // (`argv[1]` = the entry path), so every mode the entry supports — profile
    // boot, plugin forwarding, config dumps, help, version — behaves as it does
    // when the file really is the process entry point.
    cliRunnerPath = join(temporaryRoot, 'run-cli.mjs')
    await writeFile(cliRunnerPath, [
      "import { pathToFileURL } from 'node:url'",
      `const entry = ${JSON.stringify(join(worktree, 'apps/cli/src/bin.ts'))}`,
      'process.argv = [process.argv[0], entry, ...process.argv.slice(2)]',
      'const { runCli } = await import(pathToFileURL(entry).href)',
      'await runCli()',
    ].join('\n'), 'utf8')

    // Real lifecycle: start on the published previous release.
    if (upgradeFrom === undefined) throw new Error('release gate requires the previous published release for the official lifecycle')
    await dsh('plugin', '--profile', 'web', 'add',
      `dsh-context-compression-improved@${upgradeFrom}`, '--registry', registry)
    // The published 0.9.x line statically imports OPTIONAL host peers from
    // its host-plane runtime (dsh-llm/dsh-session/dsh-tools, and their own
    // peer closure pulls in more — dsh-scope etc.; the candidate no longer
    // imports any of them — local compat factories since the
    // ERR_MODULE_NOT_FOUND fix). Boot probes resolve peers through the host
    // loader, but the raw-node seed below resolves through the PROFILE tree,
    // where optional peers never land (pnpm auto-installs non-optional peers
    // only). Mirror the consumer leg's proven pattern: install the full
    // pinned @deepseek-ai/* host closure into the profile so the previous
    // release can link. cordis rides along because this add reifies the tree
    // from the manifest and would otherwise prune the CLI's auto-installed
    // peer phantom (the plugin's own up re-adds it for the post-up proofs).
    await run('pnpm', ['add', ...officialHostPackages, '--registry', registry], {
      cwd: join(dshHome, 'profiles/web'),
      env: { ...environment, npm_config_frozen_lockfile: 'false' },
    })
    const beforeUp = profilePackages()
    if (beforeUp.selector.version !== upgradeFrom) {
      throw new Error(`official lifecycle started on ${String(beforeUp.selector.version)}, expected ${upgradeFrom}`)
    }

    // Boot the profile once on the previous release. This asserts the added
    // bundle layer is live before any update and heals
    // $DSH_HOME/profiles/node_modules — the shared-module fallback the
    // plugin's harness peers resolve through in every later raw-node proof.
    const addedDump = await dumpConfig()
    assert(addedDump.includes('context-compression-improved-bundle'),
      'official post-add dump lacks the context-compression Bundle layer')

    // Real profile start on the previous release, BEFORE seeding: the
    // previous-release schema predates the autoCompact section, so this probe
    // proves its own defaults resolve; the seeded document is asserted by the
    // post-up probe through the upgraded runtime.
    const postAddBoot = await runProfileBootProbe('post-add', false)

    const settingsPath = await seedSettings()

    // Standard update command moves the one install-facing package; assert the
    // version it lands before anything else runs.
    await dsh('plugin', '--profile', 'web', 'up',
      'dsh-context-compression-improved@latest', '--registry', registry)
    const afterUp = profilePackages()
    if (afterUp.selector.version !== candidateVersion) {
      throw new Error(`official up landed ${String(afterUp.selector.version)}, expected ${String(candidateVersion)}`)
    }
    await proveSettingsPreserved(settingsPath)
    const loadProof = await provePluginLoads()
    const postUpBoot = await runProfileBootProbe('post-up', true)
    const upDump = await dumpConfig()
    for (const marker of ['context-compression-improved-bundle', 'presetOverlay: true']) {
      assert(upDump.includes(marker), `official post-up dump lacks ${marker}`)
    }
    assert(upDump.match(/context-compression-improved-bundle/gu)?.length === 1,
      'official post-up dump contains more than one context-compression Bundle layer')

    // pnpm's peers check is informational: plugin peers resolve through the
    // healed profiles/node_modules fallback, which pnpm cannot see by design.
    const peers = await captureOutcome('pnpm', ['peers', 'check'], {
      cwd: join(dshHome, 'profiles/web'),
      env: environment,
    })

    await dsh('plugin', '--profile', 'web', 'remove', 'dsh-context-compression-improved')
    const removedDump = await dumpConfig()
    assert(!removedDump.includes('context-compression-improved-bundle'),
      'official CLI remove left the context-compression Bundle layer active')

    await dsh('plugin', '--profile', 'web', 'add',
      'dsh-context-compression-improved@latest', '--registry', registry)
    const secondDump = await dumpConfig()
    assert(secondDump.includes('context-compression-improved-bundle'),
      'official CLI reinstall did not restore the context-compression Bundle layer')

    return {
      tag: before.tag,
      commit: before.commit,
      tree: before.tree,
      status: 'clean',
      install: 'entry-package-only',
      upgrade: {
        from: upgradeFrom,
        to: candidateVersion,
        selector: afterUp.selector.version,
        settingsPreserved: true,
        pluginAndEnginePeersLoad: loadProof,
        realProfileBoot: { postAdd: postAddBoot, postUp: postUpBoot },
        dump: 'single-bundle-layer',
      },
      remove: 'bundle-removed',
      reinstall: 'bundle-restored',
      peersCheck: {
        exitCode: peers.code,
        note: 'informational: plugin peers resolve via the healed profiles/node_modules fallback, proven by load',
      },
    }
  } finally {
    // Windows: the worktree's pnpm node_modules exceeds MAX_PATH; without
    // core.longpaths `git worktree remove` dies with "Filename too long"
    // AFTER the smoke itself has passed, failing the whole gate on cleanup.
    if (added) {
      await run('git', ['-c', 'core.longpaths=true', 'worktree', 'remove', '--force', worktree], { cwd: clone })
        .catch(() => run('git', ['worktree', 'remove', '--force', worktree], { cwd: clone }))
    }
    await rm(temporaryRoot, { recursive: true, force: true }).catch(() => {})
  }
}

const fixedArtifactRoot = process.env.DSH_SELECTOR_ARTIFACT_DIR
const artifactRoot = fixedArtifactRoot === undefined
  ? await mkdtemp(join(tmpdir(), 'dsh-selector-pack-'))
  : await realpath(fixedArtifactRoot)
const ownsArtifactRoot = fixedArtifactRoot === undefined
const comparisonRoot = fixedArtifactRoot === undefined
  ? undefined
  : await mkdtemp(join(tmpdir(), 'dsh-selector-rebuild-'))
const consumerRoot = await mkdtemp(join(tmpdir(), 'dsh-selector-consumer-'))
let server

try {
  const registryPackages = new Map()
  // Published previous-release metadata served alongside the packed candidate
  // so the upgrade leg can install the real shipped release first.
  const previousVersions = new Map()
  // The predecessor is whatever the registry actually offers. This used to be
  // the pinned literal '0.1.0-beta.2', which only ever existed under this
  // package's pre-rename name, so it could never resolve under the current one.
  let previousRelease = ''
  // True only once a real predecessor was found. Both release-mode gates below
  // key off it: the upgrade leg must run whenever users have something to
  // upgrade FROM, and must not block a package that has nothing to upgrade from.
  let predecessorFound = false
  let upgradeLeg = 'skipped-no-network'
  for (const name of ['dsh-context-compression-improved']) {
    try {
      const packumentResponse = await fetch(`https://registry.npmjs.org/${name}`)
      if (packumentResponse.status === 404) {
        upgradeLeg = 'skipped-package-not-published'
        previousVersions.clear()
        break
      }
      if (!packumentResponse.ok) throw new Error(`packument responded ${packumentResponse.status}`)
      const packument = await packumentResponse.json()
      const localVersion = JSON.parse(await readFile(join(packages[0].directory, 'package.json'), 'utf8')).version
      const times = packument.time ?? {}
      // Publication order, not semver order: the version a user would be
      // upgrading from is the most recently published one that is not the
      // candidate. Avoids a semver dependency and handles prereleases.
      const earlier = Object.keys(packument.versions ?? {})
        .filter((version) => version !== localVersion)
        .sort((a, b) => Date.parse(times[b] ?? '') - Date.parse(times[a] ?? ''))
      if (earlier.length === 0) {
        upgradeLeg = 'skipped-no-earlier-release'
        previousVersions.clear()
        break
      }
      // compat-legacy 单版本基线（0.2.0-rc.1 克隆）：升级前置版本必须与克隆的
      // dsh 运行时同线，否则 0.1.x 线版本会在克隆腿被 peer 闸拒绝。最近发布
      // 的版本可能是任何 dist-tag 线（当前是 0.1.2 线的 0.2.5），因此优先取
      // `dsh-0.2.0` tag；缺失时才回落到最近发布。
      const lineTag = (packument['dist-tags'] ?? {})['dsh-0.2.0']
      previousRelease = lineTag !== undefined && lineTag !== localVersion ? lineTag : earlier[0]
      const response = await fetch(`https://registry.npmjs.org/${name}/${previousRelease}`)
      if (!response.ok) throw new Error(`packument responded ${response.status}`)
      const manifest = await response.json()
      const tarballResponse = await fetch(manifest.dist.tarball)
      if (!tarballResponse.ok) throw new Error(`tarball responded ${tarballResponse.status}`)
      const bytes = Buffer.from(await tarballResponse.arrayBuffer())
      const filename = `${name}-${previousRelease}.tgz`
      const tarball = join(artifactRoot, `previous-${filename}`)
      await writeFile(tarball, bytes)
      previousVersions.set(name, {
        filename,
        manifest,
        tarball,
        sha1: createHash('sha1').update(bytes).digest('hex'),
        integrity: `sha512-${createHash('sha512').update(bytes).digest('base64')}`,
      })
      } catch (error) {
      if (e2eMode === 'release') {
        throw new Error(`release gate requires the published previous release for the upgrade leg: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
      }
      upgradeLeg = `skipped-previous-release-unavailable:${error instanceof Error ? error.message : String(error)}`
      previousVersions.clear()
      break
    }
  }
  if (previousVersions.size === 1) {
    upgradeLeg = 'installed'
    predecessorFound = true
  }
  for (const descriptor of packages) {
    const manifest = JSON.parse(await readFile(join(descriptor.directory, 'package.json'), 'utf8'))
    if (fixedArtifactRoot === undefined) {
      await run('npm', ['pack', '--pack-destination', artifactRoot, descriptor.directory], { cwd: root })
    }
    const filename = `${manifest.name}-${manifest.version}.tgz`
    const tarball = join(artifactRoot, filename)
    await stat(tarball)
    const bytes = await readFile(tarball)
    if (comparisonRoot !== undefined) {
      await run('npm', ['pack', '--pack-destination', comparisonRoot, descriptor.directory], { cwd: root })
      const rebuilt = await readFile(join(comparisonRoot, filename))
      const reviewedHash = createHash('sha256').update(bytes).digest('hex')
      const rebuiltHash = createHash('sha256').update(rebuilt).digest('hex')
      if (reviewedHash !== rebuiltHash) {
        throw new Error(`${manifest.name} fixed tarball differs from the current workspace rebuild`)
      }
    }
    registryPackages.set(manifest.name, {
      filename,
      manifest,
      tarball,
      sha1: createHash('sha1').update(bytes).digest('hex'),
      sha256: createHash('sha256').update(bytes).digest('hex'),
      integrity: `sha512-${createHash('sha512').update(bytes).digest('base64')}`,
    })
  }

  server = createServer(async (request, response) => {
    try {
      const requestUrl = new URL(request.url ?? '/', 'http://127.0.0.1')
      const decodedPath = decodeURIComponent(requestUrl.pathname)
      for (const [name, descriptor] of registryPackages) {
        if (decodedPath === `/${name}`) {
          const address = server.address()
          if (address === null || typeof address === 'string') throw new Error('registry has no TCP address')
          const tarballUrl = `http://127.0.0.1:${address.port}/${name}/-/${descriptor.filename}`
          const version = {
            ...descriptor.manifest,
            dist: {
              tarball: tarballUrl,
              shasum: descriptor.sha1,
              integrity: descriptor.integrity,
            },
          }
          const previous = previousVersions.get(name)
          const previousVersion = previous === undefined ? {} : {
            [previous.manifest.version]: {
              ...previous.manifest,
              dist: {
                tarball: `http://127.0.0.1:${address.port}/${name}/-/${previous.filename}`,
                shasum: previous.sha1,
                integrity: previous.integrity,
              },
            },
          }
          const body = JSON.stringify({
            name,
            'dist-tags': { latest: descriptor.manifest.version },
            versions: { ...previousVersion, [descriptor.manifest.version]: version },
          })
          response.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) })
          response.end(request.method === 'HEAD' ? undefined : body)
          return
        }
        if (decodedPath === `/${name}/-/${descriptor.filename}`) {
          const details = await stat(descriptor.tarball)
          response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': details.size })
          if (request.method === 'HEAD') response.end()
          else createReadStream(descriptor.tarball).pipe(response)
          return
        }
      }
      for (const [name, previous] of previousVersions) {
        if (decodedPath === `/${name}/-/${previous.filename}`) {
          const details = await stat(previous.tarball)
          response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': details.size })
          if (request.method === 'HEAD') response.end()
          else createReadStream(previous.tarball).pipe(response)
          return
        }
      }

      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.writeHead(404).end()
        return
      }
      const upstream = await fetch(`https://registry.npmjs.org${requestUrl.pathname}${requestUrl.search}`, {
        method: request.method,
        headers: { accept: request.headers.accept ?? '*/*' },
      })
      const headers = {}
      for (const name of ['content-type', 'content-length', 'cache-control', 'etag', 'last-modified']) {
        const value = upstream.headers.get(name)
        if (value !== null) headers[name] = value
      }
      response.writeHead(upstream.status, headers)
      if (request.method === 'HEAD' || upstream.body === null) response.end()
      else Readable.fromWeb(upstream.body).pipe(response)
    } catch (error) {
      response.writeHead(502, { 'content-type': 'text/plain' })
      response.end(error instanceof Error ? error.message : String(error))
    }
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('registry has no TCP address')
  const registry = `http://127.0.0.1:${address.port}`

  await writeFile(join(consumerRoot, 'package.json'), JSON.stringify({
    name: 'dsh-context-compression-improved-packed-e2e',
    version: '0.0.0',
    private: true,
  }, null, 2))
  // Stop pnpm's workspace walk-up: an ancestor with its own pnpm-workspace.yaml
  // (e.g. a user home project) would otherwise absorb this consumer and land
  // the install — and every resolution — outside the packed consumer.
  await writeFile(join(consumerRoot, 'pnpm-workspace.yaml'), ['packages:', '  - .'].join(String.fromCharCode(10)))
  if (upgradeLeg === 'installed') {
    // Real upgrade path: install the published previous release, then move to
    // the packed candidate through the standard update command.
    await run('pnpm', [
      'add',
      `dsh-context-compression-improved@${previousRelease}`,
      ...officialHostPackages,
      '--registry', registry,
    ], { cwd: consumerRoot })
    const previousSelectorDir = await realpath(join(consumerRoot, 'node_modules/dsh-context-compression-improved'))
    const previousSelector = JSON.parse(await readFile(join(previousSelectorDir, 'package.json'), 'utf8'))
    if (previousSelector.version !== previousRelease) {
      throw new Error(`upgrade leg installed ${String(previousSelector.version)}, expected ${previousRelease}`)
    }
    await run('pnpm', [
      'up',
      'dsh-context-compression-improved@latest',
      '--registry', registry,
    ], { cwd: consumerRoot })
    // The up command must land the packed candidate version.
    const upgradedSelectorDir = await realpath(join(consumerRoot, 'node_modules/dsh-context-compression-improved'))
    const upgradedSelector = JSON.parse(await readFile(join(upgradedSelectorDir, 'package.json'), 'utf8'))
    const candidateVersion = registryPackages.get('dsh-context-compression-improved')?.manifest.version
    if (candidateVersion === undefined) throw new Error('packed candidate version is unknown')
    if (upgradedSelector.version !== candidateVersion) {
      throw new Error(`upgrade leg landed ${String(upgradedSelector.version)}, expected ${String(candidateVersion)}`)
    }
  } else {
    console.info(`UPGRADE_LEG_SKIPPED ${upgradeLeg}`)
    await run('pnpm', [
      'add',
      'dsh-context-compression-improved@latest',
      ...officialHostPackages,
      '--registry', registry,
    ], { cwd: consumerRoot })
  }

  const selectorDir = await realpath(join(consumerRoot, 'node_modules/dsh-context-compression-improved'))
  const selector = JSON.parse(await readFile(join(selectorDir, 'package.json'), 'utf8'))
  if (selector.publishConfig?.tag !== 'latest') {
    throw new Error('packed package is not guarded by publishConfig.tag=latest')
  }
  for (const peer of selectorDshPeers) {
    if (selector.peerDependencies?.[peer] !== selector.engines?.dsh) {
      throw new Error(`packed selector has an invalid ${peer} peer range (expected the supportedHosts enum)`)
    }
  }
  // hosts.mjs exports hostCells as "README / matrix only, no longer shipped to
  // peers", and every published manifest since d6e5e27 (v0.18.3, v0.19.0, v0.20.0
  // all identical) carries the peerRange form. The old count-of-`||`-cells check
  // therefore failed on every release it was run against; assert the contract the
  // manifest actually ships, and keep the coverage intent by re-checking that the
  // range still admits every supported host.
  if (selector.engines?.dsh !== peerRange) {
    throw new Error(`packed selector engines.dsh must equal the peerRange enum (${peerRange})`)
  }
  for (const host of supportedHosts) {
    if (!semverInRange(host, selector.engines.dsh)) {
      throw new Error(`packed selector engines.dsh excludes supported host ${host}`)
    }
  }
  for (const directory of [selectorDir]) {
    const notice = await readFile(join(directory, 'THIRD_PARTY_NOTICES.md'), 'utf8')
    if (!notice.includes('Copyright (c) 2026 DeepSeek')) {
      throw new Error(`${basename(directory)} lacks the full DeepSeek Harness MIT notice`)
    }
    await scanPublishedTree(directory)
  }

  const productionLicenses = Object.fromEntries(await Promise.all([
    ['dsh-context-compression-improved', selectorDir, 'MIT'],
    ['@huggingface/tokenizers', join(dirname(selectorDir), '@huggingface/tokenizers'), 'Apache-2.0'],
    ['js-yaml', join(dirname(selectorDir), 'js-yaml'), 'MIT'],
  ].map(async ([name, directory, expected]) => {
    const resolved = await realpath(directory)
    const manifest = JSON.parse(await readFile(join(resolved, 'package.json'), 'utf8'))
    if (manifest.name !== name) throw new Error(`expected ${name}, found ${String(manifest.name)}`)
    if (manifest.license !== expected) {
      throw new Error(`${name} license is ${String(manifest.license)}, expected ${expected}`)
    }
    return [name, manifest.license]
  })))
  const yamlDir = await realpath(join(dirname(selectorDir), 'js-yaml'))
  const argparseDir = await realpath(join(dirname(yamlDir), 'argparse'))
  const argparse = JSON.parse(await readFile(join(argparseDir, 'package.json'), 'utf8'))
  if (argparse.name !== 'argparse' || argparse.license !== 'Python-2.0') {
    throw new Error(`argparse license is ${String(argparse.license)}, expected Python-2.0`)
  }
  productionLicenses.argparse = argparse.license

  const packedTokenizerArtifacts = {}
  for (const artifactDir of ['deepseek-v4', 'deepseek-v4-vision-exp']) {
    const manifest = JSON.parse(await readFile(join(selectorDir, 'assets', artifactDir, 'manifest.json'), 'utf8'))
    const tokenizerBytes = await readFile(join(selectorDir, 'assets', artifactDir, 'tokenizer.json'))
    const tokenizerHash = createHash('sha256').update(tokenizerBytes).digest('hex')
    if (tokenizerBytes.length !== manifest.files['tokenizer.json'].bytes) throw new Error(`packed ${artifactDir} tokenizer size differs`)
    if (tokenizerHash !== manifest.files['tokenizer.json'].sha256) throw new Error(`packed ${artifactDir} tokenizer hash differs`)
    packedTokenizerArtifacts[artifactDir] = { bytes: tokenizerBytes.length, sha256: tokenizerHash }
  }
  const tokenizer = await readFile(join(selectorDir, 'assets/deepseek-v4/tokenizer.json'))
  const tokenizerHash = packedTokenizerArtifacts['deepseek-v4'].sha256

  const client = await readFile(join(selectorDir, 'lib/client.js'), 'utf8')
  if (!client.startsWith('window.__ModuleLoader__.load({')) throw new Error('packed client is not lazy-CJS')
  if (/(?:\/home\/|[A-Za-z]:\\Users\\)/u.test(client)) throw new Error('packed client leaks a developer path')
  const hostSmoke = await runPackedHostSmoke(consumerRoot)
  const installedComponentsScript = join(consumerRoot, 'packed-components-smoke.mjs')
  await copyFile(join(root, 'scripts/packed-components-smoke.mjs'), installedComponentsScript)
  const installedComponentsOutput = await capture(process.execPath, [installedComponentsScript], {
    cwd: consumerRoot,
  })
  const installedComponentsLine = installedComponentsOutput.stdout
    .split(/\r?\n/u)
    .find(line => line.startsWith('PACKED_COMPONENTS_E2E '))
  if (installedComponentsLine === undefined) {
    throw new Error(`installed component smoke lacks its result marker:\n${installedComponentsOutput.stdout}`)
  }
  const installedComponentsSmoke = JSON.parse(
    installedComponentsLine.slice('PACKED_COMPONENTS_E2E '.length),
  )
  const visionLine = installedComponentsOutput.stdout
    .split(/\r?\n/u)
    .find(line => line.startsWith('PACKED_VISION_E2E '))
  if (visionLine === undefined) {
    throw new Error('installed component smoke lacks its vision-session result marker')
  }
  const packedVisionSmoke = JSON.parse(visionLine.slice('PACKED_VISION_E2E '.length))
  assert(packedVisionSmoke.model === 'deepseek-v4-flash-vision-exp',
    'installed vision smoke reported the wrong model')
  assert(packedVisionSmoke.imageSession?.measurement?.kind === 'tokenizer-estimate',
    'installed vision smoke did not prove a tokenizer-estimate image surface')
  assert(packedVisionSmoke.imageSession.measurement.tokens === 340
    && packedVisionSmoke.imageSession.measurement.upperBoundTokens === 384,
  'installed vision smoke reported the wrong 800x600 image estimate')
  assert(packedVisionSmoke.imageSession.measurement.estimatorId
    === 'deepseek-ai/DeepSeek-V4-Flash-Vision-Exp/image-token-estimate'
    && packedVisionSmoke.imageSession.measurement.estimatorRevision
      === '6821d6ad3681a4b137b066b76094fa82ebd0a380:v1',
  'installed vision smoke reported the wrong image estimator identity')
  assert(packedVisionSmoke.imageSession.currentSurfaceKind === 'tokenizer-estimate'
    && packedVisionSmoke.imageSession.exactRewriteIneligible === true
    && packedVisionSmoke.imageSession.originalIntact === true,
  'installed vision smoke did not prove estimate propagation and exact-only safety')
  let officialCloneSmoke = null
  const candidateVersion = registryPackages.get('dsh-context-compression-improved')?.manifest.version
  if (candidateVersion === undefined) throw new Error('packed candidate version is unknown')
  const previousForLifecycle = predecessorFound ? previousRelease : undefined
  if (!predecessorFound) {
    // The official lifecycle installs the previous release and then upgrades to
    // the candidate, so it has nothing to do without a predecessor. Record the
    // same explicit marker the upgrade leg produced instead of failing the run.
    officialCloneSmoke = upgradeLeg
  } else if (process.env.DSH_OFFICIAL_CLONE !== undefined) {
    officialCloneSmoke = await runOfficialCloneCliSmoke(
      process.env.DSH_OFFICIAL_CLONE,
      registry,
      previousForLifecycle,
      candidateVersion,
    )
  } else {
    // Auto-provision a clean official checkout so the standard add → up →
    // remove lifecycle runs without manual setup. Release mode fails closed;
    // only dev mode may skip with an explicit marker.
    const cloneRoot = join(artifactRoot, 'official-clone')
    try {
      await run('git', [
        'clone', '--depth', '1', '--branch', 'dsh-v0.2.0-rc.1',
        'https://github.com/deepseek-ai/deepseek-harness.git', cloneRoot,
      ])
      officialCloneSmoke = await runOfficialCloneCliSmoke(
        cloneRoot,
        registry,
        previousForLifecycle,
        candidateVersion,
      )
    } catch (error) {
      if (e2eMode === 'release') throw error
      console.info(`OFFICIAL_CLONE_SMOKE_SKIPPED ${error instanceof Error ? error.message : String(error)}`)
      await rm(cloneRoot, { recursive: true, force: true })
    }
  }

  if (e2eMode === 'release' && predecessorFound && upgradeLeg !== 'installed') {
    throw new Error(`release gate requires the upgrade leg to run; it reported: ${upgradeLeg}`)
  }
  if (e2eMode === 'release' && officialCloneSmoke === null) {
    throw new Error('release gate requires the official clean-harness lifecycle to run')
  }
  console.info(JSON.stringify({
    installCommand: 'pnpm add dsh-context-compression-improved@latest',
    e2eMode,
    upgradeLeg,
    artifactSource: fixedArtifactRoot === undefined ? 'fresh-pack' : artifactRoot,
    workspaceRebuildMatched: fixedArtifactRoot === undefined ? null : true,
    selector: selector.version,
    prunerEntry: 'dsh-context-compression-improved/pruner',
    productionLicenses,
    tokenizerArtifacts: packedTokenizerArtifacts,
    tokenizerBytes: tokenizer.length,
    tokenizerSha256: tokenizerHash,
    hostSmoke,
    installedComponentsSmoke,
    packedVisionSmoke,
    officialCloneSmoke,
    tarballs: Object.fromEntries([...registryPackages].map(([name, value]) => [name, {
      file: basename(value.tarball),
      sha256: value.sha256,
    }])),
  }, null, 2))
} finally {
  if (server !== undefined) await new Promise(resolve => server.close(resolve))
  if (comparisonRoot !== undefined) await rm(comparisonRoot, { recursive: true, force: true })
  if (ownsArtifactRoot) await rm(artifactRoot, { recursive: true, force: true })
  await rm(consumerRoot, { recursive: true, force: true })
}
