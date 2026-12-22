---
kind: upgrade-guide
description: "开启敏感操作确认后，首次进入网安模式必须输入声明，默认 Web 配置不再加载目标保护设置。"
---

# 网安首次确认与可选目标设置

[English](guide.md) | 中文

## 变更

原先，首次进入网安模式的确认框会显示保护状态，启用境内网站保护时可以免填声明。现在，无论如何配置服务，都必须在确认框中输入授权声明。规则变更不会重置倒计时或清空草稿。模式页保留独立代理，移除了规则编辑和准入审计入口。已保存的规则、审计数据和显式挂载的服务保持不变。

## 迁移

1. 同步更新 Host 和客户端。看到确认框时，输入 Host 显示的声明并等待倒计时结束。取消会保留当前模式。
2. 停止读取 `SecurityEntryState`、`SecurityEntryChallenge` 和 `security-entry/required` 错误详情中的 `protection`，移除对 `security-entry/changed` 的重试。用户输入签发的 `declaration` 后，将输入内容传给 `confirmSecurityEntry`。
3. 使用所有者 API 的配置需挂载一次 `@deepseek-ai/dsh-target-protection/settings`。[可选 Web 配置](../../../../apps/cli/config/examples/target-protection.yml)已包含此项。保留已有的受控服务和数据库路径。改从 `@deepseek-ai/dsh-target-protection/types` 导入 `SecurityProtectionStatus`。以所有者身份调用 `targetProtectionSettings.get` 核对规则和实际挂载的路由。
