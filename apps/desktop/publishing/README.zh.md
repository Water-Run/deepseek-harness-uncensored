---
description: "DSHU 发行目标及原官方发布工具停用后的迁移说明。"
---

# DSHU 发布

[English](README.md) | 中文

## 概要

DSHU 使用[自己的 GitHub Releases](https://github.com/Water-Run/deepseek-harness-uncensored/releases)。构建安装包不会上传文件或创建发行标签。DSHU 产品版本与内嵌 DSH 引擎版本独立。

<a id="distribution"></a>

## 分发

使用[打包命令](../packaging/README.zh.md)准备并校验本地产物。每次交付保留源码提交、产品与引擎版本、编译时间、摘要和验证结果。未签名检查包与签名发行包分别记录，修改文件名不代表通过发行验收。

正式发布用 `deliver` 收集五个安装包。用三次 `--auxiliary <发布名>=<源文件>` 分别传入 macOS ZIP、对应的 `.zip.blockmap` 和 Windows 的 `.exe.blockmap`，用四次 `--feed` 传入各平台的 `latest*.yml`。Linux x64 索引中的 DEB 和 RPM 必须与待上传的两个文件完全匹配。 用 `--notes-file <草稿>` 将更新摘要写入静态索引。macOS 索引保留旧客户端使用的 ZIP 字段，另在 `dshuInstaller` 中记录 DMG 的文件名、大小和 SHA-512。

`deliver:github --from <收集目录> --out <新目录> --notes-file <草稿>` 在 12 个附件全部通过校验后生成上传目录。正文使用生成的 `release-notes.md`，仅上传 `upload-files.txt` 中相对于该目录的路径。正文列出五个安装包的校验值，上传清单还包含七个更新文件。旧参数 `--bridge` 也使用这套完整清单。

发布后在仓库根目录执行 `node scripts/acceptance/verify-release.mjs --tag v<版本> --from <收集目录>`。提供收集目录才能比对全部 12 个附件的摘要，并将 macOS ZIP 与更新索引核对。各平台的更新发现、下载和安装分别验收。参见[发布事故复盘](../../../.agents/requirements/2026-12-06-release-failure-review.md)。

<a id="retired-upstream-tools"></a>

## 已停用的官方工具

`apps/desktop/scripts` 下的旧发布入口会在读取部署配置或凭据前提示迁移至 GitHub Releases，随后以退出码 1 结束。仓库保留了独立的[上游发布工具](../../desktop-publisher/README.zh.md)。

停止调用 `upload-target.ts`、`publish-desktop-ci.ts`、`publish-installed-update.ts`、`rollback-desktop-channel.ts`、`retain-desktop-ci.ts`、`resolve-desktop-publish-ci.ts`、`resolve-retained-desktop-publish-ci.ts`、`archive-desktop-ci.ts`、`publish-desktop-rollout-ci.ts`、`publish-website-ci.ts`、两个 `preflight-desktop-publish*.mjs` 入口及 `upload-with-credentials.ps1`。已有本地安装包和验收记录不会被移除。DSHU 不复用原下载域名、存储桶、云密钥或发布路由文件。

本仓库按 [DSHU 分发流程](#distribution)发布。[CI 状态](ci/README.zh.md)列出了保留的上游工作流。
