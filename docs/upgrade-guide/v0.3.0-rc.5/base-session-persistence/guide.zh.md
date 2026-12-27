---
kind: upgrade-guide
description: "停用所有持久化后端的自定义 profile 需要明确选择会话的存储方式。"
---

# 为基础组合中随应用启动的智能体配置存储

[English](guide.md) | 中文

## 变更

基础组合等待 `sessionPersistence` 就绪后再启动 `session-data-persisted`。以前，在 `agent-loop.config.agents` 声明的智能体可能早于后端启动，任务结束后会话没有保存。自定义 profile 若停用 JSONL 又未提供替代后端，现在可能导致智能体工厂一直等待存储。内置 profile 已包含后端。

## 迁移

1. 检查 profile 及其补丁中的 `session-persistence-jsonl`。保留该条目，或者先安装提供 `sessionPersistence` 的后端（例如 `@deepseek-ai/dsh-session-persistence-sqlite`），再停用 JSONL。需要保留数据时沿用原存储路径。
2. 如果确实只想在内存中保存会话，将 `session-data-persisted` 条目的 `inject` 明确设为 `[]`，并停用所有 `sessionPersistence` 提供方。这些会话在进程退出时消失。
3. 用 `dsh` 启动该 profile，确认配置的智能体可以运行。使用持久化存储时，关闭进程后按 ID 重新打开测试会话。
