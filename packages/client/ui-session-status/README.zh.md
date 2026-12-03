---
kind: package-reference
description: "通过 sessionStatus Remote 命名空间共享保存在 Host 内存中的会话阅读提醒。"
---

# @deepseek-ai/dsh-client-ui-session-status

[English](README.md) | 中文

## 概述

本包在 Web Host 上记录会话的已读位置和手动未读标记。订阅者收到按权限过滤的完整状态和后续变化。Host 运行期间可以共享阅读状态，服务重新加载时记录清零。阅读状态独立于会话历史和模型请求。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)

<a id="use-this-package"></a>
## 使用本包

从会话行的右键菜单选择**标为已读**或**标为未读**。已连接的浏览器页面会共享结果，刷新后会恢复 Host 当前的阅读状态。可见且有焦点的主视图会在收到轮次内容后确认已读。标记失败时保留原状态。
Web bundle 挂载 `ctx.sessionStatus`。`sessionStatus/follow` 首先发送调用方可访问的会话的完整阅读状态。调用 `sessionStatus/mark` 时传入会话 ID 和操作。Host 在查询冷会话前检查会话权限，并在修改记录前再次检查。权限变更后，订阅者重新建立订阅。

<a id="understand-the-implementation"></a>
## 理解实现

Client 插件通过 `ctx.uiSession.sessionStatus` 或 `useSessionStatus` 读取运行状态、优先级最高的待处理请求和未读的已完成轮次。未读轮次的失败标记会保留到确认已读。撤销阅读权限时，浏览器会清除持有的 Host 阅读记录。

Host 记录服务启用期间完成的轮次，既有历史初始为已读。`read` 清除手动标记，将已读位置推进到指定轮次。`acknowledge` 推进已读位置并保留手动标记。`unread` 设置手动标记并保留已读位置。

<a id="model-experience"></a>
## 模型体验

阅读记录不增加工具、提示词或会话事件。

#### KV Cache 影响

无。模型请求独立于阅读状态。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

阅读状态保存在 Host 内存中。永久删除会话会清除其阅读记录，已连接的浏览器会同步清除。重启 Host 或重新加载服务会清空记录。已归档会话的菜单不提供标记操作。

### 开发备注

见 [Host 协议测试](tests/status.host.spec.ts)。
