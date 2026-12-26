---
kind: upgrade-guide
description: "Linux arm64 的 Debian 包调整了应用目录，使用绝对路径的脚本需要更新。"
---

# Linux arm64 应用目录

[English](guide.md) | 中文

## 变更

arm64 的 Debian 包安装到 `/opt/DeepSeekHarnessUncensored`。旧包安装到 `/opt/DeepSeek Harness Uncensored`。Chromium 启动 SUID 沙箱助手时可能截断含空格的路径。包名、命令、桌面菜单名称和用户数据位置保持不变。Linux x64 安装目录不变。

## 迁移

1. 用包管理器升级 arm64 DEB。请保留旧应用目录，交给包管理器处理。
2. 将自定义快捷方式和脚本里的 `/opt/DeepSeek Harness Uncensored/` 绝对路径改为新目录，或直接调用 `/usr/bin/deepseek-harness-uncensored`。
3. 运行 `readlink -f /usr/bin/deepseek-harness-uncensored`，确认输出为 `/opt/DeepSeekHarnessUncensored/deepseek-harness-uncensored`。从桌面菜单打开应用，确认可以查看已有对话。
