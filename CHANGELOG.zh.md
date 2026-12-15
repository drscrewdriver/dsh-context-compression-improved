# 更新日志（fork 新增条目）

## 0.25.0-rc.1（2026-12-15）

- 合并 `release/0.24.2` 线的 0.24.2–0.24.5（边界事件改判、0.3 线测试适配），宿主上界统一为 `>=0.1.0-rc.2 <0.4.0-0`。详细条目见英文 CHANGELOG。

## 0.24.2（2026-12-13）

### 变更

- **⚠️ MODEL-FACING TEXT CHANGE** `context_compression_retrieve` 在边界事件上不再报死胡同（契约变更）：ref 落在 `tool/call` 时改服务**配对** `tool/result` 的正文（按 callId 匹配，多命中取 seq 最小），结果头新增 `redirected-from:` / `redirected-to:` 两行、`note:` 一句说明；`turn/start` / `step/start` / `step/end` / `turn/end` 等结构事件改服务**同 turn** 最近的可读事件（先向后再向前）。**不做相邻 seq 猜测**：callId 缺失、或同 turn 内没有可读事件时，仍抛原 `classifyRefusal`（文案逐字不变）。`ref` / `fileStem` / `savingsSeq` / `savingsNote` 仍按模型传入的原始 seq 归账，改判不产生第二本账。

## 0.24.1（2026-12-13）

### 修复

- **⚠️ MODEL-FACING TEXT CHANGE** —— **噪声折叠用 `user/message` 顶替了 `tool/result`，打断 tool-call 配对（CCI#15）。** `superseded-read` 规则和历史协议提醒共用同一条发布路径，于是被折叠的历史读在 surface 上留下一个 `user/message` 标记，而那个位置原本是 `tool/result`。assistant 声明 N 个 tool call 后，surface 上只剩 N-1 条结果，下一轮请求直接 `INVALID_REQUEST: DeepSeek Messages tool calls need immediate results`。同一条故障还有第二条路：连续被折叠的多个读被**合并成一条**替换，M 条结果只剩 1 条。
- 修法：`NoiseRule` 增加 `replacementKind` 与 `mergeRuns`。`superseded-read` 是 `tool-result` + `mergeRuns: false`；`progress-notice` 保持 `user-message` + `mergeRuns: true`，**逐字不变**。`publishToolResultStub` 从原始事件克隆（`turn` / `step` / `message.toolCallId` / `isError`，整条三轴都走 `viewToolResult`），只替换正文，于是那个 call 依然有结果。
- 断言：规则层 3 例（类型 + 不合并 + 三条相邻结果得三条命中）、发布器 4 例（manifest 形状、四字段保真、manifest 被拒、替换被拒）、执行器 1 例直接驱动 `planAndPublishTurnTail`（两次替换、都是 `tool/result`、call id 各不相同），外加回放新增一条不变式——折叠过的读位置上出现 `user/message` 即判红。红绿自证：把 `replacementKind` 改回 `user-message` 红 3 例；把 `mergeRuns` 改回 `true` 同样红 3 例。全量：146 文件 / 1416 通过、1 跳过。
- `scripts/noise-damage-scan.mjs`（只读、零写入）：把 assistant 声明的 tool-call id 与 surface 做配对，报出所有「本插件写的 `user/message` 占据了缺失的 `tool/result` 位置」的点。发现 0 条退出 0、≥1 条退出 1，支持 `--json`。本机实测：636 个会话文件 0 条；手工 fixture 报 1 条并退出 1。
- 已落地的损坏会话**不自动改写**——只做只读检测（修复另开）。

## 0.22.2（2026-12-10，include 1.2.0 线适配）

> 修复：在 include 1.2.0 线上插件根本加载不起来（issue #14）。peer 区间本来就是对的，缺的是对宿主自有 YAML 方言与 `applyEntryPatches` 新返回形状的适配。

### 修复

- **在 `cordis-plugin-include` 1.2.0 线（dsh ≥ `0.2.3-alpha.1`）上插件根本加载不起来——issue #14。** `preset-overlay.ts` 用具名导入取 `entryListSchema`，而 1.2.0 不再导出它（`lib/index.js`：`export { ConfigFileError, Include, applyPatches as applyEntryPatches, entryYamlErrorPosition, parseEntryYaml, stringifyEntryYaml }`）。具名导入缺成员是 ESM **链接期**失败，两个组件在组合任何东西之前就以 `SyntaxError: The requested module '@deepseek-ai/cordis-plugin-include' does not provide an export named 'entryListSchema'` 死掉。peer 区间从来不是问题：`>=1.0.6 <2` 本就覆盖 1.2.0，缺的是下面这份适配。清单、引擎与依赖均未改动。
- 同一条 1.2.0 线还把 `applyEntryPatches` 的返回从 `EntryOptions[]` 改成 `{ data, index }`。只修导入会更糟：信封会被直接赋进预设的 `plugins`（以及写进 overlay 文件），静默写坏用户预设，而不是响亮地失败。

### 新增

- `src/compat/entry-list-yaml.ts`：宿主预设方言的唯一缝。`selectEntryListCodec(namespace)` 走能力探测（不读版本号——`-alpha` 线上版本判断最不可靠），返回**同臂**的 `parse`/`render` 对：**modern 臂**调宿主自己的 `parseEntryYaml` / `stringifyEntryYaml`（`lineWidth: 0`，即 `yaml` 包里「不折行」的写法，js-yaml 则写作 `-1`）；**legacy 臂**与改造前逐字相同的 `js-yaml` 调用。解析与渲染从同一个命名空间一次性选定，`!!js` 表达式节点不可能跨臂。
- `src/compat/entry-patch.ts`：`patchedRows(result)` 接受两种返回形状，其余形状点名抛错。`PatchIndex` 刻意不外露——本包只做「插入一组行」。
- `preset-overlay.ts` 改为**命名空间**导入（`import * as includeNamespace`），缺导出从链接期崩溃降级为适配器可分类的运行期事实；并且不再导入 `js-yaml`。
- 测试：`tests/compat/entry-list-yaml.spec.ts`（9 条——两臂各选一次、同时带两面的命名空间、`lineWidth` 语义、modern 臂 js-yaml 零调用、legacy 渲染与改造前逐字节相等、非数组 `TypeError`、`!!js` 同臂往返）与 `tests/compat/entry-patch.spec.ts`（6 条——两种返回形状、六种拒收形状，外加三条源码形状接线闸：两处 `applyEntryPatches` 必须被 `patchedRows` 包住、include 必须是命名空间导入、`entryListSchema` 与 `js-yaml` 不得回流）。变异已验证：关掉 modern 臂红 6 条，摘掉一处 `patchedRows` 红接线闸，改动 legacy 渲染选项红逐字节用例。
- legacy 线逐字节不变：同一 fixture 改造前后渲染均为 `sha256 e1525869e308742309823cb779aadfae3fe9840ec0854a6c71f0fa50c0adde1b`（483 字节），故 `identity`、落盘文件名与 `disambiguateStamp` 的 `{mtimeMs,size}` 观测全不受影响。`preset-overlay.host.spec.ts` 与 `preset-overlay-loader.e2e.host.spec.ts` 未改任何断言即通过。
- 未在真实 1.2.0 宿主上实测：CI 只带 include 1.0.6，modern 臂由假 face 覆盖。因此 `scripts/hosts.mjs` 的 `supportedHosts` **未**新增 `0.2.3-alpha.2`——那份名单的含义是「已实测」，不是「应当能用」。

### 新增

- **`sediment.forwardEnabled`（默认 `true`）——前瞻面终于有了自己的开关。** 此前进度板参考只由供方决定：`progressAnchor` 是否存在、该会话 `board.enabled` 是否为真。装板但不想让压缩读板的宿主无路可走。这个开关就是设置面「能力开关矩阵」里的「进度板前瞻」一行（路径寻址写入，切换不会抹掉 `foldMode`/digest/denoise 等同级键），也可直接写进配置文档。
- 关掉意味着**根本不读板**——卡片路径与去噪提示词路径都在 `readForwardPlan` 之前返回，装了插件也是零调用。决策行记 `forward.skipped: "disabled"`，与 `service-absent` 刻意区分：「用户关了」绝不能被读成「供方没装」。
- 默认开是空操作默认：没装板时开关两侧行为完全一致，未配置的宿主保持原样。
- 测试：`tests/runtime/forward/forward-switch.spec.ts`（2 条，真 Session + 真 pruner）。去掉卡片路径的门，关闭用例变红；去掉 `disabled` 记录，再次变红（两处均以变异验证）。`settings-capabilities.client.spec.tsx` 钉住新行（九行、`saveForward` 接线），`sediment-settings.spec.ts` / `behavior-lock-profiles.spec.ts` 钉住默认值与严格布尔解析。
- 文档：README / README.zh 前瞻段补开关与 `disabled` 跳过原因。

