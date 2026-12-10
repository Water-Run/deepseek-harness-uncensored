---
kind: upgrade-guide
description: "OpenCode Go 预设提供新版 Go 聊天模型目录，并从供应商获取新增聊天模型。"
---

# 刷新 OpenCode Go 聊天模型

[English](guide.md) | 中文

## 变更

OpenCode Go 预设原先继承 pi-ai 随包的列表。默认目录现已包含 GLM-5.4、Kimi K3.1 Pro 和 Qwen4 Max。获取可用模型时会查询 Go 公开目录并筛选聊天模型。决策与嵌入模型使用独立接口。[OpenCode Go 文档](https://opencode.ai/docs/console/go/#models)

## 迁移

1. 升级后，在模型设置中打开 OpenCode Go。使用默认目录的路由会自动显示新增模型。
2. 如果路由已保存显式模型列表，获取可用模型，勾选所需条目并保存，然后在会话的模型选择器中核对模型 ID。
