---
kind: upgrade-guide
description: "进程内分叉提供方收到父会话日志的截止位置，当前步骤不在继承范围内。"
---

# 子智能体分叉时继承已完成的步骤

[English](guide.md) | 中文

## 变更

分叉现在能读取同一轮中较早的工具结果。正在进行的步骤和同批工具调用只保留在父会话。恢复子会话时沿用创建时的历史，已保存的子会话仍保留原来的继承范围。

## 迁移

1. 构造 `ContinuableCreateRequest` 时提供必需的 `parentEnd: SessionLogOffset`。管理器在首次等待前确定该位置。分叉提供方读取从零开始、到该位置之前的原始事件。全新启动的提供方省略 `seed`。
2. 用 `inheritedEventCount` 区分父会话历史和子会话新增的标记、轮次结束事件及队列清理记录。待发送的消息留在父会话中。
3. 运行 `pnpm exec vitest run packages/subagent/subagent-fork-in-process/tests`，确认第二步启动的分叉能看到第一步的结果，且不会处理父会话的排队消息。
