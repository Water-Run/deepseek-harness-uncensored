# DSHU 开发交接

正式版为 [v2026.12.31.0](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.31.0)，统一构建提交 `7c48a69fb1`，六个安装包同步发布。[发布前复核](requirements/2026-12-31-release-readiness.md) · [发行说明](../发布稿/Release-2026.12.31.0.md)

[项目资料索引](requirements/README.md) · [下一版范围定稿](requirements/2026-12-25-next-release-plan.md) · [Android 原方案](requirements/2026-12-25-android-termux-plan.md) · [开发清单](TODO.md) · [发布稿](../发布稿/README.zh.md)

## 下一版

当前源码版本 `2026.12.31.0` 使用 DSH `0.4.0-rc.2` 与 Community `1.9.11`，已于 2026-12-31 发布。发布后的修改和后续计划见[开发清单](TODO.md#下一版)。上一候选 `2026.12.27.0` 采用 [DSH 0.4.0-rc.1 选取清单](../kernel/0.4.0-rc.1/review.md) 与 [Community 1.9.6](requirements/2026-12-29-community-1.9.6.md)，已补齐 `#74` macOS 未签名自动更新修复、`#75` 模型行排版修复、`#77` 工具不存在拒答误判修复、五项静态门禁收口、桌面更新窗自定义下拉菜单与最新勾选态、设置页模式长按排序、费用面板左右分栏与实时流水动态、长会话气泡间距与滚动条复验，以及 [Android 独立内置 WebView 浏览器](requirements/2026-12-26-android-in-app-webview.md)、横竖屏深度打磨与小米平板 6 Pro 真机 32/32 仪器测试/久用稳定性加固。仅交付测试包，尚未公开发布正式版。升级前备份工作区、定时任务和会话。详见[本轮缺口与复验](requirements/2026-12-27-next-release-gaps.md)。

`2026.12.26.0` 已有 Android 测试版、费用面板、Windows 更新重启提示与 Linux arm64 路径调整。对照[实现与证据](requirements/2026-12-26-next-release-implementation.md)和[验收清单](../发布稿/下一版验收清单.md)确认候选范围。Android 的 PRoot 由仓库自行构建，日常主要用 `locks.py` 跟进 Fedora 更新，见[运行环境维护](requirements/2026-12-31-android-runtime.md)。Android 默认启用文件、开发和终端，开发居中。终端和开发服务共用 Fedora，支持系统镜像和独立的加密个人备份。桌面测试包来自 `079afcac0f`，该轮 Android 测试包来自 `8c3eca5d6b`。[Android 使用说明](../apps/android/README.zh.md)包含本机开发、键盘和工具限制。

## 发布定义（强制）

**发布 = 同一源码提交上的全平台打包、全平台测试与全附件上传。** 只上传 Windows 视为未发布。

每次正式版必须交付并逐个冒烟（六平台同步发布）：

- Windows x64：EXE
- macOS arm64：DMG
- Linux x64：DEB、RPM
- Linux arm64：DEB
- Android：APK

同步上传 Windows EXE 的 blockmap 及四份更新索引。macOS 索引直接指向 DMG。正文列出六个安装包与 SHA-256，收集目录保留全部桌面文件与 Android APK 的大小和摘要。任一平台附件或测试回执缺失时，Release 不得标为正式版或 Latest。APK 供旁载安装，用户已确定使用署名 `WaterRun` 的[自签名证书](../apps/android/README.zh.md#build-and-verify)，不等待其他正式密钥。首次打包时生成，以后沿用同一份。收集器拒收未签名或调试签名的包。

## 下一正式版

1. 在[开发清单](TODO.md#下一版)确认范围，核对[内核记录](../kernel/README.md)和[上游版本](requirements/dsh-purge-release-review.md)（DSH 内核只跟进 `rc` / 正式版，不跟进 `alpha`）。从同一个干净提交打包，所有机器显式指定相同的 `--build-version`。
2. 按[真机验收](requirements/2026-12-06-real-usage-acceptance.md)验证最终安装包，记录来源提交和文件摘要。覆盖旧版升级、会话与用户资料保留、图片发送、真实模型、子进程启动和平台依赖。分机操作参考[远端打包手册](requirements/2026-12-07-remote-packaging-runbook.md)，按当次实际主机核实路径。
3. 参照[发行说明写作规范](../发布稿/README.zh.md)与已发布正式版更新[下一版 Release 说明](../发布稿/Release-下一版.md)并按维护者纠正落盘，再按[收集和暂存](../apps/desktop/publishing/README.zh.md)生成下载表、校验值和更新器清单。发布后复核公开下载、Latest、标签和[旧客户端的更新路径](requirements/2026-11-25-release-handoff.md#两个已发布版本如何发现新安装包)。
4. 公开下载与摘要核对通过后，立即按[构建后清理规范](requirements/post-build-cleanup.md)清理 `%USERPROFILE%/DSHU-Deliveries/` 及各打包机上的大体积安装包与中间构建目录，只保留轻量回执和验收记录，避免堆积占满 C 盘。

## 2026.12.25.0 正式版

[发布验收](requirements/2026-12-25-release-acceptance.md)记录统一提交 `fec262f97c` 下的五平台打包、蓝机 Defender 零误报复验、12 附件公开发布与更新索引核验。[发行说明](../发布稿/Release-2026.12.25.0.md)保留正式版摘要与 SHA-256。

## 2026.12.19.0 正式版

[五包与公开下载验收](requirements/2026-12-19-release-acceptance.md)记录统一提交 `dcbf2c3ccf` 下的五平台实包验收、macOS CUA 实机拉起、Linux DEB/RPM 容器安装升级与 12 附件公开回验。[发行说明](../发布稿/Release-2026.12.19.0.md)保留正式版摘要与 SHA-256。

## 2026.12.16.2 正式版

[五包及公开更新验收](requirements/2026-12-16-release-acceptance.md)记录本版安装包、真实发图与下载验证。[原候选包记录](requirements/2026-12-16-candidate-acceptance.md)保留构建提交与 SHA-256。

## 2026.12.15.4 正式版

[交付范围和遗留项](archive/2026-12-16-handoff-history.md#202612154-正式版) · [发布验收](requirements/2026-12-15-release-acceptance.md)

### 关联 Issue

[历史处理记录](archive/2026-12-16-handoff-history.md#关联-issue)和[当前未关闭的问题](https://github.com/Water-Run/deepseek-harness-uncensored/issues)。

## 2026.12.12.2 正式版

[交付记录](archive/2026-12-16-handoff-history.md#202612122-正式版) · [发行说明](../发布稿/Release-2026.12.12.2.md)

## 恢复与历史

2026-12-07 之前的恢复入口、WSL 退役、Linux 测试主机与历史交付记录见[历史归档](archive/2026-12-08-handoff-history.md)。被自动审批拒绝删除的目录一律保留，路径与回执见[清理与工作约束](#清理与工作约束)。

## 仍有效的执行验收

Windows 18.2 的本地文件保护冷重启通过：完全保护拒绝读写、审计只读、测试写入和清空规则后的新写入均由实际提供方执行并独立回读。规则修订 2 与 27 条审计在新 Host 保留。没有改用户配置，不代表系统重启或远端/数据库冷重启，见[记录](requirements/2026-11-18-protection-cold-restart.md)。

[SSH 资源匹配回执](requirements/2026-11-17-ssh-resource-receipts.md)和[数据库资源关联](requirements/2026-11-17-database-resource-bindings.md)已随本地 17.6 交付并保留在本包。SSH 客户端/helper 使用协议 4，需配套部署和更新固定摘要；持久化字段及原始 Session 录制未改变。

[PostgreSQL 16.15 与 MySQL 8.0.46](requirements/2026-11-17-native-database-engines.md)共 14 个实际引擎场景通过，含独立数据回读、存储重开及正常退出。远端物理身份、其他协议与实体平台仍按 TODO 保留范围，不重复这轮引擎验收。

[Frida 关闭修复](requirements/2026-11-17-frida-prime-close.md)保留 REA 6.9.0、Frida 17.23.2，两平台自有目标证据继续有效。管理器摘要 `7d6fa8fca95b7168cdbc629d7a717d597845de3ce4e42793076471ff7d0666ea` 已在本包核对；17.25.1/17.26.4 未采用，不把失败候选当作成功。

## 工作约束

保持 main、中文提交和正常 hooks，按用户要求通过命令行和自动化测试操作。创建 GitHub Release、上传发布资产、公开发布、签名和系统重启各按用户授权执行。凡是由 AI 代维护者发出的 GitHub Issue / PR 评论，底部必须注明具体模型型号与 Harness（格式：`委托 <具体模型型号> && <Harness> 完成对 #<编号> 的回应。`，如 `委托 Gemini 4 Neon && Antigravity 完成对 #85 的回应。`），不可遗漏。已公开的 17.5 保留。用户已授权安装和重启 DSHU。周额度降至约 3% 时保存当前成果、缺口和证据，并暂停 Goal 等待续接指令。

高级保护已彻底移除（历史 v4 会话日志中的 `target/admission` 事件保留只读兼容）；所有限额默认关闭，输入预测开启，余额默认 15 秒/最小 3 秒，关闭旁问自动清理关闭，`/clear` 仅旁问可用。全新独立安装器仍在后续计划中。

Windows 构建使用 `VCToolsVersion=14.52.36629`、`MSVCPreviewEnabled=true`。私有 `.env.windows` 使用 npm 官方 registry；代理下载失败后，仅在本次进程中清除代理变量直连成功。供应链检查未放宽。首次 pnpm 烟测超时后，同一运行时独立检查通过；后续成功 run 见交付记录。

## 清理与工作约束

每次构建、验收或正式发布收尾后必须按[构建后清理规范](requirements/post-build-cleanup.md)主动清理大体积二进制产物与中间目录。先查[历次清理与被拒路径](archive/2026-12-16-handoff-history.md#清理与工作约束)和[更早的记录](archive/2026-12-08-handoff-history.md#此前已核验的清理及拒绝记录)。保留被拒路径、失败现场和唯一验收证据。清理按[仓库安全规则](../AGENTS.md#destructive-operations)执行。
