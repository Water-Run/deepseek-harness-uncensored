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

桌面发布用 `deliver` 收集五个安装包。传入一次 `--auxiliary DSHU-<版本>-win-x64.exe.blockmap=<源文件>`，再用四次 `--feed` 分别传入各平台的 `latest*.yml`。Linux x64 索引必须与 DEB 和 RPM 两个包完全匹配。用 `--notes-file <草稿>` 将更新摘要写入索引。

`deliver` 保留 macOS 构建索引的版本、日期和更新说明，从收集到的 arm64 DMG 生成下载文件名、大小和 SHA-512。不要传入构建产出的 ZIP 和对应的差分块索引。发行说明中须提示 `2026.11.23.0` 及 `2026.12.25.0`（含）之前未签名版本的 [macOS 手动 DMG 升级步骤](../../../docs/upgrade-guide/v0.3.0-rc.5/macos-dmg-updates/guide.zh.md)。

`deliver:github --from <收集目录> --out <新目录> --notes-file <草稿>` 校验 10 个桌面附件及已收集的 Android 包，从 Windows EXE 重新计算并比对差分块索引，全部通过后生成上传目录。正文使用生成的 `release-notes.md`，仅上传 `upload-files.txt` 中相对于该目录的路径。正文列出每个安装包的校验值。同版发布 Android 时，将 `prepare.py --release` 生成的 APK 以 `--artifact android-arm64=<apk>` 传给 `deliver`。收集器拒绝未签名和调试签名的包，因为已安装的应用只接受同一签名密钥的更新。旧参数 `--bridge` 也使用这套完整清单。

发布后在仓库根目录执行 `node scripts/acceptance/verify-release.mjs --tag v<版本> --from <收集目录>`。脚本逐个比对本地文件和公开摘要，下载四份索引并与安装包回执核对。各平台的更新发现、下载和安装分别验收。参见[发布事故复盘](../../../.agents/requirements/2026-12-06-release-failure-review.md)。

<a id="retired-upstream-tools"></a>

## 已停用的官方工具

`apps/desktop/scripts` 下的旧发布入口会在读取部署配置或凭据前提示迁移至 GitHub Releases，随后以退出码 1 结束。仓库保留了独立的[上游发布工具](../../desktop-publisher/README.zh.md)。

停止调用 `upload-target.ts`、`publish-desktop-ci.ts`、`publish-installed-update.ts`、`rollback-desktop-channel.ts`、`retain-desktop-ci.ts`、`resolve-desktop-publish-ci.ts`、`resolve-retained-desktop-publish-ci.ts`、`archive-desktop-ci.ts`、`publish-desktop-rollout-ci.ts`、`publish-website-ci.ts`、两个 `preflight-desktop-publish*.mjs` 入口及 `upload-with-credentials.ps1`。已有本地安装包和验收记录不会被移除。DSHU 不复用原下载域名、存储桶、云密钥或发布路由文件。

本仓库按 [DSHU 分发流程](#distribution)发布。[CI 状态](ci/README.zh.md)列出了保留的上游工作流。
