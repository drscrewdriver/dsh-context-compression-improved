# Changelog
<!-- 约定：任何改变模型所见文本的条目，首行必须带 ⚠️ MODEL-FACING TEXT CHANGE 标记 -->
## 0.24.5 (2026-12-14)

**重打 0.24.5：0.24.4 的 tag CI 止于测试 helper 的 Session 类型注解。**

- packages/selector/tests/helpers/session-values.ts：新增导出 type SessionInstance = InstanceType<SessionRuntimeValues['Session']>。
- 两个 spec 里 `session: Session` 的注解改为 `SessionInstance` 并补 type import：Session 是运行时值，不能当类型用（TS2749）。
- 0.24.3 引入该 helper 时就带进了这 4 处 TS2749，pnpm typecheck 的 tests 面一直红。
- 验证：pnpm typecheck 退 0（此前退 2）；pnpm lint 退 0。

## 0.24.4 (2026-12-14)

**重打 0.24.4：修测试 helper 的 lint 失败，0.24.3 的 tag CI 止于 pnpm lint。**

- packages/selector/tests/helpers/session-values.ts：加文件级 eslint-disable @typescript-eslint/no-explicit-any。
- 为什么是 any 而不是 unknown：spec 里 Session 既当构造器又当类型注解，改 unknown 会让 20+ 处调用点报 TS18046/TS2749；写真实类型则必须静态导入 0.3-only 的 @deepseek-ai/dsh-session-store，破坏 0.2.x 地板。
- 验证：pnpm lint 退 0（此前 6 处 error）；pnpm typecheck 退 0；version-guard --check 退 0。

## 0.24.3 (2026-12-13)

**测试值导入改为按宿主线运行时解析，0.2.x 与 0.3.x 双线都能跑。**

- 新增 packages/selector/tests/helpers/session-values.ts：候选表 [dsh-session-store, dsh-session] 逐符号取值，4 个测试文件改为 const {...} = await loadSessionValues()。
- 不改静态导入的原因：@deepseek-ai/dsh-session-store 只发布过 0.3.0-alpha.1 / 0.3.0-rc.1，0.2.x 全线无此包，硬改会打断 0.2.2-rc.5 基线。
- 声明面：hosts.mjs 的 peerRange 上界 <0.4.0-0 经 sync-hosts --write 下发 root / selector / manifest。
- 验证：候选表只留 store → no host session package exposes default + 2 文件红；还原后 5 files / 26 tests passed。

## 0.24.2 (2026-12-13)

### Changed

- **⚠️ MODEL-FACING TEXT CHANGE** `context_compression_retrieve` 在边界事件上不再报死胡同（契约变更）：ref 落在 `tool/call` 时改服务**配对** `tool/result` 的正文（按 callId 匹配，多命中取 seq 最小），结果头新增 `redirected-from:` / `redirected-to:` 两行、`note:` 一句说明；`turn/start` / `step/start` / `step/end` / `turn/end` 等结构事件改服务**同 turn** 最近的可读事件（先向后再向前）。**不做相邻 seq 猜测**：callId 缺失、或同 turn 内没有可读事件时，仍抛原 `classifyRefusal`（文案逐字不变）。`ref` / `fileStem` / `savingsSeq` / `savingsNote` 仍按模型传入的原始 seq 归账，改判不产生第二本账。既有「`tool/call` 必失败」的测试契约同步改写；提示词只加一句（`redirected-from/to` 会说明改判）。

## 0.24.1 (2026-12-13)

### Fixed

