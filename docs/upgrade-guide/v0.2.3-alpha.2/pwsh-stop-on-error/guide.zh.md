---
kind: upgrade-guide
description: "PowerShell 工具遇到未处理的 PowerShell 错误时，会在下一条语句前停止并返回失败。"
---

# 在命令里处理预期的 PowerShell 错误

[English](guide.md) | 中文

## 变更

本地和沙箱 PowerShell 执行器以及持久化 `pwsh` 工具都会在每次命令开始时设置 `$ErrorActionPreference = 'Stop'`。向只读变量赋值失败后，命令会在后续语句使用旧值之前停止。在持久会话中，即使此前的原生程序返回了 0，工具也会报告这次错误和退出码 1。

## 迁移

1. 读取可选输入前，先确认它是否存在。预期会发生且能够恢复的 PowerShell 错误，可在相应操作处用 `try`/`catch` 处理。
2. 如果后续步骤依赖某个原生程序成功执行，请先检查其退出码。执行递归删除前，仍需核对解析后的目标路径。
