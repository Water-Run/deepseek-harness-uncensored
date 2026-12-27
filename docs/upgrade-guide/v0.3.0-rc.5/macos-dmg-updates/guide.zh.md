---
kind: upgrade-guide
description: "macOS 更新索引改为直接列出 DMG，DSHU 2026.11.23.0 需要手动升级。"
---

# macOS 使用 DMG 更新

[English](guide.md) | 中文

## 变更

`latest-mac.yml` 中的 macOS arm64 条目直接指向 DMG。发布附件不再包含 macOS ZIP 和对应的差分块索引。macOS 版 DSHU `2026.11.23.0` 自动更新依赖 ZIP，`2026.11.24.3` 及之后的版本使用 DMG。

## 迁移

1. 在 macOS 上打开「关于」核对版本。若仍使用 `2026.11.23.0`，退出 DSHU，从[最新发行页](https://github.com/Water-Run/deepseek-harness-uncensored/releases/latest)下载 `DSHU-<版本>-mac-arm64.dmg`。
2. 核对 DMG 的 SHA-256 与发行说明一致。打开磁盘映像，替换「应用程序」中的旧应用，保留原有用户资料。
3. 启动 DSHU，在「关于」核对新版本并打开已有会话。若有同步更新文件的脚本，请改从 `latest-mac.yml` 的 `files[0]` 读取 DMG 文件名与 SHA-512。