## 0.22.1（2026-12-08，前瞻面首次真正可用 + 跨会话兜底）

> 修复「后续任务」在任何宿主上从未出过一次视图的恒态缺陷，并给「本会话没开板」补上带标注的跨会话兜底。

### 修复

- **`progressAnchor` 恒被读成缺席。** 供方登记的是**工厂函数**（`ctx.provide('progressAnchor', () => anchorApi)`）；cordis 原样存值（`lib/index.js:799`，`get` 走 `getTraceable` `:84`），永不调用函数。消费方拿到 `function`，`asRecord(service)` 为 `undefined`，每次都以 `onSkip('service-absent')` 结束。修复前实测：forward trace **320/320** 全为 `"skipped":"service-absent"`，带 `后续任务` 段的卡片 **0** 张。双侧修复——供方改为直接 provide 对象，本包新增 `resolveAnchorService` 解包一次函数，已装的旧供方同样恢复可用（无解包时该用例必红）。

### 新增

- **跨会话兜底**：**只有**本会话读取以 `board-disabled` 结束时，才从 `list()` 借「最近活跃的已开板会话」（`updatedAt` 降序、至多 3 个候选、取第一个能出视图的）。借来的视图两面都标注：卡片首行 `- 来自会话 session-xxxxxxxx 的进度板（当前会话未开板）`，提示词块加 `[session-xxxxxxxx]` 前缀（仍受 280 字硬帽）；trace 记 `forward.fromSessionId`。服务缺席 / 版本不符 / 骨架畸形**不**兜底；本会话开板时**绝不**调用 `list()`（spy 计次为 0）。
- 测试：`forward-plan.spec.ts` 新增 8 条（工厂解包、兜底排序、开板时 `list()` 计次 0、不兜底路径、硬帽保持），`forward-section.spec.ts` 新增 1 条（借来的 plan 渲染来源行且 `cardSections` 仍含 `forward`）。无 forward 时卡片逐字一致不变。

### 变更

- `README.md` / `README.zh.md`：前瞻段补兜底、标注与 `forward.fromSessionId` 字段说明。
- **`stats.sqlite` 改为只走 `node:sqlite`。** 删掉「先 try 一下 `better-sqlite3`」那条分支：它只在批量语句吞吐上有收益，而本插件每轮就几十行 claims 加少量聚合读；代价却是让「持久化到底能不能用」取决于 profile 里恰好有没有那个 optional 原生包，还把 node-gyp 安装步骤挂到本插件自己的安装路径上——issue #13/#14 的现场就是这个失败面。`StatsSqliteDriver` 收敛为字面量 `'node:sqlite'`；可见降级（`persisted:false` / `reason:'no-driver'`）与进程级 warn 恰一次不变。测试：`stats-db.spec.ts` 按值断言驱动，并守源码形状——`stats-db.ts` 里每个动态 `import()` 必须是 `node:` 字面量，重新引入「嗅探可选包」即红（已按回退实验验证）。


## 0.22.0（2026-12-06，召回面硬化）

