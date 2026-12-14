# @bdd-source: packages/selector/src/runtime/digest-command.ts
# @bdd-anchor: DIGEST_COMMAND_NAME
# @bdd-anchor: DIGEST_COMMAND_USAGE
# @bdd-anchor: DigestCommandArgs
# @bdd-anchor: DIGEST_RUN_DEFAULT
# @bdd-anchor: DIGEST_RUN_MAX
# @bdd-anchor: parseDigestCommandArgs
# @bdd-hash: 32d7ce4d51e9

Feature: runtime/digest-command
  作为本仓维护者
  我需要 packages/selector/src/runtime/digest-command.ts 的对外行为被规格化描述
  以便该文件的公开契约被改动时能先被门禁拦下

  Scenario: 【现状】runtime/digest-command 的导出面与锚点一致
    Given 源码文件 "packages/selector/src/runtime/digest-command.ts" 存在于当前工作树
    And 其导出面包含 `DIGEST_COMMAND_NAME`、`DIGEST_COMMAND_USAGE`、`DigestCommandArgs`、`DIGEST_RUN_DEFAULT`、`DIGEST_RUN_MAX`、`parseDigestCommandArgs`
    When 运行本仓门禁测试（含 bdd-anchors 核对）
    Then 镜像 bdd/packages/selector/src/runtime/digest-command.feature 的锚点与源码导出一一对应

  Scenario: 【现状】runtime/digest-command 的镜像与源码同 commit 维护
    Given 源码文件 "packages/selector/src/runtime/digest-command.ts" 的内容指纹记录在镜像头部
    When 源码被修改而镜像未随之重生成
    Then `npm run bdd:check` 列出该镜像漂移并退码 1
