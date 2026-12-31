---
kind: upgrade-guide
description: "macOS 更新索引改为直接列出 DMG，且 2026.12.25.0 及之前的 macOS 版本需手动覆盖升级一次。"
---

# macOS 使用 DMG 更新

[English](guide.md) | 中文

## 变更

`latest-mac.yml` 中的 macOS arm64 条目直接指向 DMG。发布附件不再包含 macOS ZIP 和对应的差分块索引。`2026.12.25.0` 及之前公开发布的 macOS 版本均为未签名构建，默认写入随版本变化的 `cdhash` 指定要求（designated requirement），会导致 Squirrel.Mac 在自动更新时拒绝新包（[#74](https://github.com/Water-Run/deepseek-harness-uncensored/issues/74)），且 `2026.11.23.0` 另依赖 ZIP。自 `2026.12.31.0` 起，未签名构建写入稳定的应用标识指定要求，升级至该版本后，后续版本均可直接通过 DMG 自动更新而无需 ZIP。

## 迁移

1. 在 macOS 上打开「关于」核对版本。若仍使用 `2026.12.25.0` 及之前的版本，退出 DSHU，从[最新发行页](https://github.com/Water-Run/deepseek-harness-uncensored/releases/latest)下载 `DSHU-<版本>-mac-arm64.dmg`。
2. 核对 DMG 的 SHA-256 与发行说明一致。打开磁盘映像，替换「应用程序」中的旧应用，保留原有用户资料。
3. 启动 DSHU，在「关于」核对新版本并打开已有会话。若有同步更新文件的脚本，请改从 `latest-mac.yml` 的 `files[0]` 读取 DMG 文件名与 SHA-512。
