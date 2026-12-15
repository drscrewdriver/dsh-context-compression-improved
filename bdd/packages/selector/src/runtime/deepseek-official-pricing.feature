# @bdd-source: packages/selector/src/runtime/deepseek-official-pricing.ts
# @bdd-anchor: DEEPSEEK_OFFICIAL_PRICE_CATALOG_VERSION
# @bdd-anchor: DEEPSEEK_OFFICIAL_PRICE_CHECKED_AT
# @bdd-anchor: DeepSeekPriceCurrency
# @bdd-anchor: DeepSeekPriceBand
# @bdd-anchor: DeepSeekPriceApiRoute
# @bdd-anchor: OfficialDeepSeekModelId
# @bdd-hash: d5ceedf9771f

Feature: runtime/deepseek-official-pricing
  作为本仓维护者
  我需要 packages/selector/src/runtime/deepseek-official-pricing.ts 的对外行为被规格化描述
  以便该文件的公开契约被改动时能先被门禁拦下

  Scenario: 【现状】runtime/deepseek-official-pricing 的导出面与锚点一致
    Given 源码文件 "packages/selector/src/runtime/deepseek-official-pricing.ts" 存在于当前工作树
    And 其导出面包含 `DEEPSEEK_OFFICIAL_PRICE_CATALOG_VERSION`、`DEEPSEEK_OFFICIAL_PRICE_CHECKED_AT`、`DeepSeekPriceCurrency`、`DeepSeekPriceBand`、`DeepSeekPriceApiRoute`、`OfficialDeepSeekModelId`
    When 运行本仓门禁测试（含 bdd-anchors 核对）
    Then 镜像 bdd/packages/selector/src/runtime/deepseek-official-pricing.feature 的锚点与源码导出一一对应

  Scenario: 【现状】runtime/deepseek-official-pricing 的镜像与源码同 commit 维护
    Given 源码文件 "packages/selector/src/runtime/deepseek-official-pricing.ts" 的内容指纹记录在镜像头部
    When 源码被修改而镜像未随之重生成
    Then `npm run bdd:check` 列出该镜像漂移并退码 1
