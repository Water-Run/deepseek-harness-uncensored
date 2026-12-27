---
kind: upgrade-guide
description: "区分代码评审工具缺失、未登录和网络故障。"
---

# 处理代码评审工具缺失

[English](guide.md) | 中文

## 变更

找不到 `gh` 或 `glab` 时，实验性 Forge 提供方在 `ForgeReadiness.state` 和 `ForgeFailure.code` 中返回 `tool-missing`。旧版可能返回 `unavailable` 或提示登录。

## 迁移

1. 在穷举判断中加入 `tool-missing`。提示用户在运行宿主的机器上安装 GitHub CLI 或 GitLab CLI，或修正配置中的可执行文件路径。
2. 仅在 `unauthenticated` 时提供登录操作。工具可用后再重试读取。
