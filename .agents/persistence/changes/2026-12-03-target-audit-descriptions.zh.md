---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-03-target-audit-descriptions

[English](2026-12-03-target-audit-descriptions.md) | 中文

## 概述

会话准入审计事件类型兼容仅含指纹的历史记录，也兼容带有可读目标和对端说明的记录。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

```yaml persistence-change
schemaVersion: 1
id: 2026-12-03-target-audit-descriptions
baseline: false
changes:
  - root: "event:target/admission"
    previous: "2026-11-05-target-admission"
    after: "8c3913646d7d1cce13d34dc0cd98f0ca98e230acecdcdfe7fb120f927d2f7165"
    decision: same-version
```

<a id="compatibility"></a>
## 兼容性

V4 读取端保留原始事件数据，包括缺失的字段、显式 null 和文本说明。写入端继续写入这两个字段。能识别 target/admission 的读取端保留审计数据，审计事件不产生模型消息。读取第一版审计数据库时，缺失的说明返回 null，原有指纹保持一致。

<a id="verification"></a>
## 验证

V4 编解码测试读回已保存审计样本中的三种记录。审计库升级测试覆盖两个字段均缺失的第一版记录。v2026.11.24.3 写入普通和 zstd 两种会话。当前读取端分别续写并重新打开，旧版读取端回读的续写事件逐项一致。

<a id="dev-note"></a>
## 开发备注

无。
