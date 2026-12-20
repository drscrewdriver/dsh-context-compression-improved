# @bdd-source: packages/selector/src/runtime/lean/band.ts
# @bdd-anchor: LEAN_DEFAULT_RATIO
# @bdd-anchor: LEAN_DEFAULT_RETAIN
# @bdd-anchor: LEAN_DEFAULT_HEADROOM
# @bdd-anchor: LEAN_MIN_RETAIN
# @bdd-anchor: LEAN_MIN_SPAN
# @bdd-anchor: LEAN_RETAIN_FLOOR_FRACTION
# @bdd-hash: 3196874d2a45

Feature: runtime/lean/band
  作为本仓维护者
  我需要 packages/selector/src/runtime/lean/band.ts 的对外行为被规格化描述
  以便该文件的公开契约被改动时能先被门禁拦下

  Scenario: 【现状】runtime/lean/band 的导出面与锚点一致
    Given 源码文件 "packages/selector/src/runtime/lean/band.ts" 存在于当前工作树
    And 其导出面包含 `LEAN_DEFAULT_RATIO`、`LEAN_DEFAULT_RETAIN`、`LEAN_DEFAULT_HEADROOM`、`LEAN_MIN_RETAIN`、`LEAN_MIN_SPAN`、`LEAN_RETAIN_FLOOR_FRACTION`
    When 运行本仓门禁测试（含 bdd-anchors 核对）
    Then 镜像 bdd/packages/selector/src/runtime/lean/band.feature 的锚点与源码导出一一对应

  Scenario: 【现状】runtime/lean/band 的镜像与源码同 commit 维护
    Given 源码文件 "packages/selector/src/runtime/lean/band.ts" 的内容指纹记录在镜像头部
    When 源码被修改而镜像未随之重生成
    Then `npm run bdd:check` 列出该镜像漂移并退码 1
