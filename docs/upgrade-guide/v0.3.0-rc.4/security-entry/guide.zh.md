---
kind: upgrade-guide
description: "开启敏感操作确认后，首次进入网安模式必须输入声明，同时移除目标保护包与可选配置。"
---

# 网安首次确认与移除目标保护

[English](guide.md) | 中文

## 变更

原先，首次进入网安模式的确认框会显示保护状态，启用境内网站保护时可以免填声明。现在，无论如何配置服务，都必须在确认框中输入授权声明。模式页保留独立代理，移除了规则编辑和准入审计入口。本次变更已彻底移除 `@deepseek-ai/dsh-target-protection` 包、`native/target-guard`、`apps/cli/config/examples/target-protection.yml` 配置，以及 `@deepseek-ai/dsh-experimental-computer-use-cua-driver-native` 和 `@deepseek-ai/dsh-experimental-inspector` 的 `./protected` 入口。已有 v4 会话日志中的历史 `target/admission` 事件仍可无损读取，不进入模型历史。

## 迁移

1. 同步更新 Host 和客户端。看到确认框时，输入 Host 显示的声明并等待倒计时结束。取消会保留当前模式。
2. 停止读取 `SecurityEntryState`、`SecurityEntryChallenge` 和 `security-entry/required` 错误详情中的 `protection`，移除对 `security-entry/changed` 的重试。用户输入签发的 `declaration` 后，将输入内容传给 `confirmSecurityEntry`。
3. 从自定义 `cordis.yml` 或 profile patch 中移除 `@deepseek-ai/dsh-target-protection*`、`target-protection.yml`、`targetProtectionSettings/*` 调用和 `./protected` 提供方条目，然后重启 `dsh`，确认配置加载不再出现缺包报错。
