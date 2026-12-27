---
kind: upgrade-guide
description: "自定义智能体与客户端会话实现需要支持恢复已有队列。"
---

# 继续发送停止后保留的消息

[English](guide.md) | 中文

## 变更

`Agent` 新增必需方法 `wake(): void`。内置驱动器可以直接处理队列，无需插入新消息。网页客户端通过 `session/resumeQueue` 提交 `sessionId`。队列已经清空时也会确认接收请求。该确认不代表轮次已经执行完毕。

## 迁移

1. 在自定义智能体中实现 `wake()`。保持原有消息顺序，同时只允许一个驱动器运行。智能体已销毁或队列为空时忽略调用。取消或维护完成后重新检查队列。
2. 在客户端会话实现中补上 `resumeQueue()`，将对应操作传给输入框。没有会话时传入 `undefined`。单独检查 `session/resumeQueue` 权限。LiveShare 只允许所有者恢复队列。
3. 运行 `pnpm run typecheck`。在两条消息排队期间停止当前轮次，清空草稿后点击“继续发送队列”，确认两条消息各发送一次且顺序不变。
