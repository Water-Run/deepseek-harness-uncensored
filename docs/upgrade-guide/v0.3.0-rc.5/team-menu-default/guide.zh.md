---
kind: upgrade-guide
description: "模型菜单会保存新会话的团队协作偏好，仅在支持委派时生效。"
---

# 设置新会话的团队协作默认值

[English](guide.md) | 中文

## 变更

模型菜单先保存当前会话的团队模式，再把 `agent-team.defaultEnabled` 写入配置。新建且能够委派的根会话在第一步前读取该选项。其他已有会话保留原有选择。如果只有默认值保存失败，界面会单独提示。

## 迁移

1. 若只希望某个会话启用团队协作，在其中开启后，新建根会话并关闭开关。重启后，检查原会话和另一个新会话的状态。
2. 原始选项使用 `@deepseek-ai/dsh-agent-team` 的 `Config` 类型。构造函数和 `ctx.plugin` 仍接受 `defaultEnabled?: boolean`。
3. 让 TypeScript 推断 `TeamService.Config(options)` 的返回类型，或使用 `ReturnType<typeof TeamService.Config>`。用 `resolved.defaultEnabled.get()` 读取实时值。直接调用 `agentTeams.setEnabled` 仍只修改当前会话树。
