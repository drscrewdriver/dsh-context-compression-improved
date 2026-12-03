# 设置界面信息架构预案（settings-ia）

> 目标：回答「之前为了简单调压缩门限而堆出来的开关排布能不能退休」，并给出合并旧功能、重新分配设置项、以及三种可选排布的落地预案。
> 线框图（SVG 源 + PNG）：`fig1-current` / `fig2-ladder` / `fig3-matrix` / `fig4-threshold` / `fig5-migration`，由 `gen_svgs.py` 生成（改文案后重跑即可）。

---

## 1. 现状盘点（实证，非印象）

设置页只有**一个**注册点：`settings.section`，id `context-compression`，order 17（`packages/selector/src/client/index.ts:403`）；同一个组件又被 `plugins.bundle.config` 复用（`index.ts:443`），所以任何改版必须同时成立两处。

区块顺序（`client/settings-section.tsx:173-265`）：

| # | 区块 | 形态 | 代码 |
|---|------|------|------|
| 1 | 标题 + 描述 | 文本 | `settings-section.tsx:175` |
| 2 | LLM 使用提示（可「我已知晓」隐藏） | 告警横幅 + localStorage 开关 | `:71-121` |
| 3 | 引导重启 + 引导面板 | 按钮 + 首次展开面板 | `:180-189` |
| 4 | Profile 网格 · 10 张卡 | 2 列 × 5 行，`min-height:112px` | `:191-205`，`COMPRESSION_PROFILES` in `profiles.ts:2` |
| 5 | Auto Compact 触发水位 | 数字框 + 风险提示 + 独立保存按钮 | `CompressionProfileControls.tsx:178` |
| 6 | 代码骨架压缩 | 卡片 + 下拉开/关 | `:305` |
| 7 | 轮尾沉降 | 卡片 + 下拉开/关 + 端点行 | `:340` |
| 8 | 回合末意图摘要 | 卡片 + 下拉开/关 | `:252` |
| 9 | 压缩监控悬浮面板 | 卡片 + 下拉开/关 | `:285` |
| 10 | 估计器（可选） | 通道/供应商/模型/端点/Key | `EstimatorControls.tsx:73` |
| 10' | 估计器未激活 | **纯说明空卡** | `EstimatorControls.tsx:40` |
| 11 | 省钱统计卡 | 只读 | `savings-card.tsx` |
| 12 | 价格目录声明 | 一行文本 | `:255` |
| 13 | Custom / PTC 编辑器 | 条件渲染的大表单 | `CustomPolicyEditor.tsx` |

合计 12–14 个区块、0 个分组、0 处折叠；一屏 ~2,400px，Custom 展开后 >3,800px。

---

## 2. 结论：可以退休，但退休的是「排布」，不是「能力」

原话「简单调整压缩门限的开关排布」= 第 5 项那张数字框卡片 + 第 6~9 项那四张 on/off 卡。判定如下：

| 判定 | 对象 | 理由 | 去处 |
|------|------|------|------|
| **退休（形态）** | Auto Compact 阈值卡的「数字框 + 保存按钮」 | 阈值是连续量，滑杆即控件即回显；独立保存按钮是 localStorage 时代的手感 | 变成 **B · 触发水位**：滑杆 + 三档快捷 + 生效芯片，拖动即写入（防抖 600ms） |
| **合并** | 第 6~9 项 4 张 on/off 卡 | 正交布尔门，4 张卡 ≈ 720px，换成一张 8 行表 ≈ 260px | **C · 能力开关** 矩阵，每行 = 名称 + ? 说明 + 开关 |
| **退休** | 估计器未激活空卡（`EstimatorInactiveNotice`） | 锁由档位决定，却画在能力区；用户看到的是「功能缺失」 | 锁标画在 TokenPilot 档位卡上 + 能力表里置灰一行「切到 X 解锁」 |
| **降级** | LLM 费用提示横幅 | 内容和估计器/折叠端点同一件事，却隔了 8 个区块 | **D · 路由与费用** 组顶部状态条（绿/黄点 + 一句话），展开看细则；`dsh.llm-notice.cci.hidden.v1` 键退休 |
| **降级** | 引导面板 | 首次有价值，之后长期占位 | 首次自动展开，之后收进右上角 `?` |
| **上提** | 省钱统计卡 | 这是用户最想先看到的数字 | **状态头** 芯片（净节省 / 上下文占用 / 当前档位 / 路由灯），明细仍留抽屉 |
| **重组** | 10 张 Profile 卡 | 平铺无分组，只有一句 detail，看不出「换档会改动哪几个开关」 | **A · 档位**：常规 / 实验 / 对照 三组；卡片直接写「换档会改变什么」；其余折叠 |
| **保留** | Custom / PTC 编辑器 | 真实需求（手工编排阶段） | **E · 高级**，默认折叠，组尾放保存/重置 + 二次确认 |
| **归位** | 价格目录声明 | 与费用相关 | D 组脚注 |

