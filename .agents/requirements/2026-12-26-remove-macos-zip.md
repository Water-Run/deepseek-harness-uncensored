# 下一版起移除 macOS 更新 ZIP 与 `.zip.blockmap`

记录日期：2026-12-26。状态：**已决策，待随发行脚本改造实施**。

## 结论

- **从下一个正式版起不再发布 `DSHU-<版本>-mac-arm64.zip` 和 `DSHU-<版本>-mac-arm64.zip.blockmap`**，发行附件由 12 件收敛为 **10 件**：五个安装包（Windows x64 EXE、macOS arm64 DMG、Linux x64 DEB/RPM、Linux arm64 DEB）+ `DSHU-<版本>-win-x64.exe.blockmap` + 四个 `latest*.yml`（若届时明确不再需要 Windows 差分块索引，可另行评审）。
- **最后一个（也是唯一一个）依赖 `.zip` 的已发布版本是 `v2026.11.23.0`**（首发版）。从 `v2026.11.24.3` 起，macOS 客户端均已改走 `DmgMacUpdater`，直接下载 `.dmg` 并在本地通过 `hdiutil`、`codesign` 和 `ditto` 转为临时 `squirrel-update.zip` 交给 Squirrel.Mac 安装，不再下载发布页的 `.zip`。
- **`v2026.12.25.0`**（当前 Latest）是最后一个随 Release 附带 `.zip` 及 `.zip.blockmap` 的已发布版本。本文中的“下一个版本”在 `2026.12.26.0` 正式发版前指 `2026.12.26.0` 正式版；若 `2026.12.26.0` 沿用已收集的 12 附件方案发布，则从其后的下一个正式版起执行。

## 各已发布版本兼容性核查

以下结论核对自各发布标签的 `apps/desktop/src/update-coordinator.ts`、`apps/desktop/src/updates/github-release.ts` 及 GitHub Release 上实际发布的 `latest-mac.yml`：

| 已发布版本 | macOS 更新路径 | 对移除 `.zip`（`latest-mac.yml` 改为指向 `.dmg`）的影响 |
| --- | --- | --- |
| `v2026.11.23.0` | 原生 `electron-updater`（无 `DmgMacUpdater` / `GithubInstallerProvider`），只读 `latest-mac.yml` 并下载 `DSHU-<版本>-mac-arm64.zip` | **不兼容自动更新**。用户需手动下载一次对应版本的 `.dmg` 覆盖安装（与[单更新源升级指南](../../docs/upgrade-guide/v0.2.2-rc.5/single-update-feed/guide.zh.md)一致）。 |
| `v2026.11.24.3`–`v2026.11.29.0` | `DmgMacUpdater` + `GithubInstallerProvider`，仅调用 GitHub REST API 解析 Release 正文 `dshu-installers-v1` 下载 `.dmg` | **无影响**，完全不读 `latest-mac.yml` 或 `.zip`。 |
| `v2026.12.05.0`–`v2026.12.07.0` | 主路径调用 REST API 下载 `.dmg`；仅在 REST API 失败时回退 `latest-mac.yml` | **主路径无影响**。这两版的 `feedUpdateInfo` 对 `file.url` 直接执行 `new URL(file.url)`，原本就无法解析相对文件名的 `.zip`，改列相对文件名的 `.dmg` 无退化。 |
| `v2026.12.12.2`–`v2026.12.19.0` | 主路径调用 REST API 下载 `.dmg`；回退路径读 `latest-mac.yml`（同时接受文件名和完整 URL） | **无影响且回退恢复可用**。原仅列 `.zip` 时回退会返回 `undefined`；改列 `.dmg` 后回退可直接匹配到 `DSHU-<版本>-mac-arm64.dmg`。 |
| `v2026.12.25.0` | 主路径先读静态 `latest-mac.yml`，失败或无法识别 DMG 时回退 REST API 下载 `.dmg` | **兼容**。`feedUpdateInfo` 仅在 `feed.files[0].url` 等于 `DSHU-<版本>-mac-arm64.zip` 时才依赖 `dshuInstaller`；`latest-mac.yml` 直接列 `DSHU-<版本>-mac-arm64.dmg`（无需 `.zip` 或 `dshuInstaller`）时，主路径即可直接下载 `.dmg`。 |

说明：Linux arm64 只发布 `DSHU-<版本>-linux-arm64.deb`，从未附带 `.zip`；需要移除的仅是 macOS arm64 的更新 `.zip` 及其 `.zip.blockmap`。

## 实施时需同步修改的文件

- `apps/desktop/scripts/release-layout.ts`：将 `feeds['latest-mac.yml']` 从 `['mac-arm64.zip']` 改为 `['mac-arm64.dmg']`，从 `blockmaps` 中移除 `'mac-arm64.zip.blockmap'`，同步调整 `dshuInstaller` 校验。
- `apps/desktop/scripts/collect-release.ts`：停止要求传入 macOS `.zip` 与 `.zip.blockmap`；生成 `latest-mac.yml` 时直接将 `path`、`sha512` 和 `files` 指向收集到的 `DSHU-<版本>-mac-arm64.dmg`（可不再写 `dshuInstaller`），并更新 `auxiliary` 文件名校验提示。
- `apps/desktop/scripts/stage-github-release.ts`：将 `extras` 收敛为仅含 `blockmaps`（不含 `mac-arm64.zip`），同步更新 `bridge` 注释与校验。
- `apps/desktop/scripts/verify-public-installers.ts` 与 `scripts/acceptance/verify-release.mjs`：按 10 件附件集合（不含 `mac-arm64.zip` 和 `mac-arm64.zip.blockmap`）校对公开 Release，并直接从 `latest-mac.yml` 校验 `DSHU-<版本>-mac-arm64.dmg`。
- `apps/desktop/src/updates/github-release.ts`：按需清理旧版仅含 `.zip` 索引的兼容分支（若仍需解析历史版本的 `latest-mac.yml` 测试用例则先保留解析逻辑）。
- `apps/desktop/publishing/README.md`、`README.zh.md`、`README.i18n.yaml` 及受影响的发布说明（含 `2026-12-06-release-failure-review.md` 与 `2026-12-07-remote-packaging-runbook.md` 中若引用的现行资产数规则）。
- 对应单元测试：`apps/desktop/tests/collect-release.spec.ts`、`apps/desktop/tests/github-release-layout.spec.ts` 等。

## 验收要求

- 用本地收集与暂存脚本跑完 10 件附件集合，确认 `latest-mac.yml` 的 `version`、`path`、`sha512`、`files` 全部与 `DSHU-<版本>-mac-arm64.dmg` 一致。
- 用 `v2026.12.25.0` 和 `v2026.12.19.0` 的 `feedUpdateInfo` 解析逻辑验证新版 `latest-mac.yml` 可直接返回 `DSHU-<版本>-mac-arm64.dmg`；并在 macOS 实机验证旧版从公开渠道识别、下载并覆盖安装新版 `.dmg`。
- 在发布说明中提醒 `v2026.11.23.0` 的 macOS 用户若仍停留在该首发版，需手动下载一次 `.dmg` 覆盖安装。
- `verify-release.mjs --tag v<版本> --from <收集目录>` 全项 PASS，并同步更新 `apps/desktop/publishing/README*.md`。