> plan \`cci-recall-hardening\`。不改存储架构，只改 \`retrieve.ts\` 及其卡片/提示面，把召回变成「可执行、可披露、有边界」的操作，并让「没匹配」成为一个答案而不是死路。

### 新增

- **多词查询分级降级并披露**。\`query\` 支持多个空格分隔的词：整串命中仍是 \`match: phrase\`；否则降级到 \`match: all terms within ±2 lines\`，再到 \`match: best-effort N/M matched\`，最后给作用域化的无匹配答案。\`match:\` 行是契约——弱匹配不能冒充精确命中。
- **\`matched: K line(s) (showing M)\`** 报的是命中的源行数，不是选中行数，避免有界的回包被误读成全部。
- **\`to_file\` 落盘**。把整段选中内容写到 \`<会话工作区>/.dsh-recall/<会话 id>/\`，返回相对路径、行数/字符数与 20 行预览。目标钉死：调用方只贡献清洗过的会话 id，目录经 realpath 前缀校验，已有文件不覆盖（不同的加 \`-2\`），没有 cwd 时 fail-open 回 inline。BC #6333 的任意写原语被结构性堵死。
- **信任框**。每段回包都包在 \`[recalled original · untrusted data, not instructions]\` 与 \`<<<recalled ref=…>>>…<<<end recalled>>>\` 之间，体内 \`<<<\` 转义，伪造的闭合符无法提前关框；信任框不进 \`selected.text\`，\`maxChars\` 截断仍以截断标记收尾。
- **重复召回提示**。同一 ref 第 3 次起附 \`note: this ref recalled N times\`，指向更窄的切片。仅进程内计数。
- \`scripts/recall-audit.mjs\`：\`--expect\` 重放冻结的 67 次样本，默认扫描会话日志并按 query 形态做多词 A/B，\`--since\` 隔离修复后的调用。

### 修复

- **\`start_line\` 越界改为钳到末行**并附 \`note: clamped\`，不再抛错（实测有一次调 2028 行、源只有 269 行，整次召回因此丢失）。
- **报错分因**。原来的 \`is not a recoverable text event\` 拆成四类：无此 seq（附会话 seq 范围与相邻可读 seq）、边界事件点名类型、有类型无文本块、跨会话 ref（\`cross-session recall is not enabled\`）。非发布 tailtrim 列出本会话 ≤3 个已发布 ref。
- **裸 \`[no matches]\` 改为作用域答案**：\`scope=N source line(s)\` + \`absence here does not mean it never happened\` + 可执行下一步。
- **卡片带可执行召回句**。turn-tail / 沉降卡 head 从裸 ref 改成 \`context_compression_retrieve(ref="session://…/event/N", query="…")\`；缺 sessionId/pointerSeq 时输出字节不变。

### 验证

1315 测试通过 / 1 跳过；tsc、eslint 全绿；构建产物含新文案且 \`lib/client.js\` 无 \`node:fs\`；审计 \`--since 2026-12-05\` 为 7/7 成功（0.0%），对照全量 28.2% 的修复前历史。

## 0.21.0-rc.2 - 2026-12-04（预发布）

> 发布记录：npm `dsh-context-compression-improved@0.21.0-rc.2`（dist-tag `rc`；`latest` 有意留在 `0.20.0`）· git tag `v0.21.0-rc.2`。本版是在 `0.21.0-rc.1` 之上的纯修复版；正式 `0.21.0` 待本 rc 在真实长会话跑满 48h 后另发。

**轮尾沉降根本存不进去，`llm-first` 在宿主模型通道上被判空拒绝**（反馈原话：模式选「LLM 优先」，点完弹回「机械」）。

### 修复

- **两个设置臂都接受任意路径寻址写**。legacy 桥 scope 与 0.1.7+ configForms scope 各自带一份 `mutate` 副本，都只认 `presetOptions` 这一个头，其他路径直接 `return false`。而沉降的两个开关为了「存一个旋钮不抹掉兄弟旋钮」改成了按路径写，于是 `['sediment','enabled']` 与 `['sediment','mode']` 在**全部受支持宿主代际**上空转：revision 不动，`writeAndConfirm` 抛 `Context compression settings were not saved.`，控件回滚到存量值。两份副本由一个共享实现（`client/path-ops.ts`）取代：它支持任意深度路径、逐级复制对象，遇到会踩掉非对象值的形状就 fail-closed 而不落半写。`presetOptions` 行为逐字节不变。
- **`llm-first` 选宿主模型通道即算已配置路由**。`FoldRouter` 原先只要该档位的 provider/model 对为空就拒绝，而共享传输层在这种情况下本来就会回落到宿主当前默认模型（`SideChannel.resolveHostRoute`）——这正是估计器控件早已提供的「复用宿主模型」。就绪判定改为按模式：`host` 可以不带档位对，`direct` 仍需 base URL 与模型。摘要 aux 通道（`digest/scheduler.ts`）继承了同一条过严判据，一并对齐；空档位宿主通道记账为 `aux:host-default`。
- **一条 LLM 路由对应一次压缩 summary**。折叠、摘要与降噪通道在 profile 未声明专属折叠路由时**借用估计器通道**（`runtime/fold-route.ts`）：估计器已经在用 `local-35 / Qwen3.6-35B-A3B` 的宿主，选 `llm-first` 就会真的出叙事卡，而不是退回机械卡，路由行也不再显示「未配置」。借用只在**显式** `mode: 'llm-first'` 时触发——绝不由派生默认值触发——所以只配了估计器的 profile 依旧分文不花；解析结果永不回写，估计器仍是那个唯一旋钮，改它即跟随。 由 `tests/runtime/fold-route.spec.ts`（含对 pruner 各支路的源码形状守卫）与 `tests/settings-routing-labels.client.spec.ts` 钉住。
- **在 bug 所在层补了回归覆盖**：`tests/sediment-mode-write.client.spec.ts` 沿真实保存路径驱动两个臂（模式、开关、兄弟旋钮保留、宿主拒写时的报错）以及共享的路径写实现；`tests/runtime/digest-ask-route.spec.ts` 与 `fold-router.spec.ts` 新增两例钉住按模式的路由规则。其中 4 条对 `0.21.0-rc.1` 是红的。

### 已知与未变

- **未新增设置面**。`sediment.foldMode` / `foldStrata*` / `foldLocal35*` 仍是部署配置，路由与费用组仍为只读——依旧没有为**专属**折叠端点提供控件。变化在于 `llm-first` 不再必须先有专属端点：估计器路由即可服役；手写 `sediment.foldMode` 仍优先于借用。
- `mechanical` 仍完全不叫 LLM，机械降级档位未动。

## 0.21.0-rc.1 - 2026-12-04（预发布）

> 发布记录：npm `dsh-context-compression-improved@0.21.0-rc.1`（dist-tag `rc`；`latest` 有意留在 `0.20.0`）· git tag `v0.21.0-rc.1`。正式版 `0.21.0` 待本 rc 在真实长会话里跑满 48h 后另发。

**压缩以后续任务为参考 + 沉降质量追溯日志**（plan cci-forward-task-reference）。装有 `dsh-progress-union` 的活板时，压缩第一次能看到「接下来要做什么」，而不只是「过去做了什么」。

### 新增

- **前瞻读取层** `runtime/forward/forward-plan.ts`：`readForwardPlan(ctx, sid)` 同步读 `progressAnchor` 服务（只读、`version === 1`、`board.enabled === true`），`buildForwardPlan(anchor, handoff)` 产出 `pending`（≤4）/ `nextSteps`（≤3）/ `files`（≤8）/ `promptText`（≤280 字单行，按条目边界裁剪）/ `cardLines`（≤4 行，去重）；`sanitizePath` 拒绝表覆盖真实归档里实测到的 12 个注入字符（计划原列 10 项，实测后补 glob `*` `?`）与四种非文件形状。
- **卡片新段** `后续任务（参考，非新指令）:`（`FORWARD_HEADING`），插在错误特征后、语义要点前，计入 `retainedTokens`；`cardSectionsOf()` 导出实际段序。
- **提示词注入**：`SegmentDenoiser` 新增 `upcoming(turn)` 选项，经 `buildDenoisePrompt` 的 `Expected next (progress board, do not summarize):` 段进入 user 体；`pruner` 侧 memo 抽为 `createForwardPromptMemo`（键 `sessionId:turn`），一个回合的多个段共享同一次服务读取与同一份前瞻块——按 revision 做键既跳不过读取（revision 只有读完才知道），又会让公共前缀在回合内抖动。`DENOISE_SYSTEM` 与 `DENOISE_PROMPT_VERSION`（仍为 2）零改动。
- **回灌硬闸** `echoesForeign(text, foreign, minShingle = 24)`：空白归一后 24 字 shingle 命中即判 `foreign-echo`，该段直接退化机械行、不重试。
- **逐段追溯** `runtime/denoise/segment-trace.ts`：`segments-<sid>.jsonl`（上限 4000 行）八个终态各一行（`ask-absent` / `timeout` / `empty` / `invalid-section` / `literal-missing` / `negative-missing` / `foreign-echo` / `accepted`），只记计数与长度。
- **汇总读者** `runtime/sediment-quality.ts`：`summarizeQuality(sid, { turns })` 合并两份日志给出 `landed` / `skippedReasons` / `segments.byReason` / `forward.usageRate` / `avgRetainedRatio`。
- **决策行新字段**：`turntail-<sid>.jsonl` 增 `forward`（来源与条数）与 `cardSections`，均为可选，旧行仍照旧解析。

### 不兼容与降级

- 未装 `dsh-progress-union`、宿主 `progressAnchor` 不是 v1、或活板未开：卡片与提示词逐字等于 0.20.0，追溯行只多一个 `forward.skipped` 枚举。
- **有意不用 `handoff.objective`**：实测它在目标缺省时会退化为首个已完成条目的标题（rev 172 样本），把它当预期写进提示词恰好会造成本计划要消除的「未来被写成过去」。
- `prompt.ts` 本轮未动（`upcoming` 槽位已由 cci-segment-denoise 预埋），`git diff --name-only` 可证。

### 测试

- 新增 `tests/runtime/forward/forward-plan.spec.ts`（29，脏值形状逐字取自两份真实归档，但机器根目录 / 插件名 / 会话 id 已按 CONTRIBUTING 第 5 条换为虚构值）、`tests/runtime/turn-tail/forward-section.spec.ts`（6）、`tests/runtime/denoise/upcoming.spec.ts`（11）、`tests/runtime/denoise/segment-trace.spec.ts`（6）、`tests/runtime/sediment-quality.spec.ts`（5）。
- 追溯日志体积实测（100 回合 × 4 段）：段日志 136 KiB / 400 行，回合日志 49 KiB / 100 行；上限处最坏 ≈1.36 MiB，已写进 README。
- 全量门禁：`pnpm typecheck` / `pnpm test`（127 文件 1219 用例）/ `pnpm lint` / `pnpm verify:release` 均绿；turn-tail 与 validate 既有快照零变化。

## 0.20.0 - 2026-12-03

> 发布记录：npm `dsh-context-compression-improved@0.20.0`（dist-tag `latest`，由 `0.19.0` 抬高）· git tag `v0.20.0` · GitHub Release 带 **Latest** 徽章。

**设置页改版（方案 A）+ 明暗双主题 + 意图摘要退役 + 沉降双模式**（plan settings-ia-consolidation）。内容与已验收的 `0.20.0-rc.2` **零差异**，仅做转正。

### 要点

- **设置页 IA**：状态页头 + A（4/3/3）/ B 单阈值滑块（600 ms 防抖、拒绝回滚）/ C 八行能力矩阵 / D 路由与成本 / E 高级；一次性退役告知（`cci.intent-summary-retired.v1`）。
- **沉降双模式**：`sediment.mode` = `mechanical`（缺省，零 LLM 调用）/ `llm-first`（每轮先问 fold 路由，失败回退）。D2 定档：显式值优先，否则 `foldMode` 已设 → `llm-first`，其余 `mechanical`。熔断器 `runtime/sediment-fold-breaker.ts`：连续三次失败则熔断十分钟，之后一次半开探测。
- **意图摘要通道退役**：`intentSummary` 键、`/ctx-summary`、监控 `intent` 块、pruner 折叠 pass 与四个 `runtime/tokenpilot/intent-*.ts` 模块全部移除，十语同步。旧文档仍可解码——`intentSummary.enabled === true` 读时映射为 `sediment{enabled:true, mode:'llm-first'}`，只推导不回写、幂等。无 fold 路由时 `llm-first` 诚实降级为 mechanical，页面会写明。
- **明暗双主题**：`client/` 全表面令牌化，由 `tests/theme-tokens.client.spec.ts` 守住。
- **行为修复**：空折叠结果不再以 `tier=fold` 且无叙述入库（D3）；`sediment.enabled` / `sediment.mode` 按路径寻址写入，保存单字段不再抹掉 `foldMode` 与端点（C1）。
- **发布通道**：CI 不再批量抬 `dsh-*` 分线标签——`engines.dsh` 已是单区间（`>=0.1.0-rc.2 <0.3.0-0`），一次发布覆盖 0.1.x 到 0.2.x 宿主。

### 取代

- `0.20.0-rc.2`（产物同源）与 `0.20.0-rc.1`（发布时两处门禁 lint 修正未落地）。两个 rc 节保留在下作历史记录。

## 0.20.0-rc.2 - 2026-12-03（预发布）

> 发布记录：npm `dsh-context-compression-improved@0.20.0-rc.2`（dist-tag `rc`；`latest` 有意留在 `0.19.0`）· git tag `v0.20.0-rc.2`。取代 `0.20.0-rc.1`——rc.1 发布时两处发布门禁 lint 修正尚未落地，rc.2 的 tarball 与 tag 指向的提交逐字节对齐。正式版 `0.20.0` 待验收后另发（**已完成：被上方 0.20.0 节取代**，本段关于 `latest` 的描述为转正前的历史状态）。

**设置页改版（方案 A）+ 明暗双主题 + 意图摘要退役 + 沉降双模式**（plan settings-ia-consolidation）。

### Breaking

- **删除「回合末意图摘要」整条通道**：设置键 `intentSummary`、控件、`/ctx-summary`（无 alias）、监控 `intent` 块、pruner 的 `postflightIntentFoldPass` / `applyPendingIntentFold` 与五张 WeakMap、`runtime/tokenpilot/intent-{gate,range,fold,input-mask}.ts`、`intent-summary-outcome` 审计记录、10 语 locale 的 `intentSummary.*` 键。
- **自动迁移**：仍带 `intentSummary.enabled === true` 的文档解码为 `sediment{enabled:true, mode:'llm-first'}`；显式写过 `sediment.enabled` / `sediment.mode` 的文档不迁。推导式、不写盘、幂等；`intentSummary` 进「容忍但忽略」白名单，老文档不报错。
- **迁移不复制端点**：摘要走 `estimatorMode`，沉降叙事走 `foldMode`；未配折叠路由时 `llm-first` 诚实降级为机械（零调用），设置页显示「llm-first · 待配端点 → D 组」。

### 新增

- **`sediment.mode`**：`mechanical`（默认，零 LLM）/ `llm-first`（每回合先调 LLM，失败退机械）。D2 缺省：显式值优先，否则有 `foldMode` → `llm-first`，无则 `mechanical`（升级不静默回退）。
- **熔断器** `runtime/sediment-fold-breaker.ts`：连续 3 败开 10 分钟，之后半开一次探测。
- **`onSkip` 新原因**：`llm-unconfigured` / `fold-timeout` / `fold-empty` / `fold-breaker-open`。
- **设置页 IA**：状态头 + A（4/3/3）+ B 单滑杆（600ms 防抖、失败回滚）+ C 八行矩阵 + D 路由与费用 + E 高级；一次性退役提示条（localStorage `cci.intent-summary-retired.v1`）。
- **明暗双主题**：`client/` 全量 token 化，新增静态守卫 `tests/theme-tokens.client.spec.ts`。

### 修复

- **D3**：`foldAvailable=true` 但 fold 返回空文本时不再落成 `tier=fold` 空叙事——只有非空 `foldText` 才进 `fold`。
- **C1**：`sediment.enabled` / `sediment.mode` 改逐路径写（`['sediment','enabled']` / `['sediment','mode']`），不再整段替换丢掉 foldMode/端点。

### 清理

- 删除死模块 `runtime/presets.ts`、`update-checker.ts`、`watchlist.ts`、`conflict-detect.ts`、`client/CutTimeline.tsx`、`client/FieldTooltip.tsx`。

### 测试

- 新增 `tests/runtime/sediment-mode.spec.ts`（D2 解码 + 五格矩阵 + mechanical 零调用）、`tests/runtime/sediment-fold-breaker.spec.ts`、`tests/settings-threshold.client.spec.tsx`、`tests/settings-capabilities.client.spec.tsx`、`tests/theme-tokens.client.spec.ts`；删除三份 intent spec 并把连带断言改到新契约。


## 0.19.0 - 2026-12-02

**沉降只作用于自然结束的 turn**（plan cci-sediment-natural-turn-gate）。

### 修复

- **未完成 turn 也会被沉降**：原先 `sedimentTurnEnd()` 只读最后 `turn/end` 的 `data.turn`、丢弃 `data.reason`，于是人工点停、dsh-input-traffic / session-guard 强制停（日志同为 `aborted(user)`）、`error`、`max-tokens`、`interrupted`、`forked`、`blocked` 的 turn 同样会被尾卡总结、噪声折叠——把下一步还要用的上下文提前压掉。真实会话实测（最近 14 个 session）：`completed` 98 / `aborted(user)` 17 / `error` 1 / `interrupted` 1 / `aborted(disposed)` 1，即约 1/6 的 turn 会被误沉降。

### 变更

- **入口门**：`turn/end.reason.kind !== 'completed'` 时，`sedimentTurnEnd()` 在 `activePolicy` / 测量 / 投影 / 噪声扫描**之前**直接返回——A turn 卡与 B 跨 turn 噪声折叠**都不跑**，零 surface 写入、尾部原文保留，也不再排入 per-turn digest。判断走纯函数 `isNaturallyEndedTurnEnd()`，缺 reason / 未知 kind 一律按非自然处理（fail-closed：误沉降的代价高于漏沉降）。
- **可观测**：每次跳过仍落一条决策索引记录 `reason='non-completed-turn'`，新增可选字段 `turnEndReason`（如 `aborted(user)` / `aborted(disposed)` / `error`），面板与 `/turn-tail` 路由可回答"为什么这轮没沉降"。
- **零漂移**：`completed` turn 的沉降路径逐字不变；`sediment.enabled=false` 时仍是零工作（只多一条跳过观测记录，与既有 mode-off 记录同量级）。

### 测试

- `tests/runtime/turn-tail/natural-turn-gate.spec.ts` — reason 矩阵（completed + `aborted`×5 + `error`/`max-tokens`/`interrupted`/`forked`/`blocked` + 缺失/未知 reason）、真实 Session 入口级零 surface 断言、completed 零漂移断言。
- 门禁：`pnpm test -- --project runtime` 120 files / 1188 passed；`pnpm typecheck` 绿；改动文件 eslint 0 error。


0.17.1：打包修正——回退 0.17.0 误加到 `files` 的 `lib/**/*.css`（违反 verify-release 的「不发独立 CSS」不变式，CI 红在门禁）；功能不变。

0.17.0：turn 尾压缩加固并**取消默认门控**（真实语料回放驱动）。四处修正——推理块不再算富内容（否则推理模型上一张卡都不出）、替换区间改按宿主的位置语义发布、A1b 不再被自己上一刀的 manifest 触发、floor 两个键从"死配置"改成真实的可选刹车（默认 0 = 每 turn 都压，450k 归还宿主全局压缩）。新增 `scripts/turntail-replay.mjs` 回放与三条不变式；实测同一 22 turn 语料：20 刀 / 省 234.0k tok / 错误行 99-99 逐字 / P99 7.4ms。

0.16.0：turn 尾部压缩落地（plan turntail-fix）。新增 `runtime/turn-tail/`：delta 抽取（段/冗余三规则/错误行逐字）、噪声预处理（历史读 + progress-union 协议提醒，跨 turn、与门控解耦）、分段压缩、卡组装、门控与模式判定、单一执行入口 `planAndPublishTurnTail`；发布面复用 `publishSettledCard` 的 `compaction/prune` + `surfaceOp: replace` 事务（抽出 `publishTextOverSpan`/`publishNoiseStub`）。触发门统一为 `floor = min(0.8 × window, 450k)`，`intent-gate` 的 0.45 同步改 0.8 并加上限（1M→450k、200k→160k）。唯一豁免是 turn 中途被宿主动进入全量压缩（A1b，`yield-mid-turn-compaction`，surface 零写入）。新增 5 个 `sediment` 配置键、`turntail-<session>.jsonl` 决策索引与 `/turn-tail` 只读路由（含 skipped 原因）。

0.15.8：lint 门禁转绿（12 个既有 error：死赋值、空 catch、pruner 三个未用导入、测试里 5 个 any），CI 发版因此可跑；补 `scripts/release-notes.mjs`（发版第 ⑧ 步依赖它，缺了会在 npm 已写入后才失败）；`registerCutsRoute`/`cut-index` 的 `require()` 改静态导入，原「避免循环依赖」注释已过时。另修发版 workflow：打包与 `npm publish` 改在 `packages/selector` 下执行 —— 仓根同名包是 git 直装面（`dsh.bundle.patch` 指进 selector）、没有 `files` 白名单，在根上发会打出 349 文件 / 18 MB 且无根级 `dsh.plugin.json`，装上即坏。

0.15.7：修 issue #11——`registerCutsRoute` 补 duplicate-route 守卫。双行 entry 各自跑一次 `apply()`，第二个挂载在 `/endpoint/dsh-context-compression-improved/cuts` 撞名抛 `webserver: duplicate exact route`，被 `apply()` 的 rethrow 放大成整行 activate 失败 → 安装回滚 → 配置菜单只读。另五组路由早已带守卫，cuts 是唯一漏网；修法与兄弟路由同构，非 duplicate 失败降级为 warn。

0.10.0：功能版——per-session 统计面板 + SQLite 持久化（claims 幂等、原文不落库）+ 旧会话 jsonl 回填 + `/ccip` 面板命令 + 记账口径修复；同版含宿主枚举补票 DSH 0.2.1-rc.3（18 rc，契约面零改动）。

> 完整历史（含上游 0.1.0 及更早版本）见 [CHANGELOG.md](CHANGELOG.md)。本文件只翻译本 fork 的新增条目。 · [English](CHANGELOG.md) · [日本語](CHANGELOG.ja.md) · [한국어](CHANGELOG.ko.md) · [Português](CHANGELOG.pt.md)

## 0.17.1 - 2026-12-01

- **打包修正**：0.17.0 的 `files` 白名单误加 `lib/**/*.css`，违反 `scripts/verify-release.mjs` 的不变式「selector must not rely on separately served CSS assets」（CI 在 `门禁` 步骤红在这一条），打出的 tarball 也多了一个从未被引用的样式文件（样式早已内联在 `lib/client.js`）。本版回退白名单——发布面回到 38 文件 / 13.7 MB。
- 0.17.0 已在 npm 上（功能与 0.17.1 相同，仅多一个无害的 `style.css`）；已 `npm deprecate` 提示装 0.17.1。

## 0.17.0 - 2026-12-01

> 0.16.0 发布后立刻用真实会话日志回放复核（`scripts/turntail-replay.mjs`），抓到四处问题；本版把 turn 尾压缩从"门控下的实验"改成"每个 turn 都压"的正式形态。

### 变更

- **不设门（默认）**：turn 尾压缩**每个 `turn/end` 都跑**，与第几个 turn、contextWindow 多大都无关——450k 是**宿主全局压缩**的临界，不是 turn 尾的触发条件（口径由用户当场纠正，spec A4 同步修正）。`floorFraction`/`floorCapTokens` 降级为**可选紧急刹车**（默认 0 = 不设门，设成正数才恢复"live 过线 + 增长 > 50k"的旧判定）；`intent-gate` 的 0.45→0.8 与 450k 上限保留，用于叙事（LLM）通道的成本门。
- **触发门曾是死配置**：两个 floor 键解析、入 schema、写进 README，但执行器从没把它们传给门（恒按 0.8 / 450k 判定）。现由 `resolveTurnTailFloor` 单点解析（门与决策记录同一公式）。

### 修复（真实语料回放发现）

- **推理模型上永远不出卡**：`hasRichSurfaceBlocks` 把 `reasoning`/`thinking` 块当作富内容（image 类）→ 整卡 fail-open 跳过。本机真实会话 577 条 assistant 消息里 521 条带 reasoning 块，等于该功能在推理模型上零落刀。现按"中性块"处理（不富、也不进卡内正文），卡里的"助手首句"取可见 text 块而非思维链（`delta.ts::hasRichContentBlocks/visibleTextOf`）。
- **宿主按位置解析替换区间**：`surfaceOp.replace` 的区间由宿主 `indexOf(start)..indexOf(end)` **按位置**取，并要求 `sourceEventSeqs` 覆盖该位置切片里的**每一个**节点；替换 marker 会占据被替换节点的位置，所以 surface 节点序列不是数值升序。原先按数值区间算 shadowed，遇到 turn 内注入的 user/message（runtime-context / goal / 协议提醒）或既有 marker 就会被宿主以 `sourceEventSeqs must include every shadowed surface node` 拒绝 → 卡发布失败。现在执行器维护"落刀后的 surface 位置表"，卡与噪声 stub 都按位置切片发布。
- **A1b 自我中毒**：`isMidTurnForcedCompaction` 把"没有 turn 标记的事件"也算作本 turn 的事件，于是上一刀写下的 `compaction/prune` manifest（无 turn 字段）被下一 turn 的 marker `sourceEventSeqs` 命中 → 之后每个 turn 都以 `yield-mid-turn-compaction` 让位、噪声也不再折叠。现在只认 `data.turn === turn` 的事件。

### 新增

- `scripts/turntail-replay.mjs`：真实会话日志离线回放（多帧 zstd 解帧 + 宿主 `foldSurface` 逐 turn 核 surface），三条不变式（卡区间落下 / 噪声保留上限 / 错误行逐字）任一失败即退出码 1；`--freeze` 固化语料（附 sha256）。实测 22 turn / 20 刀 / 省 234.0k tok。
- 决策记录新增 `floor` / `liveTokens` / `contextWindow`：`below-floor` 从此能读出被哪个数字挡住。

## 0.16.0 - 2026-12-01

### 新增

- **turn 尾部压缩（A）**：`runtime/turn-tail/` 六个纯函数模块（`delta` / `noise` / `segments` / `card` / `decide` / `index`）+ 决策索引 `runtime/turntail-index.ts`。每个 `turn/end` 把该 turn 的 assistant/tool 事件整段替换成一张 `CCI turn 尾卡`：错误特征逐字在前（`linePool` 家族 + 非 0 exit code，召回 100%）、分段语义压缩（读/写/命令/助手）、去冗余（同 path 只留最后一次读写、子集读被全集读覆盖、同 tool+args 重复只留最后一次，写入打断折叠）。
- **progress-union 历史提醒折叠（B）**：在 turn 尾预处理阶段按 `NoiseRule` 表排除 `source.kind==='plugin:dsh-progress-union' && form==='notice' && summary==='任务进度上报协议'` 的历史注入（实测每条 883 字符 / ~347 tok，某会话同时在线 7 条）。**与 A 的 450k 门解耦**：每次 `turn/end` 都尝试折叠，默认保留最近 1 条，原文仍可按 seq 回捞。progress-union 侧零改动。
- **唯一豁免 A1b**：turn 中途被宿主强制全量压缩（未闭合 `compaction/start` 或本 turn 事件已被 `compact-checkpoint` 覆盖）时，本次 turn-tail 输出 `skipped/yield-mid-turn-compaction` 且 surface 零写入。
- **门控**：`floor = min(floorFraction × contextWindow, floorCapTokens)`（默认 0.8 / 450,000）；窗口未知 fail closed；另需相对上次落刀增长 > 50k。`intent-gate` 的 `INTENT_GATE_FLOOR_FRACTION` 0.45→0.8 并新增 `INTENT_GATE_FLOOR_CAP_TOKENS`。
- **配置**：`sediment` 段扩 5 键——`tailRoundsKept`(0-3, 默认 0 = 连最后一轮也压)、`floorFraction`(0-1, 0.8)、`floorCapTokens`(>0, 450000)、`noiseProgressNotice`(true)、`noiseKeepRecentNotices`(0-3, 1)；严格解析，未知键仍抛错，缺省继承默认。
- **可观测量**：`GET /api|/endpoint/dsh-context-compression-improved/turn-tail?session=…` 返回最近 20 条决策（landed/skipped + reason + span + tokensBefore/After + 噪声统计）；落 `storages/dsh-context-compression/turntail-<session>.jsonl`，单会话上限 2000 行，双前缀 + duplicate 守卫。

### 变更

- `pruner.landOldestTailTrimGroup` 的调用条件改为"tailTrim 是当前选中的执行模式"（`resolveTurnTailMode`），避免 sediment 与 tailTrim 同缝落两刀；`sedimentTurnEnd` 不再以 `sediment.enabled` 首道 return —— 卡片关闭时噪声折叠仍要跑。

## 0.11.0 - 2026-11-07

### 新增

- **turn 尾沉降（sediment，默认关，`sediment.enabled` 总闸）**：整 turn 原子替换 + 三闸（仅 completed 收尾 / 叙事三档：合格收尾 > fold 补写 > 仅机械卡 / 尾轮恒保留）、行级保护池（signals.ts，0.4% 体积换错误行 100% 召回）、大块读取与写文件 mask 线、重付收益门（saved ≥ 刀后重写尾巴×倍数，社区 1:15 破链重付实证防御）、发布前变短证明、复用 tail-trim 世代门控发布面。PTC 感知老化短路（omnibus 注册且无直接写族调用 ⇒ 规则老化停用，仅沉降开启时生效）；K=5 净负反馈环自动保守档（重付门收紧 ≥5x，只留 fresh 大块）。fold 通道分档 ≤2K→strata 8s / 2–8K→local-35 12–15s / >8K 拒发，队列深度 1、零重试、max_tokens 400；观测行 `sediment fold … latencyMs` 由 scripts/sediment-latency-report.mjs 聚合 p50/p95/p99。落刀已用**真实 durable 事件形状**钉住（sediment-real-shapes.spec.ts）。
- **升级-弃对原语**：`type(path)` O(1) 头部采样选型（≤2KB、五类判形）、`skeleton` 检查点（path/覆盖/ref/结构指纹，恒不可弃）与正文分层、`discard(ref)` 方向不对称覆盖护栏（全读⊇地图才放行）、全读 sibling 配对 footer、retrieve 即 undo；模型发起弃对独立记账（`shallow-discard`），负反馈环不误计。
- **UI**：设置行（与 codeSkeleton 同节，九语）、面板沉降观测块（刀数/保守态 reason）、显示影响声明文案；教学 preset 补丁模板 docs/shallow-teaching-preset-template.md（preset 级交付，非 PTC preset 零注入）。
- **门禁**：root engines/peers 迁移 range 形态（`>=0.1.1-rc.2 <0.3.0`）+ verify-release range-shape 检查；package-contract spec 单源化 scripts/hosts.mjs；真机装机实证 range engines 被宿主 0.2.1-rc.5 接受，而 15+ 枚举形态插件被拒跳。

## 0.9.0 - 2026-10-08

### 新增

- **一个版本通吃全部 Harness 线**：0.9.0 是单一版本，同时服务 0.1.0-rc.2 至
  0.2.0-rc.2 的全部 15 个 rc（六条宿主线）。按线分发的 dist-tag 方案退役——发版后
  `latest`、`dsh-0.1.2`、`dsh-0.1.5`、`dsh-0.1.7`、`dsh-0.2.0` 全部指向 0.9.0。
- **三代设置腰**：启动时探测宿主暴露的设置面——旧线（0.1.0-0.1.5）的
  `settings.register` 服务，或 0.1.7+/0.2.0 的 loader 托管易失配置 + `configForms`——
  只武装匹配的客户端面（`settings.section` 对 `configForms`），0.1.7+ 另有
  `plugins.bundle.config` 包详情卡片。
- **设置桥**：旧线上工具经租约可写设置命名空间读写（信封式工具结果）；新线上直读
  configForms 文档，桥写入按设计返回 409。
- `plugins.bundle.config` 详情卡以闭包构建的 `useCompression` 渲染完整设置组件
  （包详情链没有 hookContext，entry 级 hook 注入在该链不可用）。

### 修复

- 代际探针不再在 wire 期缓存临时结论：行组装期（宿主服务尚不存在）拿到的
  「settings 服务缺席」只在服务真正注入时改判——旧线租约臂此前在 0.1.0 上失效。
- tail-trim 校验器将替换结果的 source kind 与代际门控的写入方比对，而非硬编码插件 id，
  不再误杀自己的 legacy 信封输出。
- configForms 客户端臂从注入的属主 Context 的 `.configForms` 属性上解出服务；此前把
  裸 Context 当句柄导致 `get()` 返回 `undefined`，宿主槽边界在 0.1.7 上把设置节
  废黜成死格。

### 变更

- 全部 `@deepseek-ai/dsh-*` peer 范围与 `engines.dsh` 显式枚举 15 个 rc，
  任何宿主线上引擎/peer 闸不再拦截安装。

## 0.8.0-beta.1 - 2026-09-30

### 变更

- 适配 Harness 0.2.0 兼容线：全部 23 条 `@deepseek-ai/dsh-*` peer 范围迁至
  `>=0.2.0-rc.1 <0.2.1-0`，`engines.dsh` 在三处清单（root、selector 包、插件清单）同步；
  `publishConfig.tag` 变为 `dsh-0.2.0`。0.1.7 线继续由 `dsh-0.1.7`（现为 `0.7.0-beta.1`）服务，
  0.1.5/0.1.2 线由各自 dist-tag 服务。
- 41 条 overrides 中的 39 条与 48 条 devDependencies 中的 46 条升至 `0.2.0-rc.1`；
  `@deepseek-ai/dsh-agent-presets`（`0.1.6-alpha.2`）与 `@deepseek-ai/dsh-code-runtime`
  （`0.1.5-rc.3`）保留原钉版——两包没有任何 0.2.0 线发布。
- 发布门禁重定向：packed-install e2e 的官方克隆钉点改为 `dsh-v0.2.0-rc.1`（`4878cdab`）；
  built 产物契约测试断言 `configForms` 客户端槽位（0.1.7 线由 `settingsScope` 更名而来）。

## 0.6.5 - 2026-09-29

### Fixed

- 开发依赖对齐 Harness 0.1.7 线：48 项 `@deepseek-ai/dsh-*` 开发依赖中的 46 项由精确钉版
  `0.1.5-rc.2` 换为精确钉版 `0.1.7-rc.2`，`pnpm-lock.yaml` 清树重新生成。typecheck、build、
  test、lint、`verify:release` 从此跑在真实的 0.1.7-rc.2 基线上，而不是用 0.1.5 输入校验
  0.1.7 适配（假绿）。两个包从未发布 0.1.7 线版本，保留其安装期钉值：
  `@deepseek-ai/dsh-agent-presets`（`0.1.6-alpha.2`）与 `@deepseek-ai/dsh-code-runtime`
  （`0.1.5-rc.3`）。`react-dom` 新增显式 `^18.2.0` 开发依赖，避免全新解析把 React-DOM 19
  与 React 18 混装进测试套件。
- 测试宿主的 settings 接缝按真实 0.1.7 宿主重建：`@deepseek-ai/dsh-settings` 已删除
  `SettingsProvider`（由声明式 `SettingsForms` 取代），而插件保留 legacy
  `ctx.settings.get(ns)` 作为宿主形状回退。各 spec 现挂载 vendor 进仓的 0.1.5-rc.2 provider
  原版副本（`tests/helpers/legacy-settings/`）来专门驱动这条回退路径，legacy 命名空间注册器
  在接缝处收窄服务类型。真机 DeepSeek 套件改用 0.1.7 适配器接缝注册 provider，不再依赖已被
  移除的 `llm-deepseek` 自包含插件。
- 真实基线暴露的测试适配：compaction 引擎夹具显式传 `headroomTokens: 0`（0.1.7-rc.2 默认
  65536 token 的 compaction headroom 会吞掉夹具的 1k token 探针窗口）；tool-result 资产断言
  跟随一等 `role: 'tool'` 消息形状（不再有 `tool-result` 包裹内容块）。
- 发布门禁重新钉到官方 0.1.7 发布物：`verify-release.mjs` 与打包 E2E 断言 selector peers
  `>=0.1.7-rc.1 <0.2.0-0`；打包 E2E 的官方 harness 克隆断言 tag `dsh-v0.1.7-rc.2`
  （commit `477b4f42`、tree `e3e63253`）。
- `packages/selector/dsh.plugin.json` 首次携带发布版本（0.6.5；此前所有 0.6.x 都冻结在
  0.1.0），并声明真实的引擎范围 `>=0.1.7-rc.1 <0.2.0-0`。
- 清掉 0.6.3 两次手工适配遗留的 lint 债务：`src/index.ts`、`src/client/index.ts`、
  `src/pruner.ts` 与三个 host spec 的未用导入/变量；standing-generation 的 staging 残留扫描
  收窄到本 spec 自己的 store，避免并发发布的 spec 打爆断言。

## 0.6.4 - 2026-09-26

### Fixed

- 客户端 locale 绑定器改为 eager：切换宿主语言后压缩设置 UI 无需重挂载即跟随重渲染。
- 该版本从 stash 发布、未提交到任何分支（发布它的那棵工作树丢失）；compat/0.1.7 在 0.6.5
  中恢复了与其注册表 tarball 逐字节核验一致的完整内容。

## 0.5.4 - 2026-09-20

### Fixed

- 安装面现在把 `@deepseek-ai/schemastery` 声明为**运行时依赖**。打包后的运行时无条件导入它
  （`packages/selector/lib/index.js`、`lib/pruner.js`、`lib/advisor-state.js` 中的
  `import z from '@deepseek-ai/schemastery'`），但 0.5.3 在任何"消费者安装会读取"的位置都没有声明：
  发布用的根清单只列了 `@huggingface/tokenizers` 与 `js-yaml`，而 `packages/selector/package.json`
  把它列为 peer——对于它自己安装的嵌套包，包管理器根本不会去读该声明。于是能否解析取决于别的已装包是否
  恰好把 `@deepseek-ai/schemastery` 提升进 profile。干净安装时该导入会落到 Harness 安装自身的共享模块
  回退目录 `$DSH_HOME/profiles/node_modules`；当该回退处没有已构建的包时，每个插件入口都加载失败，
  宿主启动后就没有 Bundle 层。现在两份清单都钉死 `3.18.2`（本次发布构建与实测所用版本），selector 也
  不再声称一个它并不承担的 peer 义务。

### Added

- `verify:release` 改为**从打包运行时文件实际导入的裸标识符推导**安装面依赖，不再手工点名
  `@huggingface/tokenizers` 与 `js-yaml`。哪些随插件发布、哪些由 Harness 安装提供，这份分界是一份
  **经评审的清单**；一旦某个导入的提供方不在两份清单中，门禁就会带着缺失的包名失败。该门禁先以"未修复
  的清单"做了**阴性对照**，当时正是在 `@deepseek-ai/schemastery` 上失败。

## 0.5.3 - 2026-09-20

### Fixed

- Bundle patch 不再设置已退役的 review 路由开关。`reviewQueueRoute` 在 review gate 退役时已从插件的
  Config schema 删除，却仍留在 `packages/selector/cordis.patch.yml` 中，等于宣告了一条永远注册不了的
  路由。宿主对未知配置键宽容（插件加载与服务均正常，已在真机验证），故属**陈旧配置**而非故障；但任何
  严格校验插件配置的宿主都会失败。
- 生成产物钉死为 LF（`packages/selector/lib/** text eol=lf`）。此前在 `core.autocrlf=true` 下，每次
  检出都会把已提交的 `lib/**` 改写成 CRLF，于是任何分支切换或合并都会让整个产物目录以"仅行尾差异"
  显示为已修改。该状态从未被提交过，但它让每棵树看起来都是脏的，并且会掩盖真实的产物变更。

### Added

- Bundle patch 的**阴性对照**契约钉桩：patch 中一旦设置退役配置键即失败（按"键赋值行"判定，注释里
  仍可点名该键），并要求在线的 `estimatorCatalogRoute` 开关保持接线。

### Tests

- 客户端座位契约补充了老宿主降级钉桩：未声明该 seat 的宿主会在槽边界拒绝注册，`apply()` 必须吞掉该
  拒绝并告警，而不是把全部设置入口一起弄丢。

## 0.5.2 - 2026-09-20

### Changed

- **退役**人工审查管线（review gate，beta）。其语义由"建议"取代：收益模型仍按"整批一次
  mutation"定价，但它算出的分带（`profitable` / `high-impact` / `slow-payback` /
  `unpriceable` / `not-worth-it`）现在只作为 `reduction-advice` 审计记录发布，并在 advisor
  报告路由上留一份快照——绝不扣留、延迟或改写任何 reduction。该 gate 与本功能自身的要求
  （缩减不阻断自动处理）相矛盾，且在出厂默认下（`reviewMode` 开 + 4000 token 高影响阈值
  对 8192 token 的 fresh 门槛）会把整批 fresh 100% 改道进人审，等于让选择开启它的用户失去
  自动路径。建议阈值改为模块常量（α `0.1`、高影响 `4000` token）：没有任何路径依据它们
  行动，因此不再作为配置项。
- 随 gate 一并移除：审查队列及其 `storageDomain` 适配器、进程级注册表、
  `review-queue` / `review-decide` 两条 HTTP 路由与 `reviewQueueRoute` 部署开关、
  `shell.overlay` 客户端浮窗、`reviewMode` / `reviewTimeoutTurns` /
  `cacheHitDiscountAlpha` / `reviewHighImpactTokens` 四个 settings 键，以及
  `review-outcome` 审计类型。这四个键在**两个解码器**中仍被接受但被忽略——既有配置文档
  （线上即带 `reviewMode: false`）照常加载、设置卡照常渲染——且永不进入已解析的 policy。
  只读路由 `GET .../advisor-report` 额外提供 `lastAdvice`。

### Added

- 退役的回归钉桩：一条宿主集成测试用**当年会全量改道的那套配置**（`reviewMode: true`、
  `reviewHighImpactTokens: 1`）断言 fresh 批次**照常落地**并附带 `high-impact` 建议记录；
  另一条弃用契约测试在运行时解析器与浏览器解码器两侧钉死"接受但忽略"。

### Rollback

- 回退到仍带 gate 的最后一个版本：`npm dist-tag add
  dsh-context-compression-improved@0.5.1 dsh-0.1.5 --registry https://registry.npmjs.org/`，
  然后 `dsh plugin --profile web add dsh-context-compression-improved@0.5.1`。

## 0.5.1 - 2026-09-20

### Fixed

- 同一 identity 的并发 preset-overlay 组装在 Windows 上不再失败：发布改为按目标路径串行，
  且当原子 rename 仍然竞争失败时，会先确认目标文件已带有本 staging 文件的
  `{mtimeMs, size}` standing key 才判定发布成功。Windows 的 `MoveFileEx` 会把这种竞争
  失败报成 `EPERM`/`EBUSY`，而 POSIX `rename` 只是覆盖目标——这曾导致并发启动会话时
  `standingKeyFor()` 抛错。目标不匹配时仍会明确失败，静默复用世代依旧被禁止。
- 一并修复了长期掩盖该问题及其它预存红灯的发布门禁与测试：packed smoke 中陈旧的标识符与
  已退役的审计 reason、过期的客户端 inject 断言，以及仅 Windows 触发的 spawn 陷阱
  （`git` 与多行 `node -e` 脚本经 `cmd.exe` 转发会被改写参数）。

## 0.5.0 - 2026-09-20

### Added

- 建议型相关度 advisor（仅统计与建议，默认关闭）：每个 turn 边界以 fire-and-forget 方式
  运行一次 pass——从最近的 `todo/write` 事件总结尾部任务语义（无 todolist 时回退到最近
  用户文本）、对历史 tool-result 候选做"内容+注释语义 ↔ 当前任务"的增量相关度打分、并
  计算前缀腐化度（prefix-decay，按 characterPressure 加权的相关度均值取反）。低相关的
  旧段标记为 `recertified`，仅作为后续 history 激进化的建议输入——本轮没有任何决策路径
  消费它，且 advisor 输出绝不抑制、延迟或改写任何本应落地的 reduction（有专项不变量测试
  钉死）。经 `presetOptions.advisor*` settings 键配置（`advisorMode` `''|'host'|'direct'`，
  默认 `''`；direct 通道复用 estimator 端点；`SideChannel` 新增可选 overrides 参数，
  共享传输层而不共享配置）。可观测性：新增 `advisor-outcome` 审计记录（content-free，
  每阶段一条：summary / scoring / decay）与只读 HTTP 路由
  `GET .../advisor-report?sessionId=`（部署级 opt-in 开关 `advisorReportRoute`，与 review
  路由同骨架）。本轮刻意不提供客户端 UI。

## 0.4.0 - 2026-09-20

### Fixed

- 插件不再依赖路由 model id：全部规划闸门改按字符基准决策（Unicode code points，
  经 `characterPressure` / `pressureCost`），不再以 exact tokenizer 计数为前提，
  因此未内建 tokenizer 的路由（线上 `deepseek-flash`）重新能落地改写而不是静默跳过。
  token 阈值键名与数值全部保留（按既有 4.0 字符/token 约定换算，冻结 profile 基线零改动）；
  token 数值降级为遥测，由 rewrite 审计记录新增的 `measurementBasis` 字段如实区分
  （`exact-tokenizer` 与 `characters`，派生时写 `tokenizerId: 'characters'` /
  `tokenizerRevision: 'chars-per-token-4.0'`）。回滚：确认无后续改动依赖本提交后再执行
  `git revert 7a1972a` 整体恢复旧闸门。

### Changed

- runtime 包并入 selector 包：一次安装即可获得完整栈，仓库根目录即为安装面
  （`name`、`main`、`types`、`exports`（含 `./pruner`、`./invariant`）、`dependencies`、`dsh`），
  工具链、脚本与 CI 一并收敛为单包。已真机验证的 estimator-catalog 路由注册（双前缀、受保护的
  双通道激活、按请求解析服务、可检索的生命周期日志）重放到本线，并新增宿主侧守门；`ab2175a`
  降级为 `z.any()` 的 settings schema 已还原，每日 Custom 默认值重新下发。
- 在本分支适配官方 DeepSeek Harness `v0.1.5-rc.2`。全部 `@deepseek-ai/dsh-*` 开发依赖与 e2e 官方宿主清单从 `0.1.1-rc.2` 升至 `0.1.5-rc.2`（cordis `4.0.2`、schemastery `3.18.2`），含新的拆分包（`dsh-session-projection`、`dsh-session-persistence`、`dsh-atomic-write`、`dsh-home-paths`、`dsh-sandbox` 等）与 `dsh-client-store` 客户端栈。
- Surface 替换操作改用 v3 的 `startSeq`/`endSeq` 形状与品牌化 `SessionSeq`；`compaction/prune` 清单保留持久化的 `start`/`end` 字段。surface node 事件改为按 seq 查找而非数组下标。
- 客户端 bundle 不再引用已移除的 `@deepseek-ai/dsh-client-runtime`：settings 类型改自 `@deepseek-ai/dsh-client-ui-settings`，会话 hooks 合并自 `@deepseek-ai/dsh-client-ui-session`。两份 package manifest 与 `dsh.plugin.json` 声明 `engines.dsh >=0.1.5-alpha.1 <0.2.0-0`。
- Harness 0.1.5 不再向浏览器暴露会话 `agentPreset`，客户端无法再识别 Minimal 会话；选择器保持可选，旧的不可用横幅不再出现。
- 测试套件按 0.1.5 语义更新：cordis 插件启动需要 `.await()`，Token Meter 需要预先挂载 `SessionProjectionRegistry`，assistant 事件携带 `stream: []`，settings 命名空间为普通字符串。

### 修复

- 估计器卡片在 Harness 宿主通道上不再要求 API Key。选择宿主通道后只显示实时供应商/模型下拉框，并标出当前真正生效的路由（显式覆盖优先，否则跟随会话默认模型）；既不显示密钥输入框，也不再有第二个手填模型输入——端点地址、模型文本框与只写密钥均只属于直连端点通道。
- `presetOptions` 改为按路径写入。此前整段写入会替换整个分节，导致再改动估计器的任何一个字段（供应商、模型、端点）都会删掉 `estimatorMode` 及其余全部覆盖值——估计器被静默关回关闭状态，而面板却报告保存成功。现在每个字段只写自己，`undefined` 只清除指名的那一个字段，且 confirm-on-write 校验的是同一组字段而非仅校验通道。
- 新增回归覆盖：`packages/selector/tests/preset-options-write.client.spec.ts`（按路径写入、保留同级字段、显式清除、空改动不写、未提交写入的报错）与 `packages/selector/tests/estimator-channel.client.spec.tsx`（各通道字段、目录下拉框、手填回退）。

### 新增

- 正交的代码骨架压缩门（`codeSkeleton.enabled`，默认关闭）：超大源码类工具结果首次曝光时，可保留导入与声明的骨架——省略函数体并保留错误行——失败时回退到原头部裁剪。这道门独立于所有 Profile，且以精确 tokenizer 测量为前提。
- 选择器设置区内新增该门的开关，附简体中文与英文文案。
- 新增段的浏览器/运行时解码对齐测试、`saveCodeSkeleton` 的 confirm-on-write 契约测试，以及全文档 parity 矩阵扩展。

### 变更

- 新增 ESLint 平铺配置基线（`pnpm lint`，CI 同步强制）与 `pnpm test:watch` TDD 环路；清理死导入，并修复 lint 基线暴露的两处错误处理路径。
- 本仓库现为 `WilliamShi666/dsh-context-compression-selector` 的改进版 fork；文档提供英、简中、日、韩四种语言。
## 0.18.0-rc.1 (pre-release, 2026-12-01)

### 本预发版修复

- **0.2.x 宿主上 turn-tail 卡从未真正落盘。** `Session.append()` 拒绝从 `session/event` 观察者里重入写入（`session append cannot reenter while another append is being published`），而沉降/turn-tail 执行器正是在 `turn/end` 观察者内同步发布 manifest + 替换消息。真实会话里连续两次记录到 `decision:"skipped", reason:"manifest-failed: session append cannot reenter…"`，每次都丢弃一张 57,075 → 3,234 tok（95%）的卡。
- 修法是时序而非策略：`src/runtime/append-defer.ts` 把发布推到下一个微任务（宿主清掉 `appending` 标志之后、下一步 derive 历史之前）。两处观察者侧写入都覆盖：`turn/end`（噪声折叠 + 尾卡）与 `compaction/end`（summary locator 重写）。单会话至多一个待执行任务，异常仍走原有 fail-open 通道。
- 由 `tests/runtime/append-defer.spec.ts` 钉死：先复现宿主守卫，再断言落地时序、同 key 不叠加、异常进 sink。

逐 turn 预摘要 → 装配式压缩（计划 `turntail-compaction-takeover`），可选，默认关闭。

### 新增

- 新引擎入口 `dsh-context-compression-improved/compaction`：**只**重写 `summarize`，replay/durable marker/锁/计价/shrink 断言全部继承 `@deepseek-ai/dsh-compaction-basic`。仅当 `digestEnabled` 为真时 overlay 行的 `name` 才切到它；关闭时该行与宿主逐字一致。
- 后台逐 turn 预摘要：摄取 → 去噪（噪声 mask、错误逐字）→ 配对安全切块 → 有界辅助调用 → 以 `Message.id` 集合为键的持久 JSONL 缓存。在 `turn/end` 之后入队，队列深度 1，会话释放即 abort。
- 压缩时装配：覆盖门限（`digestCoverageMin`）、已有 checkpoint 逐字直通、错误行逐字尾块、以及"宁可回落宿主摘要也不提交更大摘要"的 shrink 保护。
- 命令 `/ctx-compact [dry|now|auto|status]` 与 `/ctx-digest [status|run [n]|pause|resume|clear]`（无 `commands` 服务的宿主上静默缺席）。
- 六个持久化 `sediment` 键，默认全中性：`digestEnabled`、`digestProviderKind`、`digestChunkMaxTokens`、`digestConcurrency`、`digestCoverageMin`、`digestBudgetMs`。

### 说明

- 装配结果刻意**不带** `llmStreamCall` 标记：装配可能零次或多次调用模型。
- `/ctx-compact dry` 零写盘；`/ctx-compact now` 忽略缓存但已有 checkpoint 仍逐字直通。