**关键点：没有任何能力被删。** 删掉的是「一能力一卡片」的排布方式。

---

## 3. 顺带能清掉的旧东西（有证据）

### 3.1 死代码：7 个模块 523 行，无任何 import/export

```
runtime/presets.ts          76   ← PresetTier / ALL_PRESETS / loadPresets 全是孤儿（F7 遗留，与 COMPRESSION_PROFILES 重复）
runtime/update-checker.ts   90   ← 只被 presets.ts 引用
runtime/watchlist.ts        82
runtime/conflict-detect.ts  53
client/CutTimeline.tsx     112
client/FieldTooltip.tsx     49   ← 留用：新设计正需要「字段说明」
client/SettingsGroup.tsx    61   ← 留用：可折叠组 + modifiedCount 徽标，已实现未接线
```

两个「留用」很有意思：新设计要的两个件早就写好了，只是从没接上——说明折叠分组本来就是原计划。

### 3.2 配置键有写通道、没界面（5 组）

| 键 | 现状 | 建议落点 |
|----|------|----------|
| `minNetGain` | `profiles.ts:592`，只被 `pruner.ts:3459` 读 | E · 高级（0 = 关闭） |
| `zeroCopy` | `profiles.ts:597`，无写入方 | E · 高级 |
| `updateCheck` | `profiles.ts:601`，无写入方（对应死模块） | E · 高级，或随死代码一起删 |
| `cardMerge` + 3 阈值 | `profiles.ts:605`，runtime 有实现 | C · 能力开关一行 + 行内展开 |
| `advisor*`（6 个） | `profiles.ts:424-429`，`preset-options.ts` 有写通道，无控件 | D · 路由与费用 |

迁移策略：**先只读展示现值**（打「来自 JSON」标记），再开放写入；不改任何运行时语义。

### 3.3 门限散落 3 处（+1 处纯文字回显）

1. 全局数字框（`AutoCompactThresholdControls`）
2. 每档 Profile 隐含的触发值/目标（`runtime/presets.ts` 的档位表在 `pruner` 侧）
3. Custom 编辑器每阶段 `trigger`/`target`（Fresh + Aggregate）
4. 压缩弹层的一行 `summaryHint`（`CompressionProfileControls.tsx:110`）

四处说的是同一个数，却没有任何一处同时显示「当前生效值」。→ 统一到 B 组一处可写、三处回显。

---

## 4. 新信息架构（推荐：方案 A · 三阶递进）

```
状态头（档位 · 水位 · 净节省 · 路由灯 · ?）
A · 档位        常规 / 实验 / 对照（默认展开常规；其余折叠）
B · 触发水位    滑杆 + 70/80/85 快捷 + 生效芯片 + 联动说明
C · 能力开关    8 行矩阵（折叠）
D · 路由与费用  估计器 / 折叠端点 / advisor / 价格 / LLM 提示条（折叠）
E · 高级        Custom·PTC / minNetGain / zeroCopy / 更新检查 / 重置导入导出（折叠）
```

首屏（状态 + A + B）≈ 700px；剩余三层各一行，总共不到 200px。

