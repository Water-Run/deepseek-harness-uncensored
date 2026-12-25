# DSHU 2026.12.25.0 发布验收

[GitHub Release](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.25.0) · [发行说明与校验值](../../发布稿/Release-2026.12.25.0.md) · [RC.5 内核适配](../../kernel/0.3.0-rc.5/review.md)

2026 年 12 月 25 日发布。标签对应统一构建提交 [`fec262f97c`](https://github.com/Water-Run/deepseek-harness-uncensored/commit/fec262f97cd77ba94a5342fe40fe63d1cd194876)（树摘要 `8e61cc31ecb642d25f0ab8dd8ee02e7db6c7786a`）。五平台安装包与配套更新附件全部来自同一源码提交，沿用未签名打包流程。

## 发布前源码审查与修复

- 修复前端 CSS 主题门禁（`CostCharts.module.css` / `CostWidgets.module.css` 聚焦环变量名、`RouteNoticeSetting.module.css` 边框厚度与滚动条高程重绑定、`CostStream.module.css` 滚动条高程重绑定），`ui-theme` 全部测试通过。
- 修复 `apps/desktop/tests/settings.spec.ts` 遗留版本夹具差异（18/18 通过）以及首次启动页去版本铭牌后的 `onboarding-deepseek-config.e2e.ts` / `welcome.expected.md` / `models.expected.md`（Web E2E 9/9 通过）。
- 解决 Windows Defender 将 PayloadsAllTheThings 随包文档内联 PHP 命令执行片段判定为 `Backdoor:PHP/Perhetshell.A!dha` / `Trojan:Script/Wacatac.B!ml` 隔离的问题：在 `scripts/sync-payloads-knowledge.mjs` 增加收录期脱敏与 `verifyPayloadsKnowledgeAssets` 校验，144 篇语料（104/33/7）保持完整，蓝机 Windows Defender 对全部改动文件、8 篇脱敏文档及成品 EXE 扫描均为 `0` 威胁。
- 全仓 `pnpm run lint`（9,057 文件 0 warning / 0 error）、`pnpm run typecheck`（5/5）、`pnpm run build`（12/12）、`verify:dshu-primary-modes`、`verify:dshu-product-rows`、`verify-third-party-notices`、`verify-export-jsdoc` 与 `verify-md-links` 全部通过。

## 五平台打包与内置冒烟

五平台均在干净检出的 `fec262f97cd77ba94a5342fe40fe63d1cd194876`（Node `v24.22.3`、`pnpm 11.28.5`）上打包完成，全部通过内置 `CLI and primary payload version 2026.12.25.0 matched`、`selectable mode comparison`（`standard,security,reverse,writing`）、`verified Seep`（348 文件）与 `verified PayloadsAllTheThings`（145 文件）校验：

- **Windows x64**（蓝机 `blue`，`.NET SDK 10.0.405` + MSVC `14.44.35207` Spectre，`--skip-acceptance`）：产出 `DSHU-2026.12.25.0-win-x64.exe`（476,111,536 bytes）与 `.blockmap`、`latest.yml`，`verify-windows-installer-blockmap`、`smoke-packaged-runtime` 与蓝机成品 EXE Defender 扫描（`exit=0`）全部通过；用户于蓝机实装手动验收（验收中发现更新安装等待浮窗 `restart-banner.h` / `restart-status.h` 标题硬编码为 `DeepSeek Harness` 且样式需改，已登记至下一版 TODO）。
- **macOS arm64**（`macstudiom4`）：产出 `DSHU-2026.12.25.0-mac-arm64.dmg`（404,685,488 bytes）、`DSHU-2026.12.25.0-mac-arm64.zip`（526,577,829 bytes）、`.zip.blockmap` 与 `latest-mac.yml`。
- **Linux x64（DEB + RPM）**（`red`，`umask 077`）：产出 `DSHU-2026.12.25.0-linux-x64.deb`（469,561,096 bytes）、`DSHU-2026.12.25.0-linux-x64.rpm`（394,479,305 bytes）与 `latest-linux.yml`。
- **Linux arm64（DEB）**（`dgxspark`，`umask 077`）：产出 `DSHU-2026.12.25.0-linux-arm64.deb`（430,167,104 bytes）与 `latest-linux-arm64.yml`。

## 公开 Release 与更新索引校验

- `pnpm --dir apps/desktop run deliver` 与 `deliver:github` 对全部 5 个安装包、3 个辅助更新文件、4 份更新索引完成容器魔数、SHA-256 与 SHA-512 校验。
- 发布后通过 `gh release view` 核对 GitHub 服务端 12 个附件的 `sha256` 摘要与精确字节数全部一致；`gh release list` 确认 `v2026.12.25.0` 为 `Latest`（发布时间 `2026-12-25T09:21:02Z`）。
- 公网下载 `/releases/latest/download/latest*.yml` 四份索引 SHA-256 与本地一致，公网 HTTP `HEAD` 核验 8 个二进制下载链接均返回 `200` 且 `Content-Length` 匹配。
