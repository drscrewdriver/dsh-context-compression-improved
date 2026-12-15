# @bdd-source: packages/selector/src/runtime/digest/assemble.ts
# @bdd-anchor: ASSEMBLE_TARGET_RATIO
# @bdd-anchor: ASSEMBLE_HARD_RATIO
# @bdd-anchor: ASSEMBLE_MAX_ERROR_LINES
# @bdd-anchor: AssembleInput
# @bdd-anchor: AssembleDeps
# @bdd-anchor: AssembleOutcome
# @bdd-hash: 18433e51d840

Feature: runtime/digest/assemble
  作为本仓维护者
  我需要 packages/selector/src/runtime/digest/assemble.ts 的对外行为被规格化描述
  以便该文件的公开契约被改动时能先被门禁拦下

  Scenario: 【现状】runtime/digest/assemble 的导出面与锚点一致
    Given 源码文件 "packages/selector/src/runtime/digest/assemble.ts" 存在于当前工作树
    And 其导出面包含 `ASSEMBLE_TARGET_RATIO`、`ASSEMBLE_HARD_RATIO`、`ASSEMBLE_MAX_ERROR_LINES`、`AssembleInput`、`AssembleDeps`、`AssembleOutcome`
    When 运行本仓门禁测试（含 bdd-anchors 核对）
    Then 镜像 bdd/packages/selector/src/runtime/digest/assemble.feature 的锚点与源码导出一一对应

  Scenario: 【现状】runtime/digest/assemble 的镜像与源码同 commit 维护
    Given 源码文件 "packages/selector/src/runtime/digest/assemble.ts" 的内容指纹记录在镜像头部
    When 源码被修改而镜像未随之重生成
    Then `npm run bdd:check` 列出该镜像漂移并退码 1
