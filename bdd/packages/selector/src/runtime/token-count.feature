# @bdd-source: packages/selector/src/runtime/token-count.ts
# @bdd-anchor: ExactTokenizerTokenCount
# @bdd-anchor: UnavailableTokenCount
# @bdd-anchor: TokenizerEstimateTokenCount
# @bdd-anchor: TokenCount
# @bdd-anchor: CanonicalTextTokenCounter
# @bdd-anchor: unavailableTokenCount
# @bdd-hash: ef6386c4b6f6

Feature: runtime/token-count
  作为本仓维护者
  我需要 packages/selector/src/runtime/token-count.ts 的对外行为被规格化描述
  以便该文件的公开契约被改动时能先被门禁拦下

  Scenario: 【现状】runtime/token-count 的导出面与锚点一致
    Given 源码文件 "packages/selector/src/runtime/token-count.ts" 存在于当前工作树
    And 其导出面包含 `ExactTokenizerTokenCount`、`UnavailableTokenCount`、`TokenizerEstimateTokenCount`、`TokenCount`、`CanonicalTextTokenCounter`、`unavailableTokenCount`
    When 运行本仓门禁测试（含 bdd-anchors 核对）
    Then 镜像 bdd/packages/selector/src/runtime/token-count.feature 的锚点与源码导出一一对应

  Scenario: 【现状】runtime/token-count 的镜像与源码同 commit 维护
    Given 源码文件 "packages/selector/src/runtime/token-count.ts" 的内容指纹记录在镜像头部
    When 源码被修改而镜像未随之重生成
    Then `npm run bdd:check` 列出该镜像漂移并退码 1
