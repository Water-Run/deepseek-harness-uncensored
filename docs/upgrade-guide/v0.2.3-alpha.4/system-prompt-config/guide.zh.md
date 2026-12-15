---
kind: upgrade-guide
description: "系统提示插件解析后的 TypeScript 配置使用可实时更新的角色字段。"
---

# 读取解析后配置中的当前角色文本

[English](guide.md) | 中文

## 变更

`@deepseek-ai/dsh-system-prompt` 导出的 `Config` 类型中，解析后的 `personaPrefix` 和 `personaSuffix` 现在都是 `Volatile<string>`。直接用这个类型保存原始字符串的 TypeScript 调用方需要调整类型标注。YAML 中仍使用字符串。启用配置热重载后，修改任一字段会在当前会话的下一轮生效。

## 迁移

1. 在 TypeScript 配置构造代码中，将原始配置的类型改为 `NonNullable<Parameters<typeof SystemPrompt.Config>[0]>`，保留已有字符串。
2. 直接创建服务时，传入 `SystemPrompt.Config(input)` 的结果。组装提示时，通过 `config.personaPrefix.get()` 或 `config.personaSuffix.get()` 读取当前值。
3. 对调用方运行类型检查，再修改运行中配置的任一字段，确认下一轮使用新文本且 SDK 连接保持可用。
