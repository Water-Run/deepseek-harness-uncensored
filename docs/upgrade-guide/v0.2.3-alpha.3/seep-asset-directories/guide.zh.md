---
kind: upgrade-guide
description: "自定义 Seep 资料目录必须使用常规文章文件和普通目录。"
---

# 使用普通目录存放 Seep 参考文本

[English](guide.md) | 中文

## 变更

Seep 索引原先会读取链接指向的 Markdown 文件和语料根目录。现在，`assetRoot`、语料根或语料目录内出现符号链接或 Windows 目录联接时，索引会停止。此变更影响使用自定义资料目录的安装。

## 迁移

1. 将 `assetRoot` 设为普通目录的绝对路径，在其中放置 `kb`、`softseep` 和 `exe-reverse` 三个目录。
2. 把需要的参考文本以常规文件形式放入对应目录。重新加载插件，检索一篇已知文章的标题，确认索引可以打开。
