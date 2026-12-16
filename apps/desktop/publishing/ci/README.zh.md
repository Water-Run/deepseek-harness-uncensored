---
description: "DSHU 桌面版的发布方式及仓库保留的上游工作流。"
---

# DSHU 发行自动化

[English](README.md) | 中文

## 概述

DSHU 通过 [GitHub Releases](https://github.com/Water-Run/deepseek-harness-uncensored/releases) 发布已验收的安装包和更新文件。[本地构建](../../packaging/README.zh.md)将产物保留在打包机上。收集、核验和发布步骤见[分发流程](../README.zh.md#distribution)。

## 上游工作流

[Publish Desktop](../../../../.github/workflows/desktop-publish.yml) 和 [Rollout](../../../../.github/workflows/desktop-rollout.yml) 要求使用上游的 `master` 分支。DSHU 使用 `main` 开发。请勿为 DSHU 触发这两个工作流或配置上游云服务凭据。

仓库保留了[上游发布工具](../../../desktop-publisher/README.zh.md)。[已停用的桌面发布命令](../README.zh.md#retired-upstream-tools)会提示迁移后退出。[旧版运行器手册](https://github.com/Water-Run/deepseek-harness-uncensored/blob/e96efd6cae57215faed4010b066a783975de238d/apps/desktop/publishing/ci/README.md)仅供查阅上游部署历史。
