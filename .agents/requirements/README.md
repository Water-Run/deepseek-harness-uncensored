# DSHU 项目资料

[下一版清单](../TODO.md#下一版)记录范围和待办，[开发交接](../HANDOFF.md)记录执行约束。按日期命名的文件保留当时的计划和证据。判断某项功能是否已交付，优先查看[正式版说明与验收记录](../../发布稿/README.zh.md)。

## 开发与验收

| 任务 | 从这里开始 |
| --- | --- |
| 2026.12.31.0 候选 | [发布前复核](2026-12-31-release-readiness.md) · [Android 运行环境与 Fedora 跟进](2026-12-31-android-runtime.md) · [验收清单](../../发布稿/下一版验收清单.md) |
| 2026.12.27.0 候选 | [发布缺口与本轮复验](2026-12-27-next-release-gaps.md) · [实现与证据](2026-12-26-next-release-implementation.md) · [验收清单](../../发布稿/下一版验收清单.md) · [Android 构建和使用](../../apps/android/README.zh.md) |
| 下一版范围 | [2026.12.25.0 之后范围定稿](2026-12-25-next-release-plan.md) · [待办清单](../TODO.md#下一版) · [费用面板改造方案](2026-12-24-cost-panel-widgets.md) |
| Android（内嵌 Termux） | [硬链接、PRoot 与软件包更新](2026-12-31-android-runtime.md) · [Android 技术与界面方案](2026-12-25-android-termux-plan.md) · [内置 WebView 浏览器实现记录](2026-12-26-android-in-app-webview.md) · [旧版 2026-12-16 讨论稿（已取代）](2026-12-16-next-release-gaps.md#android-产品定位) |
| 2026.12.31.0 正式版 | [发布前复核](2026-12-31-release-readiness.md) · [Android 运行环境](2026-12-31-android-runtime.md) · [Community 1.9.11](2026-12-31-community-1.9.11.md) |
| 2026.12.25.0 正式版 | [发布验收](2026-12-25-release-acceptance.md) · [网安防御摘编与新包验证](2026-12-23-defense-library.md) · [历史缺口清单](2026-12-22-next-release-open-items.md) |
| 2026.12.23.0 候选版 | [构建、回归与实装验收](2026-12-23-candidate-acceptance.md) |
| dsh-purge | [版本跟进与差异核对](dsh-purge-release-review.md) |
| 内核适配 | [各版本来源和集成记录](../../kernel/README.md) · [产品基线](2026-12-04-windows-product-baseline.md) |
| 打包与发布 | [远端打包](2026-12-07-remote-packaging-runbook.md) · [真机验收](2026-12-06-real-usage-acceptance.md) · [移除 macOS 更新 ZIP](2026-12-26-remove-macos-zip.md) · [构建后清理](post-build-cleanup.md) · [安装器计划](desktop-installer-plan.md) |
| 历史需求 | [最初 32 项](original-dsh-requests.md) · [编号清单](development-checklist.md) · [已交付项目](../archive/2026-12-09-completed-items.md) |
| 旧版调查 | [12 月 7 日前的交接](../archive/2026-12-08-handoff-history.md) · [旧待办](../archive/2026-12-08-todo-history.md) · [12 月交接与清理记录](../archive/2026-12-16-handoff-history.md) |

## 查阅旧记录

旧计划中的“本版”“下一版”均相对于文档日期。文件名带 `candidate`、`gaps` 或 `todo` 的记录可能早于最后一次重打包，核对安装包时以构建提交和 SHA-256 为准。未随仓库提交的本机日志仅保留路径。

12 月 8 日的冻结归档保留了迁移前的相对路径。可通过归档前的[原交接页](https://github.com/Water-Run/deepseek-harness-uncensored/blob/69f4b9e8f296a5ce8b558a546790923fb906ea9f/.agents/HANDOFF.md)和[原待办页](https://github.com/Water-Run/deepseek-harness-uncensored/blob/69f4b9e8f296a5ce8b558a546790923fb906ea9f/.agents/TODO.md)查阅当时的链接。
