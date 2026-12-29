# DSHU 构建与发布后清理规范

每次本地构建、远端分机收集、安装验收或正式发布完成后，必须主动清理大体积二进制产物与临时中间目录，避免持续堆积占满 C 盘。所有删除操作遵守[仓库破坏性操作安全规则](../../AGENTS.md#destructive-operations)。

## 清理原则

- C 盘 `%USERPROFILE%/DSHU-Deliveries/` 只用于当次交付中转和长期留存轻量验收记录，不长期保存已发布或已淘汰的二进制安装包与解包树。
- 正式版在 GitHub Releases 全部附件上传并完成公开回下载与摘要校验后，立即清理本机及各打包机的大体积安装包与中间目录；废弃或被新候选替代的构建产物在确认不再需要复现后立即清理。
- 仅删除二进制产物与中间工作目录，保留文本回执、日志、清单、演示媒体及明确登记的保留目录，确保验收可追溯且不影响 `--build-version auto` 的当日续号。
- 不得对[历史清理与被拒路径](../archive/2026-12-16-handoff-history.md#清理与工作约束)和[更早归档](../archive/2026-12-08-handoff-history.md#此前已核验的清理及拒绝记录)中明确记录的被拒目录执行重试、改名或删除其父目录。

## 必须清理的范围

| 位置 | 清理对象 | 清理时机 |
| --- | --- | --- |
| `%USERPROFILE%/DSHU-Deliveries/<日期或批次>/` | 顶层二进制安装包与归档（`*.exe`、`*.deb`、`*.rpm`、`*.pacman`、`*.dmg`、`*.zip`、`*.tar.gz`、`*.gz`、`*.7z`、`*.blockmap`、`*.candidate`） | 废弃候选立即清理；正式版公开回验通过后清理 |
| `%USERPROFILE%/DSHU-Deliveries/<日期或批次>/` | 大体积中间、收集与解包目录（如 `checks/`、`progress/`、`work/`、`files/`、`final-files/`、`collected*/`、`release*/`、`windows-x64-candidate/`、`linux-x64-candidate/`、`installer-check-*/`、版本候选子目录） | 验收摘要已写入仓库文档或回执文件后立即清理 |
| 仓库与打包机本地构建树 | `.tmp/shallow`、`*.bundle`、已淘汰的 `apps/desktop/.desktop-build/targets/<target>/unsigned-artifacts/runs/<旧批次>/`（避开历史被拒路径）以及打包机（`blue` / `red` / `green` / `dgxspark` / `yymacstudio`）上的旧构建目录 | 本轮打包与回传校验完成后立即清理 |
| 本机临时缓存 | `%LOCALAPPDATA%/Temp/node-compile-cache`、本轮产生的独立临时安装测试目录；需要重建仓库产物时运行 `pnpm run clean` | 构建收尾或磁盘空闲不足时清理 |

## 必须保留的内容

- **轻量交付与验收证据**：`%USERPROFILE%/DSHU-Deliveries/` 下的 `*.json`、`*.md`、`*.log`、`*.txt`、`*.yml`、`*.html`、演示媒体（如 `readme-media/`）以及源码备份（如 `_wip-backup/`）。
- **已登记的恢复备份**：`%USERPROFILE%/DSHU-Backups/20261118-wsl-retirement/`（含归档与 `borrowed-objects/`，用于恢复退役 WSL 工作区与 stash）。
- **可复用下载缓存**：`apps/desktop/.desktop-build/downloads/` 与 `%LOCALAPPDATA%/electron-builder/Cache/` 中的共享归档，跨次打包复用以减少重复下载。
- **失败现场与唯一证据**：尚未定位根因的失败构建现场、被拒删除记录以及尚未沉淀到仓库文档的唯一验收证据。
- **参考安装包**：内核升级对照使用的上游参考安装包，在对照完成前不删除。

## 构建收尾检查步骤

1. 确认没有正在运行的打包、安装器、沙盒验收或回传进程占用目标目录。
2. 确认正式版全部附件已在 GitHub Releases 可公开下载且摘要一致，关键结论与 SHA-256 已写入发行说明或验收记录。
3. 列出待删除的绝对路径、文件数与预计体积，核对每个路径均位于 `%USERPROFILE%/DSHU-Deliveries/` 或本次构建工作目录下，且不触及 `USERPROFILE`、盘符根目录、仓库根目录或历史被拒路径。
4. 不使用 `$home`、`$host` 等 PowerShell 自动变量，不给删除命令附加 `-ErrorAction SilentlyContinue`、`2>/dev/null` 或 `|| true`，执行清理并记录异常。
5. 清理完成后回读本机 C 盘、D 盘及参与打包主机的剩余空间，确认 `%USERPROFILE%/DSHU-Deliveries/` 仅保留轻量记录与必要媒体。
