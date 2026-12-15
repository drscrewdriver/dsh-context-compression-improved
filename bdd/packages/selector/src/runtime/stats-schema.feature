# @bdd-source: packages/selector/src/runtime/stats-schema.ts
# @bdd-anchor: STATS_SCHEMA_VERSION
# @bdd-anchor: CCI_STATS_APPLICATION_ID
# @bdd-anchor: OFFICIAL_SESSION_QUERY_APPLICATION_ID
# @bdd-anchor: SWITCH_SEARCH_APPLICATION_ID
# @bdd-anchor: STATS_DB_PATH_SEGMENTS
# @bdd-anchor: StatsClaimKind
# @bdd-hash: 91691a3c51db

Feature: runtime/stats-schema
  作为本仓维护者
  我需要 packages/selector/src/runtime/stats-schema.ts 的对外行为被规格化描述
  以便该文件的公开契约被改动时能先被门禁拦下

  Scenario: 【现状】runtime/stats-schema 的导出面与锚点一致
    Given 源码文件 "packages/selector/src/runtime/stats-schema.ts" 存在于当前工作树
    And 其导出面包含 `STATS_SCHEMA_VERSION`、`CCI_STATS_APPLICATION_ID`、`OFFICIAL_SESSION_QUERY_APPLICATION_ID`、`SWITCH_SEARCH_APPLICATION_ID`、`STATS_DB_PATH_SEGMENTS`、`StatsClaimKind`
    When 运行本仓门禁测试（含 bdd-anchors 核对）
    Then 镜像 bdd/packages/selector/src/runtime/stats-schema.feature 的锚点与源码导出一一对应

  Scenario: 【现状】runtime/stats-schema 的镜像与源码同 commit 维护
    Given 源码文件 "packages/selector/src/runtime/stats-schema.ts" 的内容指纹记录在镜像头部
    When 源码被修改而镜像未随之重生成
    Then `npm run bdd:check` 列出该镜像漂移并退码 1
