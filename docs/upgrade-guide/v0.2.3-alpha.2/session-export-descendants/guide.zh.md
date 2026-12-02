---
kind: upgrade-guide
description: "会话 ZIP 导出会递归收集委派的子代理，独立旁问和普通分叉需分别下载。"
---

# 单独导出旁问和普通分叉

[English](guide.md) | 中文

## 变更

此前，使用 `includeDescendants=true` 请求 ZIP 时，记录了所选会话为父会话的旁问或普通分叉也可能进入归档。现在，导出程序在每一层只收集日志头标有 `origin: 'subagent'` 的子会话。每个 ZIP 包含其收录日志引用的附件。

## 迁移

1. 要归档独立会话，请使用它自己的会话 ID 请求 `/api/session.export?sessionId=<id>&includeDescendants=true`。
2. 检查 ZIP 根目录中的 JSONL 日志头，确认 ID 与请求的会话相符。`subagents/` 中的日志属于该会话委派的子代理，以及这些子代理继续委派的后代。
