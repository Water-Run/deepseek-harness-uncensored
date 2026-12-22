---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-22-retry-audit-observations

[English](2026-12-22-retry-audit-observations.md) | 中文

## 概述

登记既有 refusal/retry 审计事件的两个可选观测字段 shape 和 rescueEffort。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

```yaml persistence-change
schemaVersion: 1
id: 2026-12-22-retry-audit-observations
baseline: false
changes:
  - root: "event:refusal/retry"
    previous: "2026-12-03-alpha3-message-attribution"
    after: "972951224e574a3ce4e264857d47c7c76f0ef2dcc146e23616d838be34ea5b00"
    decision: same-version
```

<a id="compatibility"></a>
## 兼容性

V4 读取端继续按原义读取 turn、arm、verdict 和 chars。两个字段不改变回放，也不触发续跑。旧记录没有这两项，新读取端保留缺失状态。旧读取端可以忽略新增字段，原轮次的记录含义不变。

<a id="verification"></a>
## 验证

packages/guard/refusal-retry/tests/refusal-retry.spec.ts 的审计记录用例分别向内存会话写入两种事件，并核对原字段。独立的压缩用例确认服务商只调用一次且没有新增重试记录。

<a id="dev-note"></a>
## 开发备注

无。