### 备选方案 B（宽屏）：左栏分组导航 + 右侧能力矩阵
见 `fig3-matrix`。优点：矩阵每行可带「实测省了多少 token」，设置页变效果页；缺点：设置页要引入第二级导航，和宿主其它分节的单列风格打架。**折中：A 的 C 组内部就用这张矩阵，但不加左栏导航。**

---

## 5. 设置界面的 6 条方法（都能指到本插件的代码）

1. **三阶递进（Ladder）**：一屏只回答三件事——我现在是什么档 / 它花了多少省了多少 / 我要改哪一个。其余全部折叠，且折叠状态持久化（`SettingsGroup` 已实现 localStorage 记忆）。
2. **状态即控件（Status-as-Control）**：把只读状态与可写控件合并。「估计器：未配置」就是通道选择器的默认项；「生效 80% · 已保存」长在滑杆旁，而不是另起一行提示。
3. **矩阵代替卡片堆（Matrix over Cards）**：正交布尔门天生是表格。加一张卡的边际成本是 ~180px + 一条新文案；加一行的成本是 44px。
4. **锁，而不是空卡（Lock, not Empty）**：依赖档位的能力，锁标画在档位卡上，能力表里置灰 + 给解锁路径。永不渲染「本功能在你当前档位不可用」的独立卡片。
5. **分组带摘要（Group with Badge）**：组标题右侧放「2 项已改」「宿主模型」这类徽标，解决「我上次改了什么」。`SettingsGroup.modifiedCount` 已写好，接上即可。
6. **危险动作分离（Destructive apart）**：重置自定义策略、清除 API Key、关闭零拷贝这类动作放组尾 + 二次确认，绝不与日常控件相邻。

补两条次要的：设置页顶部加一个按控件名搜索的输入框（10 个档位 + 8 行开关已足够多）；会话级覆盖入口（`/ctx-summary on|off` 已存在）做成状态头右侧的「会话覆盖」芯片。

---

## 6. 实施顺序（不破坏运行时语义）

| 阶段 | 内容 | 验收 |
|------|------|------|
| P0 | 删死代码 5 个模块（`presets/update-checker/watchlist/conflict-detect/CutTimeline`），保留 `FieldTooltip`/`SettingsGroup` | `pnpm typecheck` + `vitest` 全绿；`pnpm verify:release` |
| P1 | 结构改造：状态头 + A/B/C/D/E 五组；4 张 on/off 卡 → 矩阵；阈值卡 → 滑杆 | 两处注册点（`settings.section` / `plugins.bundle.config`）都渲染正常；旧 localStorage 值能读；保存路径仍是原有 `save*` 回调 |
| P2 | 空态卡退休：锁标 + 置灰行；LLM 提示降级为 D 组状态条（保留 `我已知晓` 到 P3 再删） | 非 TokenPilot 档位下能看到解锁路径；`llm.hostWarning` 仍可见 |
| P3 | 5 组无 UI 键：先只读回显（带「来自 JSON」），再开放写入 | 写后 `decode*` 校验通过；拒绝非法值时降级为只读提示 |
| P4 | 汉化/10 语 key 同步、README/CHANGELOG、截图（`screenshots.json`） | 10 个 locale 无缺键（现有 locale 校验测试） |

风险点：① 组件被两处复用，改版必须在 bundle 卡里也成立；② `settings.section` 依赖 eager-bound `tNav`，新分组标题不要懒取 locale；③ 滑杆「拖动即写」必须防抖 + 失败回滚，宿主 set 是逐路径 op（见 `preset-options.ts` 的整段替换事故注释）。

---

## 7. 一句话回答

**能退休，而且该退休。** 那套排布是「压缩门限还只有一两个旋钮」时期的产物，现在插件已有 10 个档位、8 个正交能力、5 组只藏在 JSON 里的配置键——继续一张卡一个开关，只会让第 11 个功能无处安放。把 4 张开关卡并成 1 张矩阵、把阈值散落的 3 处收成 1 根滑杆、把自解释的空卡换成档位上的锁，设置页就从「调参清单」变成「当前状态 + 一个要改的旋钮」。
