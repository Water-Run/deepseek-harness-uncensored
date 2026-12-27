# 下一版起移除 macOS 更新 ZIP 与 `.zip.blockmap`

2026-12-26 决定调整附件。2026-12-27 已完成脚本改造和本地演练，待正式包与公开更新验收。操作步骤见[桌面发布说明](../../apps/desktop/publishing/README.zh.md)。

## 结论

- **从下一个正式版起不再发布 `DSHU-<版本>-mac-arm64.zip` 和 `DSHU-<版本>-mac-arm64.zip.blockmap`**，发行附件由 12 件收敛为 **10 件**：五个安装包（Windows x64 EXE、macOS arm64 DMG、Linux x64 DEB/RPM、Linux arm64 DEB）+ `DSHU-<版本>-win-x64.exe.blockmap` + 四个 `latest*.yml`（若届时明确不再需要 Windows 差分块索引，可另行评审）。
- **最后一个（也是唯一一个）依赖 `.zip` 的已发布版本是 `v2026.11.23.0`**（首发版）。从 `v2026.11.24.3` 起，macOS 客户端均已改走 `DmgMacUpdater`，直接下载 `.dmg` 并在本地通过 `hdiutil`、`codesign` 和 `ditto` 转为临时 `squirrel-update.zip` 交给 Squirrel.Mac 安装，不再下载发布页的 `.zip`。
- 此变更只影响新发布的桌面附件。归档和核查已发布的 12 件套时使用对应标签中的验收脚本。签名打包过程仍可生成本地 ZIP，历史客户端的 ZIP 索引读取逻辑保留。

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

## 本地实包演练

使用[桌面候选 `079afcac0f`](2026-12-26-next-release-implementation.md#候选文件) 的五个未签名安装包、一份 Windows 差分块索引和四份原始索引运行 `deliver`、`deliver:github`。省去 ZIP 526,314,498 字节及其差分索引 545,181 字节。上传清单恰有 10 项，五个安装包摘要保持不变。重新生成 Windows 差分块索引，内容与收集到的文件一致。

新 `latest-mac.yml` 的版本为 `2026.1226.0`，`path` 与唯一的 `files[0].url` 均为 `DSHU-2026.12.26.0-mac-arm64.dmg`。大小 404,310,131 字节，两处 SHA-512 与 DMG 回执一致，不含 `dshuInstaller`。分别从本地 Git 标签加载 `v2026.12.19.0` 和 `v2026.12.25.0` 的原始 `feedUpdateInfo`，均返回同一版本的 DMG 地址、大小与摘要。

`verifyPublicInstallers` 和 `verify-release.mjs --from` 使用本地暂存文件模拟 GitHub 响应，验证 10 份摘要、五份安装包回执和四个索引。仅五包、混入 ZIP、错版差分块、索引大小或摘要不符均有负例。[首发版手动升级说明](../../docs/upgrade-guide/v0.3.0-rc.5/macos-dmg-updates/guide.zh.md)已写入[发行草稿](../../发布稿/Release-下一版.md)。仍需用正式包验证公开下载、旧版发现新版本及 macOS 覆盖安装和资料保留。
