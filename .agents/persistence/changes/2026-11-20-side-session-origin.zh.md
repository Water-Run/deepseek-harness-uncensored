---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-11-20-side-session-origin

[English](2026-11-20-side-session-origin.md) | 中文

## 概述

V4 JSONL Session 读取器接受并保留导入日志中的 `origin: side`。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

```yaml persistence-change
schemaVersion: 1
id: 2026-11-20-side-session-origin
baseline: false
changes:
  - root: "JsonlHeaderLine"
    previous: "2026-09-11-initial"
    after: "80182de7c81ace88aba710f01dd7c66e10412a5e42645fe11d647c8eb237f3b2"
    decision: same-version
  - root: "SessionHeader"
    previous: "2026-09-16-session-format-v4"
    after: "5bd0c9671b79261f42e5a47a308f7e5c7e15926a80e4a6e137a8bc66e70db09c"
    decision: same-version
```

<a id="compatibility"></a>
## 兼容性

V4 JSONL 读取器接受并保留三种情况：缺少 `origin`、`subagent` 和 `side`。V2 和 V3 格式只接受缺少 `origin` 或标记为 `subagent` 的头部。只接受 `subagent` 的旧版读取器遇到显式 `side` 值时，会在读取事件前拒绝该日志。本地 `/side` 创建仍沿用现有头部和权限规则。

带有 `side` 的头部可以记录父会话。单凭该标记不能将会话判为委派子会话，也不能随父会话删除或导出。使用独立 Session ID 的导入日志可以单独列出并按其 ID 打开。


<a id="verification"></a>
## 验证

V4 和 V2 编解码器测试覆盖头部往返，并检查 V2 头部拒绝该标记。JSONL Zstandard 测试覆盖普通与 Zstandard 压缩日志的列出、重新打开和追加，并检查原有字节保持一致。会话控制器和归档测试覆盖带父会话记录和独立 ID 的导入日志。


<a id="dev-note"></a>
## 开发备注

会话控制器和日志上传头部也使用 `SessionOrigin` 类型。判断是否为委派子会话时，调用方必须明确比较 `origin` 是否等于 `subagent`。
