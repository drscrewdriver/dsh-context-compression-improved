import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readdir, readFile, stat } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { peerRange, selectorDshPeers, supportedHosts } from './hosts.mjs'
import { MODEL_FACING_SOURCES } from './efficiency-gate.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))

const fail = (message) => {
  throw new Error(`release verification: ${message}`)
}

const json = async (path) => JSON.parse(await readFile(path, 'utf8'))
const rootPackage = await json(join(root, 'package.json'))
const selectorPackage = await json(join(root, 'packages/selector/package.json'))

if (!rootPackage.scripts?.typecheck?.includes('pnpm run typecheck:tests')
  || rootPackage.scripts?.['typecheck:tests'] !== 'tsc --noEmit -p tsconfig.tests.json') {
  fail('root typecheck must include the strict active-test TypeScript gate')
}
// The root manifest is the install surface for git installs: one package
// carries the runtime, the settings UI and the bundle patch.
if (rootPackage.name !== 'dsh-context-compression-improved') fail('unexpected root package name')
for (const specifier of ['.', './invariant', './pruner', './client']) {
  if (rootPackage.exports?.[specifier] === undefined) {
    fail(`root exports are missing the ${specifier} specifier`)
  }
}
if (rootPackage.dsh?.bundle?.patch !== './packages/selector/cordis.patch.yml') {
  fail('root must declare the DSH Bundle patch of the selector package')
}
// The root manifest is the install surface: every bare specifier the packaged
// runtime files import must be provided by that install or by the Harness
// installation, and that split is REVIEWED here rather than assumed. 0.5.3
// imported `@deepseek-ai/schemastery` while neither manifest declared it, so the
// import resolved only while an unrelated package happened to hoist it into the
// profile; a clean install fell through to the installation's shared-module
// fallback and failed where that fallback had no built package. An import with
// no provider fails here instead of at a consumer's first boot.
const INSTALLATION_PROVIDED_RUNTIME = new Set([
  '@deepseek-ai/cordis',
  '@deepseek-ai/cordis-plugin-include',
  '@deepseek-ai/dsh-commands',
  '@deepseek-ai/dsh-llm',
  '@deepseek-ai/dsh-session',
  '@deepseek-ai/dsh-settings',
  '@deepseek-ai/dsh-tools',
])
// The client-plane entry loads in the web bundler, which carries the client
// stack (`react`, the ui-slot packages); its requires are reviewed from the
// built artifact further down instead.
// Clean-build output set (tsdown entries + shared chunks). `lib/config.js` and
// `lib/host-generation.js` were stale committed artifacts of an older entry
// table — the current bundle no longer emits them; keep this list equal to the
// real `lib/*.js` set or the scan below dies on ENOENT.
const HOST_PLANE_ENTRIES = [
  'lib/index.js',
  'lib/pruner.js',
  'lib/invariant.js',
  'lib/tail-trim.js',
]
const RUNTIME_IMPORT = /(?:^|[^.\w])(?:import|export)\s[^;]*?from\s*['"]([^'"]+)['"]|(?:^|[^.\w])(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)/gmu
const runtimeImports = new Set()
for (const entry of HOST_PLANE_ENTRIES) {
  const source = await readFile(join(root, 'packages/selector', entry), 'utf8')
  for (const match of source.matchAll(RUNTIME_IMPORT)) {
    const specifier = match[1] ?? match[2]
    if (specifier.startsWith('.') || specifier.startsWith('node:')) continue
    runtimeImports.add(specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/'))
  }
}
if (runtimeImports.size === 0) fail('the packaged runtime import scan found no bare specifier')
for (const dependency of [...runtimeImports].sort()) {
  if (INSTALLATION_PROVIDED_RUNTIME.has(dependency)) continue
  if (rootPackage.dependencies?.[dependency] === undefined) {
    fail(`root dependencies are missing ${dependency}, which the packaged runtime imports`)
  }
  if (selectorPackage.dependencies?.[dependency] === undefined) {
    fail(`selector dependencies are missing ${dependency}, which the packed candidate imports`)
  }
}
for (const specifier of ['.', './invariant', './pruner', './client']) {
  if (selectorPackage.exports?.[specifier] === undefined) {
    fail(`selector exports are missing the ${specifier} specifier`)
  }
}
if (selectorPackage.scripts?.test
  !== 'vitest run --root ../.. --config vitest.config.ts --project runtime --project selector-host --project selector-client') {
  fail('Selector package-local test script is not the verified root project command')
}
const ci = await readFile(join(root, '.github/workflows/ci.yml'), 'utf8')
for (const required of [
  'pnpm --filter dsh-context-compression-improved test',
]) {
  if (!ci.includes(required)) fail(`CI lacks package-local gate: ${required}`)
}
// The packed release E2E is the release gate that actually installs the
// tarballs: verify it cannot be silently dropped or defanged. It must exist
// as a root script, CI must run exactly that script, the script must default
// to fail-closed release mode, and that mode must refuse every skip/null
// lifecycle outcome.
if (rootPackage.scripts?.['test:e2e:packed'] !== 'node scripts/packed-install-e2e.mjs') {
  fail('root test:e2e:packed script is missing or does not run the packed E2E directly')
}
if (!ci.includes('pnpm run test:e2e:packed') && !ci.includes('pnpm test:e2e:packed')) {
  fail('CI does not run the packed release E2E gate')
}
const packedE2e = await readFile(join(root, 'scripts/packed-install-e2e.mjs'), 'utf8')
if (!/const e2eMode = process\.env\.DSH_E2E_MODE === 'dev' \? 'dev' : 'release'/u.test(packedE2e)) {
  fail('packed E2E must default to release mode (dev only via an explicit DSH_E2E_MODE)')
}
for (const failClosed of [
  'release gate requires the upgrade leg to run',
  'release gate requires the official clean-harness lifecycle to run',
]) {
  if (!packedE2e.includes(failClosed)) {
    fail(`packed E2E release mode lost its fail-closed guard: ${failClosed}`)
  }
}
const packedComponents = await readFile(join(root, 'scripts/packed-components-smoke.mjs'), 'utf8')
for (const required of [
  'Runtime.measureForCompaction(visionCtx, visionImage)',
  "estimatedImageCount?.kind === 'tokenizer-estimate'",
  'estimatedImageCount.tokens === 340',
  'estimatedImageCount.upperBoundTokens === 384',
  'imageMeasurement.currentSurface.kind',
]) {
  if (!packedComponents.includes(required)) {
    fail(`packed component smoke lost its installed vision estimate guard: ${required}`)
  }
}
for (const required of [
  "packedVisionSmoke.imageSession?.measurement?.kind === 'tokenizer-estimate'",
  'packedVisionSmoke.imageSession.measurement.tokens === 340',
  'packedVisionSmoke.imageSession.measurement.upperBoundTokens === 384',
  'packedVisionSmoke.imageSession.measurement.estimatorId',
  'packedVisionSmoke.imageSession.measurement.estimatorRevision',
]) {
  if (!packedE2e.includes(required)) {
    fail(`packed E2E lost its parsed vision estimate guard: ${required}`)
  }
}
await stat(join(root, 'tsconfig.tests.json'))

if (selectorPackage.dsh?.bundle?.patch !== './cordis.patch.yml') {
  fail('selector must declare the DSH Bundle patch')
}
if (selectorPackage.files?.some((entry) => entry.endsWith('.css'))) {
  fail('selector must not rely on separately served CSS assets')
}
if (selectorPackage.name !== 'dsh-context-compression-improved') fail('unexpected selector package name')
if (selectorPackage.publishConfig?.access !== 'public') fail('selector publish access is not public')
if (selectorPackage.publishConfig?.tag !== 'latest') fail('selector publish tag is not latest')
// engines 统一后：selector 与 root 同走 hosts.mjs 的 `peerRange`（`>=<floor> <0.3.0-0`）。
// 逐 rc 枚举 `hostCells` 只供 README / 矩阵脚本展示，不再下发给 engines 或 peer
// （见 hosts.mjs 注释）。所以门禁不再数枚举长度（那是统一前的旧形状），
// 改钉两件事：engines.dsh 必须等于单源 peerRange；每个 dsh-* peer 必须与 engines 全等。
for (const peer of selectorDshPeers) {
  if (selectorPackage.peerDependencies?.[peer] !== selectorPackage.engines?.dsh) {
    fail(`selector peer ${peer} must equal engines.dsh (the single-source peerRange)`)
  }
}
if (selectorPackage.engines?.dsh !== peerRange) {
  fail(`selector engines.dsh must equal hosts.mjs peerRange (${peerRange}); supportedHosts=${supportedHosts.length} 条枚举已不再下发`)
}
// v0.10.5 起 root 用区间；engines 统一后 selector 也用同一条区间，两侧口径一致。
if (!/^>=\S+ <\S+$/.test(String(rootPackage.engines?.dsh ?? ''))) {
  fail('root engines.dsh must carry the install-surface range (">=lower <upper"), per the 0.10.5 range switch')
}
for (const peer of Object.keys(rootPackage.peerDependencies ?? {})) {
  if (rootPackage.peerDependencies[peer] !== rootPackage.engines.dsh) {
    fail(`root peer ${peer} must equal the install-surface enum`)
  }
}
const packageRoot = join(root, 'packages/selector')
const notice = await readFile(join(packageRoot, 'THIRD_PARTY_NOTICES.md'), 'utf8')
if (!notice.includes('Copyright (c) 2026 DeepSeek')) {
  fail('packages/selector does not carry the full DeepSeek Harness MIT notice')
}

const assetManifests = [
  {
    directory: 'deepseek-v4',
    repository: 'deepseek-ai/DeepSeek-V4-Pro',
    modelIds: 'deepseek-v4-flash","deepseek-v4-pro',
  },
  {
    directory: 'deepseek-v4-vision-exp',
    repository: 'deepseek-ai/DeepSeek-V4-Flash-Vision-Exp',
    revision: '6821d6ad3681a4b137b066b76094fa82ebd0a380',
    modelIds: 'deepseek-v4-flash-vision-exp',
  },
]
for (const expected of assetManifests) {
  const assetRoot = join(root, 'packages/selector/assets', expected.directory)
  const manifest = await json(join(assetRoot, 'manifest.json'))
  if (manifest.repository !== expected.repository) fail(`${expected.directory} manifest repository differs`)
  if (!JSON.stringify(manifest.modelIds).includes(expected.modelIds)) {
    fail(`${expected.directory} manifest model ids differ`)
  }
  if (expected.revision !== undefined && manifest.revision !== expected.revision) {
    fail(`${expected.directory} manifest revision is not the pinned vision revision`)
  }
  for (const [name, descriptor] of Object.entries(manifest.files)) {
    const bytes = await readFile(join(assetRoot, name))
    const hash = createHash('sha256').update(bytes).digest('hex')
    if (bytes.byteLength !== descriptor.bytes) fail(`${expected.directory}/${name} byte length differs from manifest`)
    if (hash !== descriptor.sha256) fail(`${expected.directory}/${name} SHA-256 differs from manifest`)
    // A checkout with core.autocrlf=true can rewrite these pinned bytes as CRLF;
    // the `-text` attribute in .gitattributes prevents it, but only while the
    // pattern still matches the path. Catch it here rather than in a consumer
    // whose tokenizer would fail its own integrity check at run time.
    if (bytes.includes(0x0d)) fail(`${expected.directory}/${name} contains CR bytes; the asset was rewritten`)
  }
  const assetEntries = selectorPackage.files ?? []
  if (!assetEntries.some(entry => entry === 'assets' || entry.startsWith('assets/'))) {
    fail('selector package files list omits the tokenizer assets')
  }
}

const sourceRoots = [join(root, 'packages/selector/src')]
const forbidden = [
  { pattern: /compaction\/group-trim/u, label: 'custom compaction/group-trim event' },
  { pattern: /@deepseek-ai\/[^'"\s]+\/src(?:\/|['"])/u, label: 'Harness source subpath import' },
  { pattern: /(?:\/home\/|[A-Za-z]:\\Users\\)/u, label: 'developer absolute path' },
  { pattern: /\.\.\/\.\.\/\.\.\/(?:core|packages)\//u, label: 'monorepo-relative source import' },
  // The single-package merge must not leave a cross-package import behind.
  { pattern: /from\s*['"]dsh-context-compression-improved-runtime/u, label: 'cross-package runtime import' },
]

const walk = async (directory) => {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) files.push(...await walk(path))
    else files.push(path)
  }
  return files
}

for (const sourceRoot of sourceRoots) {
  for (const path of await walk(sourceRoot)) {
    const text = await readFile(path, 'utf8')
    for (const rule of forbidden) {
      if (rule.pattern.test(text)) fail(`${relative(root, path)} contains ${rule.label}`)
    }
  }
}

const lib = join(packageRoot, 'lib')
if (!(await stat(lib)).isDirectory()) fail(`${relative(root, lib)} is missing; run build first`)
for (const path of await walk(lib)) {
  if (path.endsWith('.map')) fail(`${relative(root, path)} is a source map`)
  if (path.endsWith('.js')) {
    const text = await readFile(path, 'utf8')
    if (/from\s*["']dsh-context-compression-improved-runtime["']/u.test(text)) {
      fail(`${relative(root, path)} still imports the removed runtime package`)
    }
  }
}

const clientArtifact = await readFile(join(root, 'packages/selector/lib/client.js'), 'utf8')
if (!clientArtifact.startsWith('window.__ModuleLoader__.load({')) {
  fail('client.js is not a Harness lazy-CJS artifact')
}
if (!clientArtifact.includes('data-plugin-css') || !clientArtifact.includes('document.head.appendChild(tag)')) {
  fail('client.js does not contain its tagged CSS injection')
}
if (/^\s*(?:import|export)\s/mu.test(clientArtifact)) fail('client.js contains ESM syntax')
if (/(?:\/home\/|[A-Za-z]:\\Users\\)/u.test(clientArtifact)) fail('client.js contains a developer absolute path')
if (clientArtifact.includes('sourceMappingURL')) fail('client.js contains a source map reference')
const clientRequires = [...clientArtifact.matchAll(/require\("([^"]+)"\)/gu)].map(match => match[1])
const allowedClientRequires = new Set([
  'react',
  'react/jsx-runtime',
  '@deepseek-ai/dsh-client-ui-primitives',
])
for (const dependency of clientRequires) {
  if (!allowedClientRequires.has(dependency)) fail(`client.js has unexpected external dependency ${dependency}`)
}

const collectSpecs = async (directory) => (await walk(directory))
  .filter(path => /\.spec\.tsx?$/u.test(path))
  .map(path => relative(root, path).replaceAll('\\', '/'))
  .sort()

const runtimeSpecs = await collectSpecs(join(root, 'packages/selector/tests/runtime'))
const compatSpecs = await collectSpecs(join(root, 'packages/selector/tests/compat'))
const selectorSpecs = (await collectSpecs(join(root, 'packages/selector/tests')))
  .filter(path => !path.startsWith('packages/selector/tests/runtime/')
    && !path.startsWith('packages/selector/tests/compat/'))
if (runtimeSpecs.some(path => !path.endsWith('.spec.ts'))) {
  fail('Runtime test inventory contains a spec outside the active **/*.spec.ts project')
}
// compat-legacy: the narrow-waist specs run inside the runtime project (node env).
if (compatSpecs.some(path => !path.endsWith('.spec.ts'))) {
  fail('Compat test inventory contains a spec outside the active **/*.spec.ts project')
}
const selectorUnclassified = selectorSpecs.filter(path => path !== 'packages/selector/tests/cache-prefix-audit.spec.ts'
  && path !== 'packages/selector/tests/estimator-catalog.spec.ts'
  && path !== 'packages/selector/tests/built/client-artifact.spec.ts'
  && !path.endsWith('.host.spec.ts')
  && !path.endsWith('.client.spec.ts')
  && !path.endsWith('.client.spec.tsx'))
if (selectorUnclassified.length > 0) {
  fail(`Selector test inventory contains unclassified specs: ${selectorUnclassified.join(', ')}`)
}
const rootTestConfig = await readFile(join(root, 'vitest.config.ts'), 'utf8')
for (const required of [
  'packages/selector/tests/runtime/**/*.spec.ts',
  'packages/selector/tests/compat/**/*.spec.ts',
  'packages/selector/tests/**/*.host.spec.ts',
  'packages/selector/tests/**/*.client.spec.{ts,tsx}',
  'packages/selector/tests/cache-prefix-audit.spec.ts',
]) {
  if (!rootTestConfig.includes(required)) fail(`vitest.config.ts lacks active inventory rule ${required}`)
}
const builtTestConfig = await readFile(join(root, 'vitest.built.config.ts'), 'utf8')
if (!builtTestConfig.includes('packages/selector/tests/built/**/*.spec.ts')) {
  fail('vitest.built.config.ts lacks the built client artifact inventory rule')
}
const forbiddenTestDependencies = [
  /(?:from\s+|import\s*\(|require\s*\()\s*['"]@deepseek-ai\/dsh-compaction-tool-result-pruner/u,
  /(?:from\s+|import\s*\(|require\s*\()\s*['"]@deepseek-ai\/dsh-tool-context-retrieve/u,
  /\.\.\/\.\.\/\.\.\/(?:core|client)\//u,
]
for (const path of [...runtimeSpecs, ...selectorSpecs]) {
  const text = await readFile(join(root, path), 'utf8')
  if (forbiddenTestDependencies.some(pattern => pattern.test(text))) {
    fail(`${path} depends on a removed core-extension or monorepo test contract`)
  }
}

const runtime = await import(new URL('../packages/selector/lib/pruner.js', import.meta.url))
const defaults = runtime.DEFAULT_CUSTOM_COMPRESSION_POLICY
if (defaults?.history?.trigger !== 500_000) fail('Custom History default is not 500000')
if (defaults?.tailTrim?.trigger !== 700_000 || defaults?.tailTrim?.enabled !== false) {
  fail('Custom TailTrim default is not disabled at 700000')
}

// ── R3: a model-facing source change must be declared in the CHANGELOG ──
if (process.argv.includes('--skip-model-facing')) {
  console.info('model-facing: SKIPPED')
} else {
  let previous = ''
  try {
    previous = execFileSync('git', ['describe', '--tags', '--abbrev=0', 'HEAD^'], { cwd: root, encoding: 'utf8' }).trim()
  } catch {
    // No previous tag (first release of this history): stay skipped.
  }
  if (previous === '') {
    console.info('model-facing: SKIPPED (no previous tag)')
  } else {
    const changed = execFileSync('git', ['diff', '--name-only', previous + '..HEAD'], { cwd: root, encoding: 'utf8' })
      .split('\n').filter(Boolean)
    const touched = MODEL_FACING_SOURCES.filter(file => changed.includes(file))
    if (touched.length > 0) {
      const changelog = await readFile(join(root, 'CHANGELOG.md'), 'utf8')
      const lines = changelog.split('\n')
      const version = String(rootPackage.version)
      const start = lines.findIndex(line => line.trim().startsWith('## ' + version))
      let section = ''
      if (start >= 0) {
        let end = lines.length
        for (let index = start + 1; index < lines.length; index += 1) {
          if (/^##\s/u.test(lines[index])) { end = index; break }
        }
        section = lines.slice(start + 1, end).join('\n')
      }
      const marker = '- **' + '⚠️ MODEL-FACING TEXT CHANGE' + '**'
      const marked = section.split('\n').some(line => line.startsWith(marker))
      if (!marked) {
        fail('model-facing sources changed without a CHANGELOG marker (' + version + '): ' + touched.join(', '))
      }
    }
  }
}

// ── R4: deterministic efficiency gate (Phase 0.5 tooling) ──
if (process.argv.includes('--skip-efficiency')) {
  console.info('efficiency: SKIPPED')
} else {
  try {
    execFileSync('node', [join(root, 'scripts/efficiency-gate.mjs'), '--check'], { cwd: root, stdio: 'inherit' })
  } catch {
    fail('efficiency gate did not pass')
  }
}

console.info('release verification: OK')