- **⚠️ MODEL-FACING TEXT CHANGE** — **noise folding replaced `tool/result` with `user/message`, breaking tool-call pairing (CCI#15).** The `superseded-read` rule folded historical reads through the same publication path as the progress-union notices, so a folded read left a `user/message` marker where a `tool/result` used to be. An assistant message that declares N tool calls then had only N-1 results on the surface, and the next request failed with `INVALID_REQUEST: DeepSeek Messages tool calls need immediate results`. A second path to the same fault: contiguous folded reads were merged into ONE replacement, which drops M-1 results for M reads.
- Fix: `NoiseRule` now carries `replacementKind` and `mergeRuns`. `superseded-read` is `tool-result` + `mergeRuns: false`; `progress-notice` keeps `user-message` + `mergeRuns: true` **byte-identically**. `publishToolResultStub` clones the original event (`turn`, `step`, `message.toolCallId`, `isError` — the whole triple through `viewToolResult`) and replaces only the content, so the call stays answered.
- Assertions: three rule-level cases (kind + no-merge + three adjacent results yielding three hits), four publisher cases (manifest shape, four-field fidelity, refused manifest, refused replacement), one executor case driving the real `planAndPublishTurnTail` (two replacements, both `tool/result`, distinct call ids), and a new replay invariant that fails when a `user/message` marker sits where a superseded read was. Red/green: reverting `replacementKind` to `user-message` fails 3 cases; reverting `mergeRuns` to `true` fails the same 3. Full suite: 146 files / 1416 passed, 1 skipped.
- `scripts/noise-damage-scan.mjs` (read-only, zero writes): pairs declared tool-call ids against the surface and reports every position where a plugin-written `user/message` occupies a missing `tool/result`. Exit 0 clean / 1 damaged, `--json` supported. Measured on this machine: 636 session files, 0 findings; a hand-built fixture reports 1 and exits 1.
- Existing damaged sessions are **not** rewritten — detection only (repair is a separate decision).

## 0.24.1-rc.3 (2026-12-12)

### Fixed

- **`/ctx-compact` 与 `/ctx-digest` 在真实装机里根本不存在**。`registerCommand` 把 `await import('@deepseek-ai/dsh-commands')`（取 `CommandDefinitionId` 品牌函数）和 `commands.register()` 放在**同一个 `try`** 里，而桌面 profile 把该包解析成一个**空目录**（宿主把真模块打进自己的 bundle，不暴露给插件），import 必然 reject → 整段被空 `catch` 吞掉 → 命令静默不挂载。品牌函数在运行时是恒等函数（`CommandDefinitionId(id) => id`），所以现在 import 失败就退回原样字符串，注册照常进行；`commands.register()` 真的被注册表拒绝时改为 `console.warn` 报出命令名与原因，不再静默。
- 断言：`command-port-brand-missing.spec.ts` 用 `vi.mock` 抛出与 profile 相同的解析错误，要求命令仍以原样 `definitionId` 挂载（拆掉回退 → 该条转红）；`digest-commands.spec.ts` 增两条——品牌包缺失时仍注册、注册表拒绝时留下告警。

- **`/ctx-compact status` 带参数时不执行命令，而是当普通消息发给模型**。宿主 composer 的 enter 判定把「没有声明 `input` 描述符的宿主命令」当成**只能裸调用**：`/ctx-compact status` 因此落进 `matchEnter` 的 `desc.input === undefined` 分支、返回 `undefined`，被当成普通用户消息提交（日志里能直接看到 `user/message: "/ctx-compact status"` 与一个 turn/start）。同一会话里裸 `/ctx-compact` 却有 `command/run`——差别只在带不带参数。修法是给 `registerCommand` 增加必填的 `inputHint`，注册时下发 `input: { hint }`（`/ctx-compact` = `[dry|now|auto|status]`，`/ctx-digest` = `[status|run [n]|pause|resume|clear]`）。断言：`digest-commands.spec.ts` 新增「declares an input hint so arguments reach the handler」，删掉 `input` 下发即转红。

## 0.24.1-rc.2 (2026-12-11)

> 快照折叠：宿主每次 runtime-context 文本变化都追加**整条**快照，旧快照从不退场。实测 session-6e17bbe5 一条会话 68 条快照 / 114k 字符，其中 109k 是逐字重复的静态段。

### Added

- **⚠️ MODEL-FACING TEXT CHANGE** `snapshotFold`（部署配置，默认 `true`）：把**被最新快照取代**的旧 `runtime-context` 快照（`source.form === 'snapshot'`）原地替换为一行标记 `[superseded runtime-context snapshot · seq N]`；某段名若在更晚的快照里不再出现（例如一次性 kickoff），则该段文本保留在**它最后一次出现的那个快照**里，段文本不丢、不重复。
- `snapshotFoldMinSavedChars`（默认 `4000`）：一批折叠必须省下的字符数。改写历史中段的节点会打断 prompt 缓存前缀，小账留着下一轮再折。
- 审计新增 `kind: 'snapshot-fold'`（`foldedCount` / `foldedSeqs` / `sectionsKept` / `charsBefore` / `charsAfter`，无正文）。
- 实测收益（同一会话）：67 条可折叠，112,257 → 3,343 字符，省 108,914 字符（≈49.5k token）；仅 `progress-union-kickoff` 一段被保留。

### Changed

- **折叠挂在尾部沉降上**：有尾部执行器（`sediment.enabled` 或 `tailTrim.enabled`）时，折叠在 `turn/end` 的沉降 seam 上落——那时回合已关、下一个请求还没推导历史，而且被打断的缓存前缀正是本轮尾卡已经打断的那一段，等于**同一处缓存断裂干两件事**。没有尾部执行器时（既无 sediment 也无 tailTrim）才退回请求前，因为那是这类会话唯一的 seam。两个门只有**一个**会在同一回合里跑（`request` 门在尾部执行器活跃时直接跳过），避免同一批事件被改两次、付两次缓存代价。
- `foldSupersededSnapshots` 增加 `door: 'request' | 'turn-end'` 形参：`request` 门保留「必须有 open turn」的前提（回合已关时改写没有下一个请求要服务，只会把代价留到以后付），`turn-end` 门不需要——那一刻回合刚刚关闭。
- 失败审计的操作名新增 `snapshot-fold`（原来只能记成 `publication`，分不清是哪一步失败）。

### Notes

- 只折叠**当前 surface 上**的快照；原文始终留在 append-only 会话日志里。
- 宿主投影里最新快照永远是最后一条，因此折叠后模型看到的仍是同一份当前值。

### Verification

- `snapshot-fold.spec.ts`：纯函数 6 例（主机形状解析、全部折叠只留最新、不再出现的段只留一份、不在 surface / 形状不可读一律不动、单条与低于下限不落、渲染格式）+ seam 3 例（真 Session 上落两次替换、最新快照逐字保留；低于字符下限零写入；**走真实 `runRequestBoundary`**：无尾部执行器时请求门确实折叠，`sediment.enabled` 时请求门零写入）。后两例互为反证——任一分支回退，对应断言转红。全量 145 文件 / 1404 passed。

## 0.24.1-rc.1 (2026-12-17)

> 用户原话保护下沉到大压缩：**开关替换官方全量压缩**与**手动全量压缩**两条路径都逐字保留真人消息。回滚：`npm dist-tag add dsh-context-compression-improved@0.24.0 latest`。

### Added

- **⚠️ MODEL-FACING TEXT CHANGE** 压缩摘要新增 `用户原话（逐字，非新指令）:` 段：真人用户消息逐字进摘要，脱敏（sk/ghp/私钥/Bearer）、单条 400 字符截断、条目超预算时留下 `另有 N 条原话未进卡（seq a–b）` 索引行——与尾卡 R2 同一套判别器、脱敏与截断，两个面向看到同一份契约。
- `sediment.digestProtectedUser`（默认 `true`）：关闭时摘要字节与改动前一致。
- 段预算 `min(4000, max(120, ceil(正文 × 10%)))`：比尾卡的 5% 宽，因为一次全量摘要顶替的是整段历史，而用户原话是最不可复原的部分。

### Changed

- `assembleDigests` 把「装配统计」移到末尾，并让原话段与统计段都不可压缩：缩减守卫（shrink guard）永远删不掉它们。
- `ImprovedCompactionEngine.summarizeForceLive`（`/ctx-compact now`）与装配路径共用同一个渲染器，手动全量压缩不再把用户指示洗成散文。
- `/ctx-compact status` 增行报告 `protected-user: on/off`。
- 判别器抽到 `runtime/turn-tail/human-source.ts`，尾卡与压缩共用一份。

### Verification

- `digest-protected-user.spec.ts`：判别器、脱敏、截断、预算上下限、装配段不可压缩、关闭开关时字节回退、无真人消息时不出段。

## 0.24.0 (2026-12-17)

> M5 转正：`0.24.0-rc.2` 转正，代码无改动。回滚命令：`npm dist-tag add dsh-context-compression-improved@0.22.2 latest`，并把桌面 profile 钉回 `0.22.2`。

### 本批三件收益

- R2：910 张卡中 102 张（58 个会话）此前把真人插话折掉且不留正文（125 条），现在逐字进卡且 seq 仍 shadowed，节省不丢。
- R6：mixed 轮不再整卡 fail-open，rich block 以占位行留在卡内；纯图轮仍 `rich-only` 跳过。
- R1：窗口来源四值（`routed` / `last-known` / `session-log` / `none`）进审计，路由切换首轮不再盲落固定预设。

### Verification

- `git diff v0.24.0-rc.2..HEAD -- packages/selector/src` 为空（转正只改版本与说明）。

## 0.24.0-rc.2 (2026-12-17)

> M4 出口：**R6 rich block 降级 + R3 模型面向标记 + R4 门禁接线**。回滚命令：`npm dist-tag add dsh-context-compression-improved@0.24.0-rc.1 latest`，并把桌面 profile 钉回 `0.24.0-rc.1`。

### Added

- **⚠️ MODEL-FACING TEXT CHANGE** R6: rich block 不再让整张卡 fail-open。`mixed`（有图 + 至少一个可压缩 segment）出卡并带一行 `[rich block: <type> ×N · seq a-b · 本体未折叠，仍在附件服务；本工具不能取回像素]`；只有本地可读路径才追加 `本地路径 <p>（可用 read 打开）`；纯图轮仍 skip，reason 从 `rich-blocks` 改为 `rich-only`。
- R3: `release-notes.mjs` 的 `MODEL_FACING` / `splitModelFacing`（P1 正文尾部追加 `### Model-facing 变更`）。
- R4: `scripts/rich-share.mjs`（rich / mixed / 纯图占比）；`verify-release.mjs` 接 `MODEL_FACING_SOURCES` 与 `efficiency-gate --check` 两道门。

### Changed

- `compressSegments` 不再对 rich block 返回 `null`；rich block 改为占位行，`hasRichBlocks` 保留为事实位。
- `CHANGELOG` 顶部新增模型面向标记约定行。

### Verification

- `rich-blocks.spec.ts` 三态（mixed 出卡 / 纯图 `rich-only` / 文本轮 `empty-delta`）；`release-notes.spec.ts` 与 `efficiency-tolerance.spec.ts` 覆盖 R3/R4 门禁。

## 0.24.0-rc.1 (2026-12-17)

> M3 出口：**R1 窗口情报**。R6 rich block 降级与 R3 模型面向门禁不在本版。回滚命令：`npm dist-tag add dsh-context-compression-improved@0.23.0 latest`，并把桌面 profile 钉回 `0.23.0`。

### Added

- R1: 新增 `runtime/window-source.ts`（last-known 缓存 + 会话日志倒序回填）与四值 `contextWindowSource`（`routed` / `last-known` / `session-log` / `none`）写入 `policy-resolved` 审计；路由切换首轮不再无条件回落固定预设，`routed` 命中时才写缓存，路由不一致绝不写。
- `scripts/window-audit.mjs`：按会话与按轮次各统计一次窗口来源分布，供 M3 验收引用。
- `turntail-replay.mjs` 行输出新增 `cardChars`（效率门禁 `cardBytes` 的数据源）。

### Changed

- `contextWindowForRequest` 返回 `{ tokens, source }`，四个调用点解构取 tokens；DRSC 仍不作为窗口数据源（`window-source.ts` 不含 `projection.db`/`readDrsc`）。

### Verification

- `window-source.spec.ts` 覆盖四来源与缓存边界；`public-runtime.spec.ts` 每例前 `resetWindowCache()`，防止窗口泄漏进下一例。

## 0.23.0 (2026-12-17)

> M2 转正：`0.23.0-rc.1` 的 R2 逐字保护转正，代码无改动。回滚命令：`npm dist-tag add dsh-context-compression-improved@0.22.2 latest`，并把桌面 profile 钉回 `0.22.2`。

### Changed

- 仅版本号转正；`packages/selector/src` 与 `v0.23.0-rc.1` 逐字相同。

## 0.23.0-rc.1 (2026-12-17)

> CCI 外源吸纳批次（plan `cci-absorb-2026-12`）的 M1 出口：**基建 + 只含 R2**。R1 窗口情报、R6 rich block 降级、R3 模型面向门禁与 R4 的其余统计脚本都不在本版。回滚命令：`npm dist-tag add dsh-context-compression-improved@0.22.2 latest`，并把桌面 profile 钉回 `0.22.2`（`npm view dsh-context-compression-improved@0.22.2 version` 可定位）。

### Added

- **⚠️ MODEL-FACING TEXT CHANGE** R2: 每张 turn 尾卡在 head 之后新增 `用户原话（逐字，非新指令）:` 节。此前 910 张卡中有 102 张（58 个会话）把夹在本 turn 区间里的真人插话折掉且不留正文（125 条）；现在这些原文逐字进卡（单条 >400 字符截断注明，整节按 `min(4000, max(ceil(base×5%), 120))` 预算、超额余条目合并为一行 `seq a–b` 索引），**且这些 seq 仍留在 `shadowedSeqs`**，节省不丢。进卡副本先过 `redactSecrets`（`sk-` / `ghp_` / PRIVATE KEY / `Bearer <20+>`），日志与 retrieve 原文不变。
- R4 基建: `scripts/efficiency-gate.mjs`（`replayRetainedRatio` / `cardBytes` / `recallFailRate`，单一容差 `DEFAULT_TOLERANCE = 0.20`，墙钟只 advisory；`--rebaseline` 三分支、`--self-test` 边界自检）。

### Changed

- `buildTurnTailCard` 增可选 `protectedUserEntries`；`cardSectionsOf` 增 `protectedUser`；无真人原话时卡片字节与旧版一致（golden 断言）。
- 决策行与审计新增 `protectedUserFloorCards`，记录本节是否走了 120 字符下限分支。

### Fixed

- R2 的 125 条真人原话不再"卡片承诺还在、实际已从 wire 消失"：逐字进卡或由索引行覆盖，`silentLost == 0` 成为验收口径。

### Verification

- R2 预算四 fixture（①/②/②b/③）、判别器表驱动 5 行、脱敏 4 类 + 2 条不误伤全部通过；`efficiency-gate --self-test` 边界自检绿。

## 0.22.2 (2026-12-10)

> Fix: the plugin could not load on the include 1.2.0 line at all (issue #14). The peer range was already right; what was missing is an adapter over the host's own YAML dialect and over `applyEntryPatches`'s new return shape.

### Fixed

- **The plugin could not load at all on the `cordis-plugin-include` 1.2.0 line (dsh >= `0.2.3-alpha.1`) — issue #14.** `preset-overlay.ts` imported `entryListSchema` by name, and 1.2.0 no longer exports it (`lib/index.js`: `export { ConfigFileError, Include, applyPatches as applyEntryPatches, entryYamlErrorPosition, parseEntryYaml, stringifyEntryYaml }`). A named import of a missing member is an ESM *link-time* failure, so both rows died with `SyntaxError: The requested module '@deepseek-ai/cordis-plugin-include' does not provide an export named 'entryListSchema'` before composing anything. The peer range was never the problem: `>=1.0.6 <2` already admits 1.2.0 — what was missing is the adaptation below. No manifest, engine or dependency change.
- The same 1.2.0 line also changed `applyEntryPatches` from `EntryOptions[]` to `{ data, index }`. Fixing only the import would have been the worse outcome: the envelope would have been assigned straight into a preset's `plugins` (and rendered into the overlay file) and silently corrupted the user's preset instead of failing loudly.

### Added

- `src/compat/entry-list-yaml.ts`: the one seam over the host's preset dialect. `selectEntryListCodec(namespace)` probes capabilities (never a version string, which is unreliable on `-alpha` tags) and returns a matched `parse`/`render` pair: the **modern** arm calls the host's own `parseEntryYaml` / `stringifyEntryYaml` (`lineWidth: 0` — the `yaml` package's spelling of "never fold", where js-yaml spells it `-1`), the **legacy** arm makes exactly the pre-adapter `js-yaml` calls. Parse and render are selected once from one namespace, so a `!!js` expression node can never cross arms.
- `src/compat/entry-patch.ts`: `patchedRows(result)` accepts either return shape and rejects anything else by name. `PatchIndex` is deliberately not exposed — this package only inserts one group of rows.
- `preset-overlay.ts` now imports include as a **namespace** (`import * as includeNamespace`), so a missing export degrades from a link-time crash into a runtime fact the adapter can classify; it no longer imports `js-yaml` at all.
- Tests: `tests/compat/entry-list-yaml.spec.ts` (9 cases — arm selection both ways, a namespace carrying both faces, `lineWidth` semantics, zero js-yaml traffic on the modern arm, the legacy render asserted byte-identical to the pre-adapter call, the non-array `TypeError`, and a `!!js` same-arm round-trip) and `tests/compat/entry-patch.spec.ts` (6 cases — both return shapes, six rejected shapes, plus three source-shape wiring guards: both `applyEntryPatches` calls stay wrapped in `patchedRows`, the include import stays a namespace, and neither `entryListSchema` nor `js-yaml` comes back). Mutation-verified: disabling the modern arm turns 6 cases red, dropping one `patchedRows` turns the wiring guard red, drifting the legacy render options turns the byte-identity case red.
- Byte-identity holds for the legacy line: the same fixture renders to `sha256 e1525869e308742309823cb779aadfae3fe9840ec0854a6c71f0fa50c0adde1b` (483 bytes) before and after the change, so `identity`, the published file name and the `disambiguateStamp` `{mtimeMs,size}` observation are untouched. `preset-overlay.host.spec.ts` and `preset-overlay-loader.e2e.host.spec.ts` pass with no assertion modified.
- Not verified on a real 1.2.0 host: CI only carries include 1.0.6, so the modern arm is covered by a fake face. `0.2.3-alpha.2` is therefore **not** added to `supportedHosts` in `scripts/hosts.mjs` — that list means "measured", not "expected to work".

### Added

- **`sediment.forwardEnabled` (default `true`) — the forward view finally has a switch of its own.** Until now the progress-board reference was gated only by the provider: whether `progressAnchor` existed and whether that session's `board.enabled` was true. A host that has a board but must not consult it had no way to say so. The switch is the "Progress-board reference" row of the capability matrix (path-addressed write, so a toggle can never erase `foldMode`/digest/denoise siblings) and a plain config key.
- Off means the board is **never read** — the card path and the denoise prompt path both return before `readForwardPlan`, so a host with the plugin installed pays zero calls. The decision line records `forward.skipped: "disabled"`, deliberately distinct from `service-absent`: "the user turned it off" must never be read as "the provider is missing".
- Default ON is the no-op default: with no board installed nothing is read either way, so an unconfigured host keeps the behaviour it had.
- Tests: `tests/runtime/forward/forward-switch.spec.ts` (2 cases, real Session + real pruner). Removing the card-path gate turns the off case red; dropping the `disabled` record turns it red again (both verified by mutation). `settings-capabilities.client.spec.tsx` pins the new row (nine rows, `saveForward` wiring), and `sediment-settings.spec.ts` / `behavior-lock-profiles.spec.ts` pin the default and the strict boolean parse.
- Docs: README/README.zh forward section documents the switch and the `disabled` skip reason.

## 0.22.1 (2026-12-08)

> Fix: the forward view (后续任务) had **never** produced a single plan on any host, and a session that never opened its own board now borrows one — labelled.

### Fixed

- **`progressAnchor` was always read as absent.** The provider registered a *factory* (`ctx.provide('progressAnchor', () => anchorApi)`); cordis stores a provided value verbatim (`lib/index.js:799`, `get` → `getTraceable` at `:84`) and never invokes a function. Consumers therefore received a `function`, `asRecord(service)` was `undefined`, and every read ended in `onSkip('service-absent')`. Live evidence before the fix: 320/320 forward trace records `skipped: "service-absent"`, zero cards with a `后续任务` section. Fixed on both sides: the provider now provides the object, and this package unwraps a function once (`resolveAnchorService`) so an already-installed older provider also works. Tests: a factory-shaped provider now yields a plan (this assertion is red without the unwrap).

### Added

- **Cross-session fallback.** When — and only when — this session's read ends in `board-disabled`, the reader borrows the most recently active OPEN board from `list()` (`updatedAt` descending, up to 3 candidates, first one with content wins). A borrowed view is labelled on both surfaces: the card's first bullet reads `来自会话 session-xxxxxxxx 的进度板（当前会话未开板）` and the prompt block carries a `[session-xxxxxxxx]` prefix, still within the 280-char cap. `forward.fromSessionId` records the source in the trace. Absence / version mismatch / malformed skeleton never fall back, and `list()` is never called while this session's own board is open (spy-counted).
- Tests: 8 new cases across `forward-plan.spec.ts` (factory unwrap, fallback ordering, own-board `list()` count 0, no-borrow paths, cap preservation) and `forward-section.spec.ts` (borrowed plan renders the source line and still counts as a `forward` section). Byte-identity of the card without a forward view is unchanged.

### Changed

- `README.md` / `README.zh.md`: forward section documents the fallback, its label and the `forward.fromSessionId` trace field.
- **`stats.sqlite` now opens with `node:sqlite` only.** The opportunistic `better-sqlite3` attempt is gone: it only ever bought bulk-statement throughput, while this plugin's write surface is a few dozen claim rows per turn plus small aggregate reads. In exchange it made *whether persistence works* depend on the profile happening to contain an optional native package, and put a `node-gyp` install step on this plugin's own install path — the failure surface behind issues #13/#14. `StatsSqliteDriver` is now the literal `'node:sqlite'`; the visible degraded state (`persisted:false` / `reason:'no-driver'`) and its once-per-process warn are unchanged. Tests: `stats-db.spec.ts` asserts the driver by value and guards the source shape — every dynamic `import()` in `stats-db.ts` must be a literal `node:` specifier, so re-introducing a probe for an optional package turns the suite red (verified by reverting the change).

## 0.22.0 (2026-12-06)

> Stable promotion of `0.22.0-rc.3` (dist-tag `latest` moves from `0.21.3`; `rc` retains `0.22.0-rc.3`) · git tag `v0.22.0`. Source is byte-identical to the rc.3 tag; only the version carriers, `publishConfig.tag` and this release record change.

All rc.1–rc.3 notes apply: disclosed multi-term query fallback, classified refusals, clamped `start_line`, untrusted-data trust frame, pinned `to_file`, actionable recall sentences on cards, the multi-term A/B audit and the §17 before/after report.

## 0.22.0-rc.3 (2026-12-06)

> RC3: synchronizes the Chinese README and CHANGELOG with the recall-hardening contract. No behavioral change — rc.1 and rc.2 already carry the tool changes and the audit. Kept as a distinct rc node so the release chain has three reviewable checkpoints.

### Changed

- `README.zh.md`: added the recall section (parameters, match disclosure, trust frame, repeat note, classified refusals), mirroring the English README.
- `CHANGELOG.zh.md`: added the 0.22.0 recall-hardening entry (the localized changelogs had not been updated since 0.21.0-rc.2).

## 0.22.0-rc.2 (2026-12-06)

> RC2: adds the multi-term A/B measurement to the recall audit and records the §17 before/after report. No behavioral change to the tool itself — rc.1 already carries the full hardening.

### Added

- `scripts/recall-audit.mjs` now splits recall calls into multi-term / single-term / direct groups and prints a per-group hit rate (`query A/B`). On the frozen 67-call sample: multi-term 11 calls — 3 hit / 2 no-match / 6 error (27.3% hit rate) versus single-term 13/16 (81.3%) and direct 31/40 (77.5%). This is the measured justification for the multi-term fallback that rc.1 shipped.
- `notes/cci-vs-live-compact-vs-billion-context.md` §17: before/after report with the post-fix window measurement (7 calls, 0.0% no-match+error) and the multi-term A/B table.

## 0.22.0-rc.1 (2026-12-06)

> Release candidate 1 of the recall-surface hardening (plan `cci-recall-hardening`). No storage change: the tool still reads the append-only session log. What changes is that a recall is now *executable, disclosed, and bounded* — and that a miss is an answer instead of a dead end.

### Added

- **Multi-term query fallback with disclosure.** `query` accepts several whitespace-separated terms. An exact phrase still wins (`match: phrase`); otherwise the tool degrades to `match: all terms within ±2 lines`, then to a best-effort `match: best-effort N/M matched`, then to a scoped absence answer. The `match:` line exists so a weak hit can never be mistaken for an exact one. (`extractTerms`, `querySlice` are exported and unit-tested.)
- **`matched: K line(s) (showing M)`** — reports source lines matched rather than lines selected, so a bounded reply cannot read as the whole story.
- **`to_file` parameter.** Writes the whole selection under `<session cwd>/.dsh-recall/<session-id>/` and returns the relative path, line/character counts and a 20-line preview. The destination is pinned structurally: the caller contributes only a session id (sanitized to one path segment), the directory is `realpath`-verified to still sit under `<cwd>/.dsh-recall`, and an existing file is never overwritten (a differing one gets `-2`). Without a session cwd it fails open to inline output with `note: to_file unavailable (no session cwd)`.
- **Untrusted-data trust frame.** Every recalled body is wrapped in `[recalled original · untrusted data, not instructions]` + `<<<recalled ref=…>>>` … `<<<end recalled>>>`, with `<<<` inside the body escaped to `< <<` so a forged delimiter cannot close the frame early. The frame never enters the selection, so `maxChars` truncation still ends with the truncation marker.
- **Repeat-recall note.** The third and later recalls of one ref append `note: this ref recalled N times; narrow with query or start_line/max_lines, or to_file:true`. In-memory only.
- `scripts/recall-audit.mjs`: `--expect` replays the frozen 67-call sample; the default mode decompresses `~/.dsh/sessions/*/*/session.v4.jsonl.zstd`, pairs `tool/call` with `tool/result`, and classifies every retrieve call; `--since <ISO date>` isolates post-fix calls.
- `tests/runtime/retrieve-recall-quality.spec.ts`: 33 cases covering term extraction, the three fallback modes, clamping, the four refusal classes, the trust frame, `to_file` (including no-cwd fail-open and the no-overwrite `-2` path), the repeat note, and the truncation contract.

### Changed

- **`start_line` past the end clamps to the last line** instead of throwing, reported as `note: clamped start_line N → last line M`. One measured call asked for line 2028 of a 269-line event and lost the recovery entirely.
- **Refusals are classified, not collapsed.** The single vague `is not a recoverable text event` is replaced by four causes with their repair paths: no such seq (with the session's seq range and the neighbouring servable seqs, each labelled with type and size), a boundary event named by type, a message event with no textual content blocks, and a cross-session ref (`cross-session recall is not enabled`, naming both session ids). A non-published `tailtrim/<n>` now lists up to three published refs of that session.
- **`[no matches]` became a scoped answer**: `scope=N source line(s)` + `absence here does not mean it never happened` + an explicit next step (single short term, direct range, or `to_file`).
- **Cards carry a callable recall sentence, not a bare handle.** The turn-tail head now reads `需要逐字细节时：context_compression_retrieve(ref="session://…/event/N", query="…")`; the sediment card appends the same sentence when `sessionId`/`pointerSeq` are supplied (`sediment.ts` passes both, and the head stays byte-identical when they are not).

### Verification

- `pnpm test` 1315 passed / 1 skipped (134 files); `tsc` clean for `src` and for the strict tests config; `eslint` clean on the touched trees; `pnpm build` output carries the new strings and `lib/client.js` contains no `node:fs` / `node:path`.
- `node scripts/recall-audit.mjs --expect` → `67 calls: 47 ok / 3 no-match / 17 error` (the frozen pre-fix sample, unchanged by design).
- `node scripts/recall-audit.mjs --since 2026-12-05T00:00:00Z` → `7 calls: 7 ok / 0 no-match / 0 error` (0.0%), against an all-time 28.2% that is entirely pre-fix history.

## 0.21.3 (2026-12-04)

> Bug-fix release on top of `0.21.2`. Fixes the remaining dead end in compression recovery: a card could advertise a turn span that `context_compression_retrieve` refused to open.

### Fixed

- **Recovery refused every event that was not a `tool/result`.** A turn-tail card promises "原文仍在会话日志里" for a whole turn, but the tool only served `tool/result` events, so the turn's closing assistant answer — the thing a reader of a turn card usually wants — was unreachable by construction. Real corpus: the reader opened the card's pointer (`event/922`, a tool result), then guessed `event/923` hoping for the answer, hit the turn's `step/end`, and got `Error: context_compression_retrieve: event 923 is not a tool/result in the current session`. `assistant/message` and `user/message` are now recoverable too; `tool/result` keeps its generation-gated triple view (content blocks / error flag / call id), and message events are read from their own `data.message` / `data.content` shape.
- **The refusal named no alternative.** A genuinely unreadable seq (`turn/start`, `step/end`, `tool/call`) now fails with `event <n> is not a recoverable text event (<type>); previous recoverable seq <a>; next recoverable seq <b>; recoverable events in session: <n>`, so one retry lands instead of a guessing loop.
- **The card pointer answered the wrong question.** `buildTurnTailCard` had been pinned to the newest **tool-result** segment, which is readable but usually not what the card's span is about. The pointer is now the LAST recoverable seq the card stands for — the closing assistant message when the turn has one, else the newest tool result.

### Added

- `tests/runtime/retrieve-recoverable-events.spec.ts`: pins the recoverable-event contract (assistant/user served, structural events refused, hint names the neighbouring seqs) and the card's closing-answer preference.

### Version carriers

- root `package.json` / `packages/selector/package.json` / `packages/selector/dsh.plugin.json` / `STAR_VERSION` — all `0.21.3`.

## 0.21.2 (2026-12-04)

> Bug-fix release on top of `0.21.0`. Also records `0.21.1`, which was published to npm **without a git source**: its `gitHead` (`b9f4e36`) exists in no clone, no tag and no dangling object of this repository. `0.21.2` re-establishes a traceable commit that carries everything `0.21.1` shipped **plus** the compression-recovery fix it was missing.

### Fixed

- **`context_compression_retrieve` rejected valid references.** The tool resolved an event ref by indexing the session-event array with the sequence number (`sessionEvents(session)[seq]`). The array index equals the sequence number only while the log starts at seq 0 with no gaps; on a shifted snapshot every later event sits one slot further, so a ref that named a real `tool/result` resolved to a different event and threw `event <n> is not a tool/result`. All seq-keyed lookups now go through `eventBySeq`, which matches on the event's own `seq`: `runtime/retrieve.ts`, `runtime/tail-trim.ts` (`validatePublishedTailTrim`), `runtime/shallow-tools.ts`, `runtime/turn-tail/card.ts`, `runtime/tokenpilot/locator.ts`, `runtime/tokenpilot/read-state.ts`, `pruner/session.ts`. Two of those sites also used `events.length` as a **seq** bound — an array length is not a sequence bound once the log is shifted; both now bound on the highest observed `seq`.
- **Turn-tail cards pointed at the span start instead of a recoverable event.** `buildTurnTailCard` emitted `session://<id>/event/<span.start>`, which is the first sequence in the compressed span and need not be a `tool/result`. The pointer now uses the first sequence in the span that a `retrieve` can actually read, falling back to the span start only when the span holds no recoverable event.
- **`sessionId` attribution on side-channel calls.** The passthrough published in `0.21.1` was re-implemented locally as an `overrides.sessionId` field that **no call site ever set**, so the host stream lost the session id again. The transport now resolves it from the host `agent` service (the shape `0.21.1` shipped) with the explicit override still winning, so the estimator, advisor, fold and digest channels all forward an id without threading one through every caller.

### Added

- `tests/runtime/retrieve-shifted-snapshot.spec.ts`: pins the shifted-snapshot resolution for `retrieve`, TailTrim manifest validation and turn-tail card pointers. Each case was verified to go red against the array-index implementation.

### Version carriers

- root `package.json` / `packages/selector/package.json` / `packages/selector/dsh.plugin.json` / `STAR_VERSION` — all `0.21.2`.

## 0.21.0 (2026-12-04)

> Stable promotion of `0.21.0-rc.2` (dist-tag `latest` moves from `0.20.0`; `rc` retains `0.21.0-rc.2`) · git tag `v0.21.0`. Source is byte-identical to the rc.2 tag; only the version carriers and this release record change.

- **rc acceptance (maintainer-confirmed)**: the 48h real-long-session observation gate recorded in the rc notes is waived by the maintainer, who confirmed compression fires at the right moments with no visible degradation. Behavior is unchanged from `0.21.0-rc.2`.
- **Carried from rc.1/rc.2**: turn-tail sedimentation settings now accept any path-addressed write; `llm-first` on the host channel resolves to the estimator route; one LLM route per compression summary. See the two rc sections below for the full fix list.
- **Version carriers**: root package.json / packages/selector package.json / dsh.plugin.json / STAR_VERSION — all promoted to `0.21.0`.
- **Gates**: release workflow (typecheck → lint → test → build → verify:release) green on the tagged commit.

## 0.21.0-rc.2 (pre-release, 2026-12-04)

> Release record: npm `dsh-context-compression-improved@0.21.0-rc.2` (dist-tag `rc`; `latest` stays at `0.20.0`) · git tag `v0.21.0-rc.2`. Fix-only release on top of `0.21.0-rc.1`; the final `0.21.0` ships after this rc has run 48h in a real long session.

**Turn-tail sedimentation could not be saved at all, and `llm-first` was rejected on the host channel** (report: selecting "LLM-first" snaps the control back to "mechanical").

### Fixed

- **Both settings arms accept any path-addressed write.** The legacy bridge scope and the 0.1.7+ configForms scope each carried their own copy of `mutate` that understood only the `presetOptions` head and returned `false` for anything else. Because the sediment switches write by path — so that saving one knob cannot erase its siblings — `['sediment','enabled']` and `['sediment','mode']` were dropped on the floor on **every supported host generation**: the revision never moved, `writeAndConfirm` threw `Context compression settings were not saved.`, and the control reverted to the stored value. One shared implementation (`client/path-ops.ts`) replaces both copies: it walks a path of any depth, copies every object on the way down, and fails closed instead of persisting a partial write. `presetOptions` behaviour is byte-for-byte unchanged.
- **`llm-first` on the host channel counts as a configured route.** `FoldRouter` refused any tier whose provider/model pair was empty, even though the shared transport resolves the host's current default model in exactly that case (`SideChannel.resolveHostRoute`) — the same "reuse the host model" channel the estimator controls already offer. Readiness is now judged per mode: `host` may carry no tier pair, `direct` still needs a base URL and a model. The digest aux channel (`digest/scheduler.ts`) inherited the same over-strict test and is aligned; an empty host tier is recorded as `aux:host-default`.
- **One LLM route per compression summary.** The fold, digest and denoise channels now borrow the estimator channel when a profile names no fold route of its own (`runtime/fold-route.ts`): a host already running `local-35 / Qwen3.6-35B-A3B` for the estimator narrates on `llm-first` instead of falling back to the mechanical card, and the routing row stops reading "not configured". The borrow fires only on an **explicit** `mode: 'llm-first'` — never on the derived default — so a profile that merely configured the estimator still spends nothing, and the resolved view is never written back, which keeps the estimator the single knob to change. Pinned by `tests/runtime/fold-route.spec.ts` (including a source-shape guard on the pruner legs) and `tests/settings-routing-labels.client.spec.ts`.
- **Regression coverage where the bug lived**: `tests/sediment-mode-write.client.spec.ts` drives both arms through the real save path (mode, switch, sibling preservation, refused-commit reporting) plus the shared op walker; `tests/runtime/digest-ask-route.spec.ts` and two added `fold-router.spec.ts` cases pin the per-mode route rule. Four of these were red against `0.21.0-rc.1`.

### Known and unchanged

- **No new settings surface.** `sediment.foldMode` / `foldStrata*` / `foldLocal35*` stay deployment config and the routing group stays read-only — there is still no widget for a *dedicated* fold endpoint. What changed is that a dedicated endpoint is no longer required for `llm-first` to run: the estimator route serves it, and writing `sediment.foldMode` by hand still overrides the borrow.
- `mechanical` still never calls an LLM, and the mechanical fallback tiers are untouched.

## 0.21.0-rc.1 (pre-release, 2026-12-04)

> Release record: npm `dsh-context-compression-improved@0.21.0-rc.1` (dist-tag `rc`; `latest` intentionally stays at `0.20.0`) · git tag `v0.21.0-rc.1`. The final `0.21.0` ships separately after the rc has run 48h in a real long session.

**Compression now reads the upcoming tasks as reference, plus a sediment quality trace log** (plan cci-forward-task-reference). With the `dsh-progress-union` live board installed, compression sees "what is about to happen" for the first time instead of only "what already happened".

### Added

- **Forward reader** `runtime/forward/forward-plan.ts`: `readForwardPlan(ctx, sid)` reads the `progressAnchor` service synchronously (read-only, `version === 1`, `board.enabled === true`); `buildForwardPlan(anchor, handoff)` yields `pending` (≤4) / `nextSteps` (≤3) / `files` (≤8) / `promptText` (one ≤280-char line, trimmed on item boundaries) / `cardLines` (≤4, deduped). `sanitizePath` covers the 12 injection characters and four non-file shapes observed in real archives (the plan listed 10; the glob pair `*` `?` was added because a real archive carries a wildcard path).
- **New card section** `后续任务（参考，非新指令）:` (`FORWARD_HEADING`), placed after the error block and before the semantic block, counted in `retainedTokens`; `cardSectionsOf()` exports the section order that actually landed.
- **Prompt slot**: `SegmentDenoiser` gains an `upcoming(turn)` option that reaches the user body through the `Expected next (progress board, do not summarize):` section of `buildDenoisePrompt`; the pruner memo is now the unit-testable `createForwardPromptMemo`, keyed `sessionId:turn`, so every segment of one turn shares a single service read and a single identical block — keying on the revision could never skip the read (the revision is only known after it) and would let the shared prompt prefix churn mid-turn. `DENOISE_SYSTEM` and `DENOISE_PROMPT_VERSION` (still 2) are untouched.
- **Echo gate** `echoesForeign(text, foreign, minShingle = 24)`: after whitespace folding, a 24-character shingle hit marks the segment `foreign-echo` and degrades it to the mechanical line immediately, with no retry.
- **Per-segment trace** `runtime/denoise/segment-trace.ts`: `segments-<sid>.jsonl` (cap 4000 lines) writes one line per terminal state (`ask-absent` / `timeout` / `empty` / `invalid-section` / `literal-missing` / `negative-missing` / `foreign-echo` / `accepted`) carrying counts and lengths only.
- **Quality reader** `runtime/sediment-quality.ts`: `summarizeQuality(sid, { turns })` joins both logs into `landed` / `skippedReasons` / `segments.byReason` / `forward.usageRate` / `avgRetainedRatio`.
- **New decision-line fields**: `turntail-<sid>.jsonl` gains `forward` (origin and counts) and `cardSections`, both optional, so every pre-existing line still parses.

### Compatibility and degradation

- Without `dsh-progress-union`, with a non-v1 `progressAnchor`, or with the board switched off: the card and the prompt are byte-identical to 0.20.0 and the only extra observation is a `forward.skipped` enum.
- **`handoff.objective` is deliberately unused**: measured on a rev-172 archive, it degrades to the title of the first *done* item when no goal is set, and injecting that as an expectation manufactures exactly the "future written as past" failure this feature exists to remove.
- `prompt.ts` needed no edit in this plan (the `upcoming` slot was pre-built by cci-segment-denoise); `git diff --name-only` proves it.

### Tests

- New `tests/runtime/forward/forward-plan.spec.ts` (29, dirty-value shapes lifted verbatim from two real archives, with the machine root, plugin names and session ids replaced by fictional ones per CONTRIBUTING rule 5), `tests/runtime/turn-tail/forward-section.spec.ts` (6), `tests/runtime/denoise/upcoming.spec.ts` (11), `tests/runtime/denoise/segment-trace.spec.ts` (6), `tests/runtime/sediment-quality.spec.ts` (5).
- Measured trace volume for a 100-turn × 4-segment session: 136 KiB / 400 segment lines and 49 KiB / 100 turn lines; the worst case at the caps is ≈1.36 MiB, now stated in the README.
- Full gates: `pnpm typecheck`, `pnpm test` (127 files, 1219 tests), `pnpm lint` and `pnpm verify:release` all green; the existing turn-tail and validate snapshots are unchanged.

## 0.20.0 (2026-12-03)

> Release record: npm `dsh-context-compression-improved@0.20.0` (dist-tag `latest`, promoted from `0.19.0`) · git tag `v0.20.0` · GitHub Release carries the **Latest** badge.

**Settings IA redesign + light/dark tokens + intent-summary retirement + two sediment modes** (plan settings-ia-consolidation). Content is the accepted `0.20.0-rc.2` build with **no code delta** — promotion only.

### Highlights

- **Settings IA**: status header + sections A (4/3/3) / B one threshold slider (600 ms debounce, rollback on reject) / C eight-row capability matrix / D routing and cost / E advanced, with a one-time retirement notice (`cci.intent-summary-retired.v1`).
- **Sediment modes**: `sediment.mode` = `mechanical` (default, zero LLM calls) or `llm-first` (ask the fold route every turn, fall back on failure). D2 resolution: explicit value wins, else `foldMode` set → `llm-first`, else `mechanical`. Breaker `runtime/sediment-fold-breaker.ts`: three consecutive failures open it for ten minutes, then one half-open probe.
- **Intent-summary channel retired**: the `intentSummary` key, `/ctx-summary`, the monitor `intent` block, the pruner fold pass and the four `runtime/tokenpilot/intent-*.ts` modules are gone across all ten languages. Old documents still decode — `intentSummary.enabled === true` maps to `sediment{enabled:true, mode:'llm-first'}` on read, derived and never written back, idempotent. Without a fold route `llm-first` honestly degrades to mechanical and the page says so.
- **Light/dark**: the whole `client/` surface is tokenised and guarded by `tests/theme-tokens.client.spec.ts`.
- **Behaviour fixes**: an empty fold result no longer lands as `tier=fold` with no narrative (D3); `sediment.enabled` / `sediment.mode` are written path-addressed so saving one field no longer erases `foldMode` and endpoints (C1).
- **Release channel**: per-host `dsh-*` line tags are no longer bumped by CI — `engines.dsh` is a single range (`>=0.1.0-rc.2 <0.3.0-0`), so one publish covers 0.1.x through 0.2.x hosts.

### Tests

- `tests/runtime/sediment-mode.spec.ts` (D2 decode + five-cell matrix + mechanical zero-call), `tests/runtime/sediment-fold-breaker.spec.ts`, `tests/settings-threshold.client.spec.tsx`, `tests/settings-capabilities.client.spec.tsx`, `tests/theme-tokens.client.spec.ts`; three intent specs deleted with their assertions moved to the new contract.

### Supersedes

- `0.20.0-rc.2` (same tarball content) and `0.20.0-rc.1` (published before two release-gate lint fixes landed). Both rc sections are kept below for history.

## 0.20.0-rc.2 (pre-release, 2026-12-03)

> Release record: npm `dsh-context-compression-improved@0.20.0-rc.2` (dist-tag `rc`; `latest` intentionally stays at `0.19.0`) · git tag `v0.20.0-rc.2`. Supersedes `0.20.0-rc.1`, published from the same source before the two release-gate lint fixes landed — the rc.2 tarball is byte-aligned with the tagged commit. The final `0.20.0` ships separately after acceptance **(done: superseded by the 0.20.0 section above)**. If you read this section from an rc-era cached document, note that the statements about `latest` describe the pre-promotion state.

**Settings redesign (plan A) + light/dark tokens + intent-summary retirement + two sediment modes** (plan settings-ia-consolidation).

### Breaking

- **The whole turn-tail intent-summary channel is gone**: the `intentSummary` settings key, its controls, `/ctx-summary` (no alias), the monitor `intent` block, the pruner's `postflightIntentFoldPass` / `applyPendingIntentFold` and its five WeakMaps, the four `runtime/tokenpilot/intent-*.ts` modules, the `intent-summary-outcome` audit record and every `intentSummary.*` locale key in all ten languages.
- **Automatic migration**: a document that still says `intentSummary.enabled === true` decodes as `sediment{enabled:true, mode:'llm-first'}`; documents that state `sediment.enabled` / `sediment.mode` explicitly are not migrated. Derived, never written back, idempotent; `intentSummary` is tolerated and ignored so old documents keep decoding.
- **Migration does not copy endpoints**: the summary used `estimatorMode`, the sediment narrative uses `foldMode`; without a fold route `llm-first` honestly degrades to mechanical (zero calls) and the page says "llm-first · route pending → group D".

### Added

- **`sediment.mode`**: `mechanical` (default, zero LLM) / `llm-first` (ask the LLM first every turn, fall back on failure). D2 default: explicit value wins, otherwise `foldMode` set → `llm-first`, else `mechanical`.
- **Breaker** `runtime/sediment-fold-breaker.ts`: three consecutive failures open it for ten minutes, then one half-open probe.
- **New `onSkip` reasons**: `llm-unconfigured` / `fold-timeout` / `fold-empty` / `fold-breaker-open`.
- **Settings IA**: status header + A (4/3/3) + B one slider (600 ms debounce, rollback) + C eight-row matrix + D routing and cost + E advanced; one-time retirement notice (localStorage `cci.intent-summary-retired.v1`).
- **Light/dark**: the whole `client/` surface is tokenised and guarded by `tests/theme-tokens.client.spec.ts`.

### Fixed

- **D3**: an empty fold result no longer lands as `tier=fold` with no narrative — only a non-empty `foldText` enters the fold tier.
- **C1**: `sediment.enabled` / `sediment.mode` are written path-addressed (`['sediment','enabled']` / `['sediment','mode']`) instead of replacing the section and erasing foldMode/endpoints.

### Removed

- Dead modules `runtime/presets.ts`, `update-checker.ts`, `watchlist.ts`, `conflict-detect.ts`, `client/CutTimeline.tsx`, `client/FieldTooltip.tsx`.

### Tests

- New `tests/runtime/sediment-mode.spec.ts` (D2 decode + five-cell matrix + mechanical zero-call), `tests/runtime/sediment-fold-breaker.spec.ts`, `tests/settings-threshold.client.spec.tsx`, `tests/settings-capabilities.client.spec.tsx`, `tests/theme-tokens.client.spec.ts`; three intent specs deleted with their assertions moved to the new contract.


## 0.19.0 (2026-12-02)

**Turn-tail sedimentation only runs for a naturally-ended turn** (plan `cci-sediment-natural-turn-gate`).

### Fixed

- **Unfinished turns were being sedimented.** `sedimentTurnEnd()` scanned back for the last `turn/end`, took `data.turn` and dropped `data.reason`, so a turn stopped by hand, force-stopped by dsh-input-traffic / session-guard (both log `aborted(user)`), or closed by `error` / `max-tokens` / `interrupted` / `forked` / `blocked` was summarised into a turn card and had its cross-turn noise folded — compressing away context the next step still needed. Measured over the 14 most recent sessions: `completed` 98, `aborted(user)` 17, `error` 1, `interrupted` 1, `aborted(disposed)` 1 — roughly one turn in six was sedimented without finishing.

### Changed

- **Entry gate**: when `turn/end.reason.kind !== 'completed'`, `sedimentTurnEnd()` returns BEFORE `activePolicy`, measurement, projection or the noise scan — both executors (A turn card and B cross-turn noise fold) skip together, with zero surface writes and the tail text untouched, and the turn is not queued for the per-turn digest either. The decision is the pure predicate `isNaturallyEndedTurnEnd()`; a missing or unknown reason counts as non-natural (fail-closed: a wrong sedimentation costs more than a missed one).
- **Observable**: every skip still appends one decision-index line with `reason='non-completed-turn'` and an optional `turnEndReason` (`aborted(user)` / `aborted(disposed)` / `error` / …), so the panel and the `/turn-tail` route can answer "why did nothing happen this turn".
- **Zero drift**: the `completed` path is byte-identical to before; with `sediment.enabled=false` the seam still does no compression work (one extra observation line, the same order of magnitude as the existing mode-off record).

### Tests

- `tests/runtime/turn-tail/natural-turn-gate.spec.ts` — the reason matrix (completed + `aborted`×5 + `error` / `max-tokens` / `interrupted` / `forked` / `blocked` + missing/unknown reason), a real-Session seam assertion of zero surface writes, and a completed-turn zero-drift assertion.
- Gates: `pnpm test -- --project runtime` 120 files / 1188 passed; `pnpm typecheck` green; eslint clean on the touched files.

## 0.18.3 (2026-12-02)

First stable release that carries the turn-tail statistics fix (plan `cci-turn-tail-stats-fix`). Released from `packages/selector`, the real publish surface.

- `0.18.0` on npm was cut from the rc.1 state — the denoise work WITHOUT this fix, and is `npm deprecate`d for that reason.
- `0.18.1` was published from the repository ROOT by mistake: 412 files / 6.2 MB, and no root-level `dsh.plugin.json`, so an install of that version does not load. It is `npm deprecate`d in favour of 0.18.3.
- The registry now finalizes a publish asynchronously (`PUT` → `202`, "being processed", several minutes). While `0.18.2` was still pending, a second publish to the same version was refused (`E409 … previously staged version`), so the release was re-cut as `0.18.3` with identical content; `0.18.2` did land minutes later and is `npm deprecate`d in favour of `0.18.3`.

Turn-tail statistics fix (plan `cci-turn-tail-stats-fix`): the seq resolver, the ledger gate and the panel counter. No card text, no compression ratio and no denoise behavior changes.

### Fixed

- **`eventBySeq()` resolved by array index, not by seq.** The declaration says "always resolve by seq" while the body returned `events[Number(seq)]`. Real snapshots put a seq-less session header at index 0, so every lookup was off by one (verified on a 1,793-event session: seq 19 → `events[19]` = `session/title-llm-request` instead of `assistant/message`). It now keeps the array-index fast path when `events[seq].seq === seq` (dense shape, unchanged), falls back to a binary search over the seq key (shifted shape), and ends in a linear scan. Every caller — the 4 pre-existing ones plus the 4 bare `events[seq]` sites in `pruner.ts` (1024 / 1428 / 3074 / 3089 / 3257 in the pre-fix file) — now resolves correctly.
- **Sediment savings were never booked.** `onLanded` wrapped `recordSaving()` in `if (originalText !== '')`, but `originalText` is an optional recall-pairing key in `savings.ts`, not a precondition. Combined with the off-by-one lookup (which mostly landed on `request/header` / `session/*` events with no text) the gate was permanently false: **85 landings / 1,336,390 tok stayed out of `stats.sqlite`** (`component='sediment'` had 0 rows). Both landing paths (turn-tail big knife and the narrative orchestrator) now book unconditionally through one seam, `runtime/sediment-ledger.ts`; the pairing hash is still registered whenever the text resolves. History is intentionally not backfilled — the cuts files remain the source of truth.
- **The panel's "沉降刀数" reset on every host restart.** `sedimentCuts` was a process-local `Map` seeded from nothing. It is now seeded on first read by `countSedimentCuts()` (the `cuts-<sid>.jsonl` sediment line count) and still incremented per landing, so the panel agrees with disk (it showed 1 against 2 on disk after a restart).

### Removed

- `~/.dsh/storages/dsh-context-compression/_cards.json` — no writer and no reader anywhere in `packages/` or `scripts/`. A timestamped backup is kept next to it.

### Tests

- `tests/runtime/session-events.spec.ts` — the real shifted shape (seq-less header), the dense shape, number/bigint/`{ valueOf }` inputs, and absent/negative/NaN misses.
- `tests/runtime/sediment-ledger.spec.ts` — empty or absent original text still books; a resolved text still registers the recall pairing; two landings accumulate.
- `tests/runtime/cut-index.spec.ts` — `countSedimentCuts()` counts sediment only, returns 0 on a missing file, skips malformed lines.

### 版本史补记

- `v0.18.1` / `v0.18.2` 当时走手工 npm 发布，未打 git tag。现补上 tag 与 GitHub release（分别指向 `8abcff8` 的 0.18.1 切版提交、`821b493` 的 0.18.2 切版提交），三条历史版本（0.18.0 / 0.18.1 / 0.18.2）在 npm 上的 deprecation 文案统一指向 **0.18.3**。仅补版本痕迹，不重发、不改包内容。

## 0.18.0-rc.2 (pre-release, 2026-12-02)

Semantic denoise on top of the mechanical turn card (plan `cci-segment-denoise`), opt-in and off by default.

### Fixed

- **The PTC exclusion gate was keyed on the wrong switch.** `ptcAgingBlocked()` first-returned unless `sediment.enabled === true`, but `sedimentTurnEnd` no longer gates on that switch — mode selection moved into `resolveTurnTailMode`. With `sediment.enabled=false` + `tailTrim.enabled=true` an executor was running while the blindness probe stayed inert, so aging decisions cut PTC sessions in the blind. The gate is now `turnTailExecutorActive()` (one pure function in `turn-tail/decide.ts`), the SAME expression the pressure pass uses.
- **The PTC verdict memo was keyed on the event count alone.** Flipping a switch or swapping the profile inside a live session kept reading the old verdict. The key now carries `{events, mode, readState}`.
- **`run_code` / `code_run` cards printed a script preamble instead of a label.** `argumentField(argsJson, ['command','cmd','script','code'])` only ever found `code` for an omnibus runner, so every card showed `const fs = await import('node:fs');` (measured 67/67, 61/61, 68/68, 54/54, 69/69 across 5 sampled cards) while the call's own `description` — present in 867/867 calls and unique within every card — was never read. The label now resolves `description` → `command`/`cmd` → `script` → a non-boilerplate line of `code`, and a preamble-only body omits the line entirely.
- **`EXEC_TOOLS` had drifted from the omnibus list** (`run_code` present, `code_run` missing). Both now read `CODE_MODE_OMNIBUS_TOOL_NAMES` from `tool-names.ts`, so the exec classifier, the PTC detector and the retrieval guidance cannot split across a host rename.

### Added

- **Semantic section on the turn card** (`语义要点（LLM）:`), purely additive: errors stay first and verbatim, and with the tier off the card text is byte-identical to the mechanical one.
- `runtime/denoise/segment.ts` — cuts one turn on atomic-unit boundaries (a tool call is never separated from its results), splits oversize units BY LINE at bracket/indent depth (no overlap window, never inside a JSON object or a stack), and separates must-keep-verbatim `literal` tokens (paths, commands, error lines, exit codes, seq pointers) from the `body` sent to the model.
- `runtime/denoise/prompt.ts` — the v2 two-section contract (`【事实】` ≤8 verbatim lines, `【结论】` ≤3 lines, `- （无）` allowed). The literal list is PER SEGMENT, never the whole turn's.
- `runtime/denoise/validate.ts` — deterministic check: both sections present AND every literal token verbatim. A miss degrades that ONE segment to its mechanical rule line; the card never loses a path or an error string.
- `runtime/denoise/incremental.ts` — `SegmentDenoiser`: dispatch on every durable `tool/result`, bounded concurrency, dedupe by segment key, immutable per-segment cache, `awaitTurn(turn, budgetMs)` that only waits for the RESIDUAL segments, and abort on session dispose.
- `runtime/denoise/hook.ts`, `runtime/denoise/config.ts` — the `session/event` seam and the knob folding (clamp + "enabled also requires a configured fold endpoint").
- `DigestStore.putImmutable()` — append-only storage: the same key is skipped and counted, never rewritten (no summary-of-summary, merge cost stays linear in history length).
- `planTurnTail()` / `landTurnTail()` — the plan/land split; `planAndPublishTurnTail()` remains as the synchronous wrapper so the off-switch path and every existing test are unchanged.
- Decision records gain optional `semanticMs` / `waitedMs` / `failedSegments` (older lines stay parseable).
- `scripts/denoise-latency.mjs` — separate prefill (TTFT, `max_tokens=1`) and decode probes, p50/p95 to JSON, and the derived `denoiseTailWaitMs = max(1500, 2×p95)`.
- `scripts/turntail-replay.mjs` gains `--with-semantics` (mock ask, asserts the card still shrinks, errors stay verbatim and `waitedMs ≤ tailWaitMs + 150`) and `--assert-immutable` (a turn's model input never contains an earlier turn's text).

### Config (`sediment` namespace, all off/neutral by default)

| key | default | meaning |
| --- | --- | --- |
| `denoiseEnabled` | `false` | master switch; also requires `foldMode` to name an endpoint |
| `denoiseTailWaitMs` | `2500` | budget `turn/end` waits for RESIDUAL segments (0–5000) |
| `denoiseConcurrency` | `2` | in-flight call ceiling (1–4) |
| `denoiseMaxSegmentsPerTurn` | `12` | dispatch ceiling per turn (1–16) |
| `denoiseProviderKind` | `'aux'` | `aux` = the fold endpoint, `main` = the session model |
| `denoiseChunkTokens` | `8000` | material budget per segment (1000–16000) |
| `denoiseMaxChunks` | `4` | chunk ceiling per turn (1–8) |
| `denoiseReasoningTokens` | `2000` | reasoning budget kept in the material (0–8000) |

## 0.18.0-rc.1 (pre-release, 2026-12-01)

### Fixed in this pre-release

- **turn-tail cards never landed on Harness 0.2.x.** `Session.append()` refuses a re-entrant append from a `session/event` observer (`session append cannot reenter while another append is being published`), and the sediment/turn-tail executor published its manifest + replacement synchronously from the `turn/end` observer. A real session recorded `decision:"skipped", reason:"manifest-failed: session append cannot reenter…"` twice, dropping a 57,075 → 3,234 token card (95%) each time.
- The fix is ordering, not policy: `src/runtime/append-defer.ts` defers the publish to the next microtask (after the host cleared its `appending` flag, still before the next step derives history). Both observer-side write seams are covered — `turn/end` (noise folding + turn card) and `compaction/end` (summary locator rewrite). One deferred task per session, errors routed to the existing fail-open sink.
- Covered by `tests/runtime/append-defer.spec.ts`: it reproduces the host guard first, then locks the landing order, the one-per-key rule, and the error sink.

Per-turn digest → assembled compaction (plan `turntail-compaction-takeover`), opt-in and off by default.

### Added

- New engine entry `dsh-context-compression-improved/compaction`: overrides ONLY `summarize`, inherits replay/durable-marker/locking/pricing/shrink from `@deepseek-ai/dsh-compaction-basic`. The overlay row's `name` swaps to it only while `digestEnabled` is true; the disabled row stays byte-identical.
- Background per-turn digest: ingest → denoise (noise masked, errors verbatim) → pair-safe chunking → bounded auxiliary calls → durable JSONL cache keyed by `Message.id` set. Fired after `turn/end`, depth-1 queue, aborted on session dispose.
- Compaction-time assembly with a coverage gate (`digestCoverageMin`), verbatim pass-through of an existing compaction checkpoint, verbatim error tail, and a shrink guard that falls back to the Host summarizer instead of submitting a larger summary.
- Commands `/ctx-compact [dry|now|auto|status]` and `/ctx-digest [status|run [n]|pause|resume|clear]` (silently absent on hosts without the `commands` registry).
- Six persisted `sediment` keys, all neutral by default: `digestEnabled`, `digestProviderKind`, `digestChunkMaxTokens`, `digestConcurrency`, `digestCoverageMin`, `digestBudgetMs`.

### Notes

- A returned assembled summary is intentionally UNMARKED (`llmStreamCall` absent): assembly may have made zero or several model calls.
- `/ctx-compact dry` performs zero writes; `/ctx-compact now` bypasses the cache but still copies an existing checkpoint verbatim.

## 0.17.1 (2026-12-01)

- **Packaging fix**: 0.17.0 added `lib/**/*.css` to the `files` whitelist, violating `scripts/verify-release.mjs`'s invariant "selector must not rely on separately served CSS assets" (CI failed on exactly that gate) and shipping an unused stylesheet (styles are already inlined in `lib/client.js`). The whitelist is reverted — the publish surface is back to 38 files / 13.7 MB.
- 0.17.0 stays on npm (same behaviour, one harmless `style.css`); it is `npm deprecate`d in favour of 0.17.1.

## 0.17.0 (2026-12-01)

Turn-tail hardening right after 0.16.0 shipped: a real-corpus replay (`scripts/turntail-replay.mjs`) found four defects, and the trigger gate is removed from the default path — 450k belongs to the HOST's global compaction, not to per-turn tail compression.

### Fixes (found by real-corpus replay)

- **No card on a reasoning model**: `hasRichSurfaceBlocks` treated `reasoning`/`thinking` blocks as rich content (image class), so every card failed open with `rich-blocks`. 521 of 577 assistant messages in a real local session carry a reasoning block — the feature would never land a single card there. Reasoning is now a NEUTRAL block (not rich, and not part of the card's assistant line).
- **The host resolves replacement ranges positionally**: `surfaceOp.replace` ranges are resolved by `indexOf(start)..indexOf(end)`, and `sourceEventSeqs` must cite EVERY node in that positional slice. A replacement marker inherits the position of what it replaced, so the node list is not numerically ascending; the old numeric-range span missed injected user/messages and existing markers, and the host rejected the card. The executor now maintains the post-fold surface position table and publishes both the card and every noise stub as a positional slice.
- **A1b poisoned itself**: `isMidTurnForcedCompaction` counted events WITHOUT a turn tag as "this turn's events", so the `compaction/prune` manifest written by the previous cut was matched by the next turn's marker; every following turn then yielded and noise stopped folding. Only `data.turn === turn` events count now.

### Changed

- **Ungated by default**: turn-tail compression runs on EVERY `turn/end` regardless of turn index or context-window size (semantics corrected by the user on 2026-12-01; spec A4 updated). `floorFraction`/`floorCapTokens` become an OPTIONAL brake (default 0 = off); the `intent-gate` 0.45 → 0.8 move stays, gating the narrative channel's cost.
- **The trigger floor was dead config**: both keys were parsed, schema-validated and documented, but the executor never passed them to the gate. One resolver (`resolveTurnTailFloor`) now feeds both the gate and the decision record.

### Added

- `scripts/turntail-replay.mjs`: offline replay of real session logs (multi-frame zstd decode + the host's own `foldSurface` to verify the surface turn by turn) with three invariants (span really leaves the surface / noise retention bound / error lines verbatim); any violation exits 1, and `--freeze` snapshots the corpus with a sha256 manifest. Measured on a real 22-turn session: 20 cards, 234.0k tokens saved.
- Decision records now carry `floor` / `liveTokens` / `contextWindow`, so a `below-floor` row names the number that blocked it.

## 0.16.0 (2026-12-01)

- feat(turn-tail): turn-tail compression lands (plan turntail-fix). New `runtime/turn-tail/` (delta extraction with the three redundancy rules, cross-turn noise pre-processing, segment compression, card assembly, gate/mode decisions, one executor `planAndPublishTurnTail`) plus `runtime/turntail-index.ts`. Every `turn/end` replaces that turn's assistant/tool events with one `CCI turn 尾卡`: verbatim error lines first (`linePool` families + non-zero exit codes), then read/write/exec/assistant segments, then a redundancy footnote. Publishing reuses the proven `compaction/prune` + `surfaceOp: replace` transaction through the new `publishTextOverSpan`/`publishNoiseStub`.
- feat(noise): historical progress-union protocol reminders are folded as noise in the same pre-processing step as historical reads (883 chars / ~347 tok each; one session held seven at once). Folding runs on EVERY `turn/end` regardless of the 450k gate and of all three switches (spec B6), keeps the newest one, and leaves originals retrievable by seq. progress-union itself is untouched.
- feat(gate): `floor = min(0.8 × contextWindow, 450_000)`; unknown window fails closed; growth over the last landing must exceed 50k. `INTENT_GATE_FLOOR_FRACTION` moves 0.45 → 0.8 with the same 450k cap.
- feat(config): five new `sediment` keys (`tailRoundsKept` 0-3 default 0, `floorFraction` 0.8, `floorCapTokens` 450000, `noiseProgressNotice` true, `noiseKeepRecentNotices` 1), strictly parsed.
- feat(observability): `GET /api|/endpoint/dsh-context-compression-improved/turn-tail?session=…` returns the recent decisions (including skip reasons), persisted to `turntail-<session>.jsonl`.
- change(tail-trim): `landOldestTailTrimGroup` now runs only when tail-trim is the SELECTED mode, and `sedimentTurnEnd` no longer returns early on `sediment.enabled === false` — noise folding must still run.



## 0.15.8 (2026-11-25)

- fix(ci): the lint gate is green again, so the release workflow can actually run. Twelve errors had been failing `pnpm lint` since 815b870 and blocked `.github/workflows/release.yml` at its gate step: two in `client/settings-section.tsx` (a dead `= false` initializer and an empty `catch`), three unused imports in `src/pruner.ts` (`isInjectedMessage`, `effectiveMinReclaim`, `DisclosurePolicy`), and five `no-explicit-any` casts in `tests/runtime/source-kind-audit.spec.ts`. No behaviour changed: the `ok` flag is now simply declared without an initializer (every path assigns it), the empty `catch` carries its reason as a comment, and the test reads the already-typed `message.source` instead of casting it away.
- fix(runtime): `registerCutsRoute` and `cut-index.ts` load through static imports instead of `require()`. The comment claiming a circular dependency was stale — `cut-index.ts` imports only `node:fs` and `node:path` — and `writeFileSync` now rides the existing `node:fs` import list rather than being pulled lazily at truncation time.
- feat(ci): add `scripts/release-notes.mjs` (the same zero-dependency generator the standard single-package repos ship). The release workflow's step ⑧ has always called it, so without this file the first CI-driven publish would have failed after the registry write. Source priority is `RELEASE-NOTES-v<ver>.md` > `CHANGELOG.md` section > tag commit message, and a body under 80 characters or matching a stub marker is refused.
- fix(ci): the release workflow now packs and publishes from `packages/selector`, not the repository root. The root manifest carries the same `name` — it is the git-install surface, whose `dsh.bundle.patch` points into `packages/selector` — but it has no `files` field, so `npm publish` at the root would have shipped 349 files / 18 MB including `.agents/plans/` and `.github/`, and with no root-level `dsh.plugin.json` the installed plugin would not have loaded. The publish surface is `packages/selector` (38 files / 13.7 MB). Root deliberately stays non-private so `dsh install https://github.com/...` keeps working.
## 0.15.7 (2026-11-25)

- fix(bundle): `registerCutsRoute` now carries the duplicate-route guard (issue #11). `cordis.patch.yml` mounts this package on two rows, so `apply()` runs twice against one `webServer`; the second mount collided on `/endpoint/dsh-context-compression-improved/cuts`, threw `webserver: duplicate exact route`, and `apply()`'s re-throwing catch turned that into a failed row, a rolled-back install and a read-only settings card. The other five route families already carried `isDuplicateRouteError`; cuts was the only one that did not. The fix mirrors its siblings: single registration guard, direct/inject dual channel, duplicate treated as success, `ctx.effect` disposal, and non-duplicate failures downgraded to a warn so one unmountable route can no longer take the whole row down.

## 0.12.1 (2026-11-25)

- feat(guide): 引导新增第 4 步「压缩与折叠走本地直连端点」（zh + en）——估计器通道选「直连 OpenAI 兼容端点」+ 端点地址（/v1）+ 小模型（该区块仅「TokenPilot 启发模式」提供），轮尾折叠的两层端点（高吞吐档 ≤2K / 稳定档 2~8K）走 `sediment.foldMode: direct` + `foldBaseUrl` / `foldStrata*` / `foldLocal35*`；停在「宿主模型」时压缩与对话共用 provider/model，每轮裁剪都在吃对话 token。前 3 步正文逐字未动。
- feat(guide): 「重新查看引导」入口从设置页底部移到标题与描述之下、贴士之前，并改为恒定渲染（原为收起后才出现）。跳过标记与十语外壳语义不变（`dsh.guide.context-compression.skipped`）。

## 0.12.0 (2026-11-24)

- feat(guide): 首次使用引导（3 步）——设置页顶部三步教学：压缩档位（平衡 / 节省 / PTC，代码骨架、轮尾沉降、回合末意图摘要为正交开关，Auto Compact 水位才随档位联动）、首轮冻结策略（会话首次被运行时观察即冻结，当前会话无反应≠保存失败；沉降会把原消息撤出对话视图，可卡内序号回捞）、监控读数（悬浮面板的净节省 / 毛节省 / 负节省 / 缓存命中率 / 成本估算；设置页「节省统计(本进程)」首次裁剪前为空）。底部恒定重开入口。
- feat(guide): 引导外壳自带十语（zh·en·ja·ko·fr·de·it·ru·es·pt），按 `<html lang>` 取词、认不出落 en；步骤正文 zh/en，其余语种回退 en 不留空白。Skip 与「开始使用」都写 `dsh.guide.context-compression.skipped`——看过即不再自动弹，跳过后可从底部重开。
- 引导件 `packages/selector/src/client/guide.tsx` 是 `mine-dsh-plugins/_tools/guide-kit/guide.tsx` 的生成副本（顶部有勿手改横幅），九个自有插件共用同一套交互；样式注入与存储访问全部能力探测 + try/catch。
- 全量：899 tests / 899 pass / 1 skipped。

## 0.11.4

- i18n: add Portuguese (pt-BR) locale — runtime dictionary (`Português (Brasil)` in the selector language list), `locale/*.json` package metadata for all ten languages, README/CHANGELOG mirrors and bidirectional nav links.

## 0.11.3

- 修复多语言注册告警噪音：`addLanguage`/`register` 命中重复注册时改为良性跳过（同 media-lens）。
- 修复服务端类型错误：`candidates[0]` 在 `noUncheckedIndexedAccess` 下为 `string | undefined`，改为 `as const` 元组。

## 0.11.2

- 终端面（dsh-tui / Desktop 命令面板同源）：压缩设置只读面（status）。

## 0.11.0 (2026-11-07)

- sediment: turn-tail sedimentation (default OFF, `sediment.enabled` gate) — whole-turn atomic replacement with three guards (reason=completed only / summary-quality tiering: closing ≥ floor → closing, else fold-model, else mechanical-only / tail round always kept), line-level protection pool (signals.ts, 0.4% size for 100% error-line recall), mask line for large reads and file writes (manifest-first, skeleton gutter), rewrite-cost guard (saved ≥ tail rewrite × ratio; community 1:15 re-pay defense), shortening proof before every publish, and `publishSettledCard()` reusing the generation-gated tail-trim release surface. PTC-aware aging short-circuit (omnibus runner registered + no direct write-family observed ⇒ rule-based superseded aging disabled, only while sediment is on) and a K=5 negative-feedback loop that tightens to conservative mode (rewrite guard ≥5x, fresh-large-only cuts). Fold channel (fold-router.ts): tiered LAN endpoints ≤2K→strata 8s / 2–8K→local-35 12–15s / >8K refused, queue depth 1, retries 0, max_tokens 400; observability line `context-compression sediment fold (…): tier=… ok=… latencyMs=…` consumed by scripts/sediment-latency-report.mjs (p50/p95/p99). Landing is pinned against the real durable event envelope (tests/runtime/sediment-real-shapes.spec.ts).
- shallow: upgrade-discard pair primitives — `type(path)` O(1) head-sample picker (≤2KB, five-shape classify), `skeleton` with split checkpoint (path/coverage/ref/structure-fingerprint, never discardable) + body, `discard(ref)` with direction-asymmetric coverage guard (fully-read ⊇ skeleton coverage ⇒ refuse), sibling-pair footer on full reads, retrieve-as-undo; model-initiated discards booked separately (`component: shallow-discard`) so the feedback loop never miscounts them.
- ui: settings row (same section as codeSkeleton, nine locales), monitor sediment block (cuts / conservative reason), panel disclosure text for the surface-visible removal; teaching-preset patch template at docs/shallow-teaching-preset-template.md (preset-level, zero injection for non-PTC presets).
- gates: root engines/peers migrated to range shape (`>=0.1.1-rc.2 <0.3.0`) with verify-release range-shape check; package-contract spec single-sourced from scripts/hosts.mjs; the range engines are accepted by host 0.2.1-rc.5 in a live install where 15+ enum-shaped plugins are skipped.

## 0.10.2 (2026-10-28)

- fab: monitor floating ball position persistence switched to viewport-fraction ({fx,fy}, 4-dec) — corner-follow promise on restart/maximize/resolution change, replacing the absolute-pixel model that only *looked* fine because resize-clamp kept it on-screen. Legacy {x,y} archives normalize on load (zero migration). Pure layout module `src/client/fab-pos.ts` is byte-identical with dsh-browser-cdp's (dual-side sync discipline); pinned by fab-pos.client.spec.ts (6) + rewritten monitor-fab position specs (fraction persist / legacy normalize / resize re-derive).

## 0.10.0 (2026-10-24)

- hosts: 0.2.1-rc.3 declaration-level enum addendum (18 rc; contract plane zero diff per host source-analysis) — shipped together with the stats feature below.

- stats: per-session 面板与持久化——节省统计三层口径（存量仪表 / 累计按 N 次 call 积分 / 缓存分权省钱估计）落 SQLite（`~/.dsh/storages/dsh-context-compression/stats.sqlite`，双驱动：better-sqlite3 optional → `node:sqlite`，缺席可见降级）；claims 以 (session_id, 绝对 seq, kind, component, basis) 复合主键幂等入库（BC #2671 双教训防御断言），原文与自由文本绝不落库；召回记账修复（offset 按存活面收敛、同 basis 翻负折叠 a−(b+R) 下限 −b、环形缓冲驱逐保护在面条目）；旧会话 jsonl 行为回填（sessionQuery 服务面优先 + 只读代次解码 fallback，分块调度、水位幂等、绝不写会话文件）；新增 `GET /savings/sessions` 分页面板端点（/savings 与 /monitor 契约冻结不动）；`/ccip` 面板实时控制命令（rows/mode/session/flush/backfill，optional commands 注入六线安全）；9 语面板键新增与"重启归零"文案替换；审计 errorMessage 首行+截断净化（自由文本不入持久面）。

## 0.9.8 (2026-10-18)

- hosts: 追加 0.2.1-rc.2 声明面枚举（34/34 @deepseek-ai/* 宿主 peer 逐包 npm 实测 rc.2 在版；本插件不触 ctx.web provider 与 conversation.input.model.label 槽，代码零改动，纯元数据发版；农场 rc.2 格挂账待命）

All notable changes use this file. The project follows semantic versioning after `0.1.0`.

## 0.9.3 - 2026-10-08

### Fixed

- **≤0.1.1 resume killer: tool-result-pruner loader entry failed to import**.
  The 0.1.0/0.1.1 host loader module table serves a `@deepseek-ai/dsh-session`
  without the `SessionSeq` / `deriveEventMessage` runtime exports; the static
  named imports in `pruner.ts` / `runtime/measurement.ts` died at ESM link
  time, the loader entry failed to mount, and the whole `standard` agent
  preset mount failed — every session resume on the two oldest cells errored
  with "failed to apply loader entry compaction … does not provide an export
  named 'SessionSeq'" (2026-10-08 five-cell reproduction). Both imports are
  now namespace soft-imports with feature-detected fallbacks: `SessionSeq`
  degrades to identity (old-line session seqs are plain numbers; the brand is
  new-line paranoia), `deriveEventMessage` degrades to null which the
  measurement adapter already maps to `unavailableTokenCount`. CJS-interop
  shapes (named exports under `default`) are covered too.

## 0.9.2 - 2026-10-08

### Reverted

- **Standalone settings.section restored (family-tab consolidation rolled back
  for this plugin)**: the 上下文压缩选择器 sidebar entry (`settings.section`,
  order 17, the exact 0.9.0 registration and component identity) is back as the
  only settings-nav seat; the `dsh-family.tab` contributor tab introduced in
  0.9.1 is removed. 2026-10-08 user verdict: perm-gate and cci were never in
  the family tab-ification scope — both plugins ship independent insections.
  The `plugins.bundle.config` bundle-detail card is unchanged and keeps the
  shared `sectionViaAdapter` closure adapter (now bundle-card-only).
- Tests: the four client specs (`settings-seat` / `code-skeleton` /
  `custom-contract` / `preset-options-write`) are restored to the 0.9.0
  contracts — settings.section seat pinned at order 17 with
  `ContextCompressionSettingsSection` as the mounted component.

## 0.9.1 - 2026-10-08

### Changed

- **Settings consolidated into the family in-section tab**: the top-level
  `settings.section` sidebar entry (上下文压缩选择器) is retired; the settings
  panel now appears only as a contributor tab inside the 起子插件设置 family
  section (`dsh-family.tab`, order 55), matching the 2026-10-08 fleet-wide
  consolidation decision (perm-gate compat.8 removes its duplicated seats in
  the same batch). The component goes through the shared closure
  `useCompression` adapter (extracted from the `plugins.bundle.config` card,
  which now reuses it) because neither the family-tab nor the bundle-detail
  render chain maps `inject.hooks` into component hooks. Eager-bound `tNav`
  label retained (search-index 0.5.3 family-tab incident). Server-side
  settings bridge, lease, estimator-catalog and savings routes unchanged.

### Fixed

- `packages/selector/dsh.plugin.json` version metadata was stale at
  `0.9.0-alpha.4` while the package shipped 0.9.0.

## 0.9.0 - 2026-10-08

### Added

- **One version for every Harness line**: 0.9.0 is a single release serving all 15 rc
  from 0.1.0-rc.2 to 0.2.0-rc.2 (six host lines). The per-line dist-tag scheme is
  retired — after publishing, `latest`, `dsh-0.1.2`, `dsh-0.1.5`, `dsh-0.1.7` and
  `dsh-0.2.0` all point at 0.9.0.
- **Three-generation settings waist**: at startup the plugin detects which settings
  face the host exposes — the legacy `settings.register` service (0.1.0-0.1.5) or
  loader-managed volatile config + `configForms` (0.1.7+/0.2.0) — and arms only the
  matching client surface (`settings.section` vs `configForms`), plus the
  `plugins.bundle.config` package-detail card on 0.1.7+.
- **Settings bridge**: on legacy lines tools read and write through a lease-writable
  settings namespace (enveloped tool results); on modern lines they read the
  configForms document directly, and bridge writes return 409 by design.
- The `plugins.bundle.config` detail card renders the full settings component via a
  closure-built `useCompression` (the package-detail chain has no hookContext, so
  entry-level hook injection is unavailable there).

### Fixed

- The generation probe no longer caches a provisional answer at wire time: absence of
  the settings service during row composition (before host services exist) is
  re-resolved when the service actually injects — the legacy lease arm was previously
  dead on 0.1.0.
- The tail-trim validator compares the replacement's source kind against the
  generation-gated writer instead of a hardcoded plugin id, so it no longer rejects
  its own legacy enveloped output.
- The configForms client arm resolves the service off the injected owner context's
  `.configForms` property; using the raw Context as the handle made `get()` return
  `undefined` and the host slot boundary abdicated the settings section into a dead
  cell on 0.1.7.

### Changed

- All `@deepseek-ai/dsh-*` peer ranges and `engines.dsh` enumerate the 15 rc
  explicitly, so no engine/peer gate blocks installation on any host line.

## 0.8.0 - 2026-10-02

> 0.2.0-beta 渠道(beta.3-beta.7)转正。本期主线功能(节省统计、意图摘要、
> 压缩监控悬浮球、会话绑定、上下文占用条、灾难性遗忘区建议压缩)已同步
> cherry-pick 到 compat/0.1.7 / compat/0.1.5 / compat/0.1.2 三条适配线。
> 各 beta 节保留于下方,内容即 0.8.0 的完整变更清单。

## 0.8.0-beta.7 - 2026-10-02

### Added

- **灾难性遗忘区建议压缩**: the monitor snapshot carries a `suggestion` block — when
  observed context occupancy reaches `MONITOR_SUGGEST_PCT` (0.7, deliberately one notch
  below the host Auto Compact default of 80%) the floating bubble lights up (breathing
  tint) and the panel shows a localized hint recommending compression or history trimming.
- Context occupancy observation is decoupled from the intent-summary gate: every turn
  records live tokens vs the auto-compact-derived window, so the occupancy bar and the
  suggestion work even with intent summaries off (previously the bar stayed empty).

## 0.8.0-beta.6 - 2026-10-02

### Added

- **Session binding for the floating monitor**: a deliberately invisible `conversation.input.left`
  seat captures the active session id (pm longtask precedent) — the panel now shows the bound
  session's data and its override buttons act on that session instead of the default one.
- **Context occupancy bar** in the panel: the turn-tail postflight observes live tokens vs the
  auto-compact-derived window per session; the panel renders the occupancy percentage
  (hot tint past 70%).

### Fixed

- Client specs that captured the settings face by `inject` presence now key off the
  `settings.section` seat explicitly (the input-bar binder's `inject` is a session callback).

## 0.8.0-beta.5 - 2026-10-02

### Added

- **Compression monitor floating panel (FAB)**: a draggable bubble beside the input area
  (visibility switch in the settings section, default off) that polls a new
  `GET /{endpoint,api}/.../monitor` snapshot — net/gross savings, cache hit rate, cost
  estimate, and the turn-tail intent-summary gate state — with session override buttons
  driving the same state machine as `/ctx-summary`. Skeleton adapted from the withdrawn
  pm longtask FAB (d29bcb1); negative net savings light the bubble.
- The savings pricing helper moved to `runtime/monitor.ts` (shared by the savings and
  monitor routes; no behavior change).

## 0.8.0-beta.4 - 2026-10-02

### Added

- **Turn-tail intent summary** (merged from the feat/intent-summary line): growth-gated turn-boundary postflight folds the consumed increment into per-candidate `intent-summary` blocks; `/ctx-summary off|on|status` gives a session-scoped override; the settings section now carries its own on/off card (nine languages) instead of relying on host forms.
- `@deepseek-ai/dsh-commands` joins the installation-provided runtime set (the command registry import), and the release gates track the post-merge chunk graph (`lib/intent-gate.js`).

## 0.8.0-beta.3 - 2026-10-01

### Added

- **Savings statistics with honest accounting** (inspired by the dsh-token-optimizer concept): every published reduction now lands in a per-process ledger (`runtime/savings.ts`) keyed by the rewrite audit's own `tokensBefore − tokensAfter` — realized savings only, never the theoretical maximum. **Negative savings are paired, not ignored**: the original text of each reduction is SHA-256 registered, and when the model later re-reads that content in full (a new tool result whose hash matches, or a `context_compression_retrieve` return), the re-read tokens are booked as an offset against the earlier claim — skeleton-then-full-read nets negative, exactly as it should. Exact-tokenizer and chars/4 bases are aggregated separately and never merged into one number.
- Surfaces: read-only `GET /{endpoint,api}/dsh-context-compression-improved/savings` snapshot route (always-on, aggregates only — no session content), and a savings card in the settings section (net/gross/offsets, per-component breakdown, recent offsets) in all nine UI languages.
- **Usage aggregation & cache-hit monitoring** (the dsh-token-optimizer monitor concept, merged with the honest ledger): every fresh request boundary records the official TokenMeter usage of the last completed request into the same per-session ledger; the snapshot aggregates real input/output/cache-read/cache-write tokens and derives the cache hit rate — the health metric that tells you whether compression is actually saving money or just destroying prefix cache. Sessions are bucketed per net savings (top 8), and a one-line per-session account (net, offsets, requests, cache hit) is logged to the Harness logger on `session/disposed` (probe-registered: hosts without the event stay silent).
- **Cost estimation on the snapshot route**: when the current host route resolves to an official DeepSeek price record, the response carries the actual aggregated cost plus an estimated saved cost (net exact tokens priced at the cache-miss input band, explicitly labeled an estimate); third-party routes fail closed to no pricing rather than inventing numbers.

## 0.8.0-beta.2 - 2026-10-01

### Added

- Japanese (`ja`) and Korean (`ko`) UI locale dictionaries for the selector settings section, bringing the client surface to nine languages (zh / en / de / es / fr / it / ja / ko / ru). Both dictionaries are type-checked against `ContextCompressionLocaleKey`, so a future selector key cannot silently miss a translation; labels are self-described (`日本語` / `한국어`) and fall back to English per key.

## 0.8.0-beta.1 - 2026-09-30

### Changed

- Harness 0.2.0 compatibility line: all 23 `@deepseek-ai/dsh-*` peer ranges moved to
  `>=0.2.0-rc.1 <0.2.1-0`, and `engines.dsh` follows in all three manifests (root,
  selector package, plugin manifest). `publishConfig.tag` becomes `dsh-0.2.0`; the 0.1.7
  line remains served from `dsh-0.1.7` (now `0.7.0-beta.1`), the 0.1.5/0.1.2 lines from
  their own dist-tags.
- 39 of the 41 pinned overrides and 46 of the 48 dev-dependencies moved to `0.2.0-rc.1`;
  `@deepseek-ai/dsh-agent-presets` (`0.1.6-alpha.2`) and `@deepseek-ai/dsh-code-runtime`
  (`0.1.5-rc.3`) keep their pins — neither package has any 0.2.0-line release.
- Release gates re-targeted: the packed-install e2e harness pin now checks out the
  official `dsh-v0.2.0-rc.1` tree (`4878cdab`), and the built-artifact contract test
  asserts the `configForms` client slot (renamed from `settingsScope` on the 0.1.7 line).

## 0.6.5 - 2026-09-29

### Fixed

- Dev-dependency alignment to the Harness 0.1.7 line: 46 of the 48 `@deepseek-ai/dsh-*`
  dev-dependencies moved from the precise `0.1.5-rc.2` pin to the precise `0.1.7-rc.2` pin,
  and `pnpm-lock.yaml` was regenerated from a clean tree. Typecheck, build, test, lint, and
  `verify:release` now run against the real 0.1.7-rc.2 baseline instead of validating the
  0.1.7 adaptations against 0.1.5 inputs (a false green). Two packages have no 0.1.7-line
  release at all and keep their install-time pinned values: `@deepseek-ai/dsh-agent-presets`
  (`0.1.6-alpha.2`) and `@deepseek-ai/dsh-code-runtime` (`0.1.5-rc.3`). `react-dom` gained an
  explicit `^18.2.0` dev-dependency so a fresh resolution cannot pair React-DOM 19 with
  React 18 under the test suites.
- The test-host settings seam was rebuilt against the real 0.1.7 host: `SettingsProvider`
  no longer exists in `@deepseek-ai/dsh-settings` (replaced by the declarative
  `SettingsForms`), while the plugin keeps the legacy `ctx.settings.get(ns)` read as a
  host-shape fallback. The specs now mount a vendored copy of the 0.1.5-rc.2 provider
  (`tests/helpers/legacy-settings/`) to exercise exactly that fallback, and the
  legacy-namespace registrar narrows the service at the seam. The live DeepSeek harness test
  registers the provider through the 0.1.7 adapter seam instead of the removed
  self-contained `llm-deepseek` plugin.
- Test adaptations surfaced by the real baseline: the compaction-engine fixtures pass
  `headroomTokens: 0` (0.1.7-rc.2 defaults a 65536-token compaction headroom, which swallows
  the fixtures' 1k-token probe windows), and the tool-result asset assertion follows the
  first-class `role: 'tool'` message shape (no wrapping `tool-result` content block).
- Release gates re-pinned to the official 0.1.7 release: `verify-release.mjs` and the packed
  E2E now assert selector peers `>=0.1.7-rc.1 <0.2.0-0`, and the packed E2E's official-harness
  clone asserts tag `dsh-v0.1.7-rc.2` (commit `477b4f42`, tree `e3e63253`).
- `packages/selector/dsh.plugin.json` now carries the release version (0.6.5; every earlier
  0.6.x shipped it frozen at 0.1.0) and declares the honest engine range
  `>=0.1.7-rc.1 <0.2.0-0`.
- Lint debt from the 0.6.3 manual adaptations cleared: unused imports/locals removed in
  `src/index.ts`, `src/client/index.ts`, `src/pruner.ts`, and three host specs; the
  standing-generation staging-leftover scan now scopes to the spec's own store so a
  concurrently publishing spec cannot fail it.

## 0.6.4 - 2026-09-26

### Fixed

- The client locale binder is eager: switching the host locale now re-renders the
  compression settings UI without a remount.
- Released from a stash and never committed to any branch (the working tree that published it
  was lost); compat/0.1.7 restored the exact content in 0.6.5 and byte-verified it against
  the registry tarball before continuing.

## 0.5.4 - 2026-09-20

### Fixed

- The install surface declares `@deepseek-ai/schemastery` as a runtime dependency. The packaged
  runtime imports it unconditionally (`import z from '@deepseek-ai/schemastery'` in
  `packages/selector/lib/index.js`, `lib/pruner.js` and `lib/advisor-state.js`), but 0.5.3
  declared it nowhere a consumer install reads: the shipped root manifest listed only
  `@huggingface/tokenizers` and `js-yaml`, and `packages/selector/package.json` listed it as a
  peer, which no package manager consults for a nested package it installs. Resolution therefore
  depended on an unrelated installed package hoisting `@deepseek-ai/schemastery` into the
  profile. In a clean install the import fell through to the Harness installation's
  shared-module fallback at `$DSH_HOME/profiles/node_modules`; where that fallback held no built
  package, every plugin entry failed to load and the host booted without the Bundle layer. Both
  manifests now pin `3.18.2`, the version this release is built and tested against, and the
  selector package no longer claims a peer obligation it does not have.

### Added

- `verify:release` derives the install-surface dependencies from the bare specifiers the
  packaged runtime files import, instead of naming `@huggingface/tokenizers` and `js-yaml` by
  hand. Which packages ship with the plugin and which the Harness installation provides is a
  reviewed list, and an import whose provider is in neither manifest fails the gate with the
  missing name. The gate was added as a negative control against the unfixed manifests, where it
  failed on `@deepseek-ai/schemastery`.

## 0.5.3 - 2026-09-20

### Fixed

- The Bundle patch no longer sets the retired review route flag. `reviewQueueRoute` was
  removed from the plugin's Config schema when the review gate was retired, but it stayed in
  `packages/selector/cordis.patch.yml`, where it advertised a route that can never register.
  Hosts tolerate the unknown key today (the plugin loads and serves — verified on a live host),
  so this is a stale-config defect rather than a break, but it would break on any host that
  validates plugin config strictly.
- Generated artifacts are pinned to LF (`packages/selector/lib/** text eol=lf`). With
  `core.autocrlf=true` every checkout rewrote the committed `lib/**` to CRLF, so any branch
  switch or merge left the whole artifact directory reported as modified with EOL-only
  differences. Nothing was ever committed from that state, but it made every tree look dirty
  and it would hide a real artifact change.

### Added

- A negative-control contract pin on the Bundle patch: it fails when a retired config key is
  set in the patch (asserted on key-setting lines, so the explanatory comment may still name
  the key), and it requires the live `estimatorCatalogRoute` flag to stay wired.

### Tests

- The client seat contract also pins the older-host degradation: a host that does not declare
  the seat rejects the registration at the slot boundary, and `apply()` must swallow it and
  warn instead of taking every settings entry down with it.

## 0.5.2 - 2026-09-20

### Changed

- The human-gated review pipeline (beta) is **retired**. Its semantics are replaced by
  advice: the benefit model still prices every pass as ONE merged mutation, but the band it
  computes (`profitable` / `high-impact` / `slow-payback` / `unpriceable` / `not-worth-it`)
  is now published as a `reduction-advice` audit record and snapshotted onto the advisor
  report route — it never withholds, delays, or rewrites a reduction. The gate contradicted
  the feature's own requirement (a reduction must never block automatic processing) and, with
  the shipped defaults (`reviewMode` on plus a 4,000-token high-impact threshold against an
  8,192-token fresh trigger), diverted 100% of a fresh batch into human review, leaving the
  automatic path effectively off for anyone who opted in. The advice thresholds are now
  module constants (α `0.1`, high-impact `4,000` tokens): nothing acts on them, so they are
  no longer settings.
- Removed with the gate: the review queue and its `storageDomain` adapter, the process-wide
  registry, the `review-queue` / `review-decide` HTTP routes and the `reviewQueueRoute`
  deployment flag, the `shell.overlay` client panel, the `reviewMode` /
  `reviewTimeoutTurns` / `cacheHitDiscountAlpha` / `reviewHighImpactTokens` settings keys,
  and the `review-outcome` audit kind. The four settings keys stay ACCEPTED and IGNORED by
  both decoders — an existing document (the live one carries `reviewMode: false`) still loads
  and still renders its settings card — and never reach the resolved policy. The read-only
  `GET .../advisor-report` route additionally serves `lastAdvice`.

### Added

- Regression pins for the retirement: a host-integration spec drives the exact settings that
  used to divert everything (`reviewMode: true`, `reviewHighImpactTokens: 1`) and asserts the
  fresh batch LANDS, described by a `high-impact` advice record; a deprecation-contract spec
  pins accept-and-ignore for the retired keys on both the runtime parser and the browser
  decoder.

### Rollback

- Reinstall the last release that still ships the gate: `npm dist-tag add
  dsh-context-compression-improved@0.5.1 dsh-0.1.5 --registry https://registry.npmjs.org/`
  then `dsh plugin --profile web add dsh-context-compression-improved@0.5.1`.

## 0.5.1 - 2026-09-20

### Fixed

- Concurrent preset-overlay composition of one identity no longer fails on Windows.
  Publication is now serialized per destination path, and when the atomic rename still
  loses the race the destination is confirmed to already carry this staging file's
  `{mtimeMs, size}` standing key before the publish reports success. Windows `MoveFileEx`
  reports that lost race as `EPERM`/`EBUSY` where POSIX `rename` simply replaces the
  destination, which made `standingKeyFor()` throw during concurrent session start. A
  destination that does not match still fails loudly, so a silently reused generation
  stays forbidden.
- Release-gate and test repairs that had been hiding this and other pre-existing red
  gates: stale identifiers and a retired audit reason in the packed smokes, a stale
  client-inject expectation, and Windows-only spawn traps (`git` and multi-line
  `node -e` scripts were routed through `cmd.exe`, which rewrote their arguments).

## 0.5.0 - 2026-09-20

### Added

- Advisory relevance advisor (statistics and suggestions only, default off): at every turn
  boundary a fire-and-forget pass summarizes the session's tail-task semantics from the
  most recent `todo/write` event (falling back to recent user text), incrementally scores
  historical tool-result candidates for content-and-comment relevance against the current
  task, and computes a prefix-decay figure (character-pressure-weighted mean relevance).
  Low-relevance old segments are marked `recertified` as suggestions for later
  history-aggressiveness decisions — nothing this round consumes them, and advisor output
  can never suppress, delay, or rewrite any reduction that would land (pinned by a
  dedicated invariant test). Configure through the `presetOptions.advisor*` settings keys
  (`advisorMode` `''|'host'|'direct'`, default `''`; the direct channel reuses the
  estimator endpoint; `SideChannel` gained an optional overrides parameter so the
  estimator's transport is shared without sharing its configuration). Observability: new
  `advisor-outcome` audit records (content-free, one per phase: summary / scoring / decay)
  and a read-only `GET .../advisor-report?sessionId=` HTTP route (opt-in deployment flag
  `advisorReportRoute`, mirroring the review routes). Client UI is intentionally absent
  this round.

## 0.4.0 - 2026-09-20

### Fixed

- The plugin no longer depends on the routed model id: every planning gate now decides on
  the character basis (Unicode code points via `characterPressure` / `pressureCost`) instead
  of exact tokenizer counts, so a route without a bundled tokenizer (the live
  `deepseek-flash`) lands rewrites again instead of silently skipping. Token thresholds keep
  their names and values (converted at the documented 4.0 chars/token convention, frozen
  profile baseline untouched); token figures become telemetry, labelled honestly by the new
  `measurementBasis` field on rewrite audit records (`exact-tokenizer` vs `characters`,
  with `tokenizerId: 'characters'` / `tokenizerRevision: 'chars-per-token-4.0'` when derived).
  Rollback: `git revert 7a1972a` restores the exact-tokenizer gates as a single unit; confirm
  no later change re-introduced a model-id split that relies on this commit first.

### Added

- Batch-level benefit pricing (R1): a review pass is priced as ONE merged mutation — the
  tail KV-cache refill penalty is paid once per batch instead of per candidate, so real
  batches (5×50k with a 64k tail) reach the auto band instead of all dropping.
- Original-event line mapping (R9a): terminal normalization returns folded lines that each
  carry their 1-based original-event line number; `retrieve` reads raw events, so printed
  ranges resolve to the right lines.
- Document skeleton and universal prose keep (R8/R8b): structured documents keep headings,
  section first/last lines, list starts and table headers; every other non-code text keeps
  head AND tail with an R9 line-range marker (prose was previously head-only truncated).
- Two-tier search folding (R10, fixes D8): a lossless per-file L1 locator plus a
  water-filled L2 content quota.
- Non-adjacent frequency folding (R11): separated exact repeats (up to 8.37% of large
  results) fold to first occurrence plus one counted marker.
- Long-string placeholders (R12): base64/hex/UUID blobs become length summaries with a
  16-char recognition prefix.
- Two-stage HTML reduction (R13, fixes D9): `html-slim` then `html-skeleton`, line-aligned
  so original line numbers survive.
- R9b anchors: contiguous masks cite original line ranges, scatter masks report
  `lines 1-N scanned, K kept`, and every retrieve hint carries a pasteable
  `{"ref":…,"start_line":N,"max_lines":80}`.
- Document census: omitted-document summaries list section headings instead of a constant
  `0 error, 0 warn, N info` histogram.

## 0.3.1 - 2026-09-18

### Changed

- The runtime package is merged into the selector package: one install brings the whole
  stack, the repository root is the install surface (`name`, `main`, `types`, `exports` with
  `./pruner` and `./invariant`, `dependencies`, `dsh`), and the toolchain, scripts and CI were
  swept to the single package. The verified estimator-catalog registration (dual prefix, guarded
  two-channel activation, per-request service resolution, visible lifecycle lines) was replayed
  onto this line with a host-side guard; the settings schema that `ab2175a` had downgraded to
  `z.any()` is restored, so the daily Custom defaults are published again.
- Adapt to the official DeepSeek Harness `v0.1.5-rc.2` on this branch. All `@deepseek-ai/dsh-*` dev dependencies and the pinned e2e host set move from `0.1.1-rc.2` to `0.1.5-rc.2` (cordis `4.0.2`, schemastery `3.18.2`), including the new split packages (`dsh-session-projection`, `dsh-session-persistence`, `dsh-atomic-write`, `dsh-home-paths`, `dsh-sandbox`, and related) and the `dsh-client-store` client stack.
- Surface replace operations now use the v3 `startSeq`/`endSeq` shape with branded `SessionSeq` values; `compaction/prune` manifests keep the durable `start`/`end` fields. Events are resolved from surface nodes by seq lookup instead of array indexing.
- The client bundle no longer imports the removed `@deepseek-ai/dsh-client-runtime`: settings types now come from `@deepseek-ai/dsh-client-ui-settings` and the session hooks merge from `@deepseek-ai/dsh-client-ui-session`. `engines.dsh >=0.1.5-alpha.1 <0.2.0-0` is declared in both package manifests and `dsh.plugin.json`.
- Harness 0.1.5 no longer exposes the session `agentPreset` to the browser, so the client can no longer detect Minimal-only sessions; the selector stays selectable and the old unavailable banner is unreachable.
- Test batteries updated for 0.1.5 semantics: cordis plugin starts require `.await()`, the Token Meter requires a mounted `SessionProjectionRegistry`, assistant events carry `stream: []`, and settings namespaces are plain strings.

### Fixed

- The estimator card no longer demands an API key on the Harness host channel. Selecting the host channel shows the live provider/model dropdowns, names the route that would actually run (explicit override, else the session default), and renders neither a key field nor a second manual model input: the base URL, the model text field, and the write-only key belong to the direct endpoint channel alone.
- `presetOptions` writes are path-addressed. Writing the whole section replaced it, so touching any second estimator field (a provider, a model, an endpoint) deleted `estimatorMode` and every sibling override — silently switching the estimator back off while the panel still reported a successful save. Each field now writes only itself, `undefined` clears exactly the field it names, and the confirmation read validates the same field set instead of the mode alone.
- New coverage: `packages/selector/tests/preset-options-write.client.spec.ts` (path-scoped writes, sibling preservation, explicit clears, no-op patches, uncommitted-write reporting) and `packages/selector/tests/estimator-channel.client.spec.tsx` (per-channel fields, catalog dropdowns, manual fallback).

### Added

- New `tokenpilot-inspired` profile: a TokenPilot-paper-inspired capability matrix layered on the Balanced thresholds, selected explicitly from the settings UI; every pre-existing profile keeps a byte-identical resolved policy (enforced by a captured-baseline golden test).
- Byte-identical repeated tool-result dedup: an oversized repeat is replaced with a pointer to the first occurrence's append-only original event (`dedupe-pointer`), with a per-session SHA-256 index (2,048-entry insertion-order eviction, hash+seq metadata only).
- No-net-savings guard: replacements whose text is not smaller than the original are rejected even when the exact tokenizer reports a token saving.
- Recovery exemption: recovery-tool output is permanently exempt from every reduction pass via a unified per-session exemption set, preventing compress-restore oscillation.
- Auto Compact summary locator: after `compaction/end`, the landed summary checkpoint gains an Exact Sources block (shadowed seq range, spill files, touched files) so summarized-away details stay recoverable; skipped when it would locate nothing concrete.
- Read-state semantics: a historical read whose file was later mutated is `superseded` and takes the small whole-result placeholder; optional error/warn/info clustering of omitted lines is appended to historical placeholders.
- Optional residual-utility estimator (three channels: off / Harness host model / direct OpenAI-compatible endpoint) with per-session exponential backoff, strict timeout, advisory-only verdicts consumed by the next pressure pass, and numeric-only `estimator-outcome` audits. The estimator card appears only while the new profile is selected; the API key is write-only in settings and never enters the frozen policy, audits, or logs.
- New audit records: `summary-locator` and `estimator-outcome`; the rewrite record covers dedup via the `dedupe-pointer` reducer. Audit field allowlists are unchanged.
- Simplified Chinese and English copy for the new profile and estimator card; unit and golden coverage under `packages/runtime/tests/tokenpilot/`.

- Orthogonal code-skeleton compression gate (`codeSkeleton.enabled`, default off): the first exposure of an oversized fresh source-code tool result can keep an imports-and-declarations skeleton with bodies elided and error lines preserved, falling back to the original head pruning. The gate is independent of every profile and gated on exact tokenizer measurement.
- Settings-UI toggle for the gate in the selector settings section, with Simplified Chinese and English copy.
- Browser/runtime decode parity for the new section, confirm-on-write contract tests for `saveCodeSkeleton`, and a full-document parity matrix extension.

### Changed

- Added an ESLint flat-config baseline (`pnpm lint`, enforced in CI) and a `pnpm test:watch` TDD loop; removed dead imports and hardened two error paths surfaced by the lint baseline.
- This repository is now maintained as an improved fork of `WilliamShi666/dsh-context-compression-selector`; documentation ships in English, Simplified Chinese, Japanese, and Korean.

## 0.1.0 - 2026-09-03

### Added

- Stable release of DeepSeek V4 Flash Vision tokenizer integration for `deepseek-v4-flash-vision-exp`, including exact text counting and bounded image-token estimates.
- User-configurable model-driven Auto Compact threshold in the selector settings section.
- Auto Compact threshold linkage for each standard profile's History / micro-compact watermarks and related compression parameters.

### Changed

- The threshold editor now uses one direct numeric input; the slider and fixed quick-value buttons were removed.
- Runtime session-event access supports both the established Harness `events` accessor and the newer `snapshotEvents()` public API.

## 0.1.0-beta.4 - 2026-09-02

### Fixed

- Support the official DeepSeek Harness `dsh-v0.1.2-alpha.5` public API while retaining compatibility with the existing `0.1.1-rc.2` peer range. The plugin now owns the two small immutable-value helpers that the newer Harness no longer exports, and uses the same public `context-compression` namespace literal accepted by both Settings implementations. No Harness core code is modified.

## 0.1.0-beta.3 - 2026-09-01

### Scope

This is a staged release. Exact **text-class** token counting for `deepseek-v4-flash-vision-exp`, best-effort bounded **vision-class image** estimates, and the Auto Compact threshold/UI/audit work are delivered. Exact image measurement remains **BLOCKED upstream**: the current measurement seam exposes neither the adapter's projected request-image dimensions nor the absolute serialized position, so estimates cannot be promoted to `exact-tokenizer`.

### Added

- DeepSeek V4 Flash Vision support for `deepseek-v4-flash-vision-exp` via a separately bundled official tokenizer pinned at `deepseek-ai/DeepSeek-V4-Flash-Vision-Exp` revision `6821d6ad3681a4b137b066b76094fa82ebd0a380`. Text, reasoning, tool-call arguments, and pure-text tool results are counted exactly; image-bearing tool-result candidates stay fail-open.
- Vision image-token arithmetic ported line-by-line from the official `inference/image_processor.py` (patch size 14, downsample 3, 384-token cap, min pixels 147456, 8:1 aspect clamp, and position-dependent alignment padding), validated against golden fixtures generated by executing the official Python implementation. Valid intrinsic dimensions now produce `tokenizer-estimate` at the midpoint of all four alignment residues with a 384-token per-image upper bound; malformed or unevaluable dimensions use a documented 256-token fallback. Mixed text/image surfaces aggregate exact text and estimated images without promoting them to exact.
- `autoCompact.thresholdPercent` setting (default 80, integer 50–90, step 1) with one shared validation contract across the settings UI, the persisted schema, and the runtime resolver. The editor lives inside the context-compression selector settings section.
- Standard-profile History linkage to the Auto Compact watermark: `A = floor(C × a)` rescales the History trigger, minimum reclaim, and recent-token tail; `D = floor(A × 0.875)` replaces the fixed 0.7 capacity-pressure ratio as the micro-compact last-chance gate; one batch must justify its cache break by pulling the complete request back below the deadline. Defaults at 80% reproduce the previous numbers exactly.
- The preset overlay writes the saved threshold into the generated `compaction-basic` composition as `thresholdRatio` (with `retainRatio` pinned at 0.16) and, from the same read, into the plugin runtime's deployment config as `autoCompactThresholdPercent`, so one standing generation never runs Auto Compact and micro compact on two different thresholds. Any generation-identity change — threshold, source, or module paths, including equal-length ones — produces a new standing composition generation. Deterministic identity-derived stamps use an 8-hex whole-second window; equal-prefix identities can collide in that first window on a coarse filesystem, so the overlay observes the staging file's real `mtimeMs+size` key and escalates to later hash windows before the atomic rename. Content, permissions, and the final unique stamp are complete before publication; already-running sessions keep their frozen policy.
- `policy-resolved` audits now record the Auto Compact coordination facts (threshold percent, `A`, `D`, parameter source — including `deployment-override`/`mixed` when deployment config replaces linked History watermarks), the routed provider/model, and the bundled tokenizer identity.
- Persisted settings reject present-but-invalid sections (`profile: null`, `custom: null`, own-property `undefined`) before any schema default can absorb them; a malformed stored document freezes the session losslessly (`profile: off`, audited as `settingsInvalidFallback: lossless-off`) instead of silently enabling the lossy Balanced default. The browser decoder applies the same rule and canonicalizes legacy Custom v1/v2 documents to the same v3 document the runtime resolver produces.