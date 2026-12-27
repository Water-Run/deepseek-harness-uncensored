---
kind: upgrade-guide
description: "Windows 智能体终端被接管后，交还时需要确认。终端静默时返回推断空闲状态。"
---

# 在 Windows 确认交还终端

[English](guide.md) | 中文

## 变更

智能体终端在 Windows 上运行时，`inspectForeground()` 返回 `undefined`。用户接管后，即使屏幕显示 shell 提示符，`handBack` 在 `confirmed: false` 时也会返回 `needs-confirmation`。侧栏终端持续静默 `idleSilenceMs` 后会返回 `inferred_idle`。

## 迁移

1. 只在用户确认后，才用 `confirmed: true` 再次调用 `handBack`。用户取消时由用户继续控制终端。
2. 在 `terminal_send` 返回后，先核对预期输出再关闭终端。静默时命令仍可能在运行。
3. 在 Windows 智能体终端中输入文字，取消交还，确认智能体无法写入。随后确认交还，检查下一次输入是否送达当前程序。
