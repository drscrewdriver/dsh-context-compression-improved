# @bdd-source: packages/selector/src/runtime/denoise/segment-trace.ts
# @bdd-anchor: SegmentVerdict
# @bdd-anchor: SegmentTraceReason
# @bdd-anchor: SegmentTrace
# @bdd-anchor: SegmentTraceDraft
# @bdd-anchor: MAX_SEGMENT_LINES_PER_SESSION
# @bdd-anchor: segmentTracePath
# @bdd-hash: bcfc77187ce1

Feature: runtime/denoise/segment-trace
  作为本仓维护者
  我需要 packages/selector/src/runtime/denoise/segment-trace.ts 的对外行为被规格化描述
  以便该文件的公开契约被改动时能先被门禁拦下

  Scenario: 【现状】runtime/denoise/segment-trace 的导出面与锚点一致
    Given 源码文件 "packages/selector/src/runtime/denoise/segment-trace.ts" 存在于当前工作树
    And 其导出面包含 `SegmentVerdict`、`SegmentTraceReason`、`SegmentTrace`、`SegmentTraceDraft`、`MAX_SEGMENT_LINES_PER_SESSION`、`segmentTracePath`
    When 运行本仓门禁测试（含 bdd-anchors 核对）
    Then 镜像 bdd/packages/selector/src/runtime/denoise/segment-trace.feature 的锚点与源码导出一一对应

  Scenario: 【现状】runtime/denoise/segment-trace 的镜像与源码同 commit 维护
    Given 源码文件 "packages/selector/src/runtime/denoise/segment-trace.ts" 的内容指纹记录在镜像头部
    When 源码被修改而镜像未随之重生成
    Then `npm run bdd:check` 列出该镜像漂移并退码 1
