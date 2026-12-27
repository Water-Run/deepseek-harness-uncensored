---
kind: upgrade-guide
description: "直接调用 SystemPrompt 时，身份标识、运行时上下文和工具顺序使用可动态更新的配置值。"
---

# 读取可动态更新的系统提示词选项

[English](guide.md) | 中文

## 变更

`@deepseek-ai/dsh-system-prompt` 的 `Config` 解析后，`includeHarnessIdentity`、`includeRuntimeContext` 和 `toolOrder` 现在都是 `Volatile` 值。更新时服务及其已注册的内容保持可用。YAML 仍可使用普通布尔值和数组。

## 迁移

1. 直接调用构造函数前，用 `SystemPrompt.Config(options)` 解析普通选项。组装请求时，用 `.get()` 读取当前值。加载器传来的配置可以直接使用。
2. 自定义工具顺序必须包含且只包含一个 `<unlisted-tools>`。省略 `toolOrder` 或将其设为 `null` 可恢复按名称排序。重复配置或缺少标记会使首次加载失败。运行中出现这类问题时，服务会发出警告并沿用上次有效顺序。
3. 运行 `pnpm run typecheck`，在同一 SDK 连接的两轮请求之间修改顺序。确认下一次请求使用新顺序，且会话 ID 保持不变。
