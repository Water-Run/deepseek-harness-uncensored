---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-03-action-cards-and-workspace

[English](2026-12-03-action-cards-and-workspace.md) | 中文

## 概述

登记 V4 会话格式中的动作卡片决策和工作目录变更。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

```yaml persistence-change
schemaVersion: 1
id: 2026-12-03-action-cards-and-workspace
baseline: false
changes:
  - root: "event:action-cards/decision"
    previous: null
    after: "492fa1aa4c50b0476e236570fe9865de7959d2a4eeffc044ec47dcedf02909ec"
    decision: same-version
  - root: "event:workspace-root/change"
    previous: null
    after: "025f11632cd02aaecc23a46c3b5bf43b9009d88293ed9b35ccbc1139d73334dc"
    decision: same-version
```

<a id="compatibility"></a>
## 兼容性

日志中出现这两种事件时，读取端必须识别它们。当前读取端可恢复事件数据。无法识别相应事件的 V4 读取端会在回放前拒绝该会话。没有这些事件的旧会话沿用原有的卡片和目录历史。

<a id="verification"></a>
## 验证

V4 编解码测试分别写入并读回这两种事件，验证旧词表会拒绝读取。动作卡片投影测试和已存工作目录测试覆盖事件回放。

<a id="dev-note"></a>
## 开发备注

无。
