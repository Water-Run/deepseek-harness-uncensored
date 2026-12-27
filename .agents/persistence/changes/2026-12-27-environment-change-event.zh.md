---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-27-environment-change-event

[English](2026-12-27-environment-change-event.md) | 中文

## 概述

新增必读事件 environment/change，记录会话跟随的本地环境 ID。工作区注册表保存有序目录列表。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

```yaml persistence-change
schemaVersion: 1
id: 2026-12-27-environment-change-event
baseline: false
changes:
  - root: "event:environment/change"
    previous: null
    after: "720aefd2d82ed70bd3a7093188afe277772270dfebdf9b7fe7d4b01403965fda"
    decision: same-version
```

<a id="compatibility"></a>
## 兼容性

没有本事件的 V4 日志仍可打开。会话最初不跟随环境，直到某轮开始时可按工作区归属或存活的父会话确定环境。事件本身不授予文件访问权限。缺少 environment/change 定义的旧读取器在读取或追加前拒绝该必读事件。已保留的 V4 数据和会话头不变。

<a id="verification"></a>
## 验证

pnpm exec vitest run packages/session/session-persistence-jsonl/tests/current-event-admission.spec.ts packages/session/session-environment/tests packages/session/session-persistence/tests/storage-contract.spec.ts --maxWorkers=3 通过 74 项测试。从读取器可识别的事件集合中去掉该事件后，读取和追加均被拒绝，存储字节保持不变。当前读取器随后成功读取同一份日志。

<a id="dev-note"></a>
## 开发备注

无。
