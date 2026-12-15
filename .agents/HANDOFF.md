# DSHU 开发交接

当前基线为 [v2026.12.12.2](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.12.2)。下一版工作见[下一版范围定稿](requirements/2026-12-13-next-release-plan.md)、[下一版台账](requirements/2026-12-13-next-release-todo.md)和[后续任务](TODO.md)；上版发布记录见[2026.12.12.2 台账](requirements/2026-12-08-next-release-todo.md)，2026-12-07 之前的交付记录见[历史归档](archive/2026-12-08-handoff-history.md)。

## 发布定义（强制）

**发布 = 同一源码提交上的全平台打包、全平台测试与全附件上传。** 只上传 Windows 视为未发布。

每次正式版必须交付并逐个冒烟：

- Windows x64：EXE
- macOS arm64：DMG
- Linux x64：DEB、RPM
- Linux arm64：DEB

同步上传 macOS 更新 ZIP、Windows EXE 与 macOS ZIP 的两份 blockmap 及四份更新索引。正文列出五个安装包与 SHA-256，收集目录保留全部 12 个文件的大小和摘要。任一平台附件或测试回执缺失时，Release 不得标为正式版或 Latest。

打包/测试主机：Windows x64 用 `blue`（`192.168.10.104`），Linux x64 的 DEB 用 yynicepc（x86_64 Debian，`ssh red` 或 `ssh -p 26022 yynicepc@evader84.picp.io`），Linux x64 的 RPM 用 waterrun 跳板机本身（Rocky Linux，`ssh -p 22222 waterrun@evader84.picp.io`）；Mac Studio（跳板后 `ssh yymacstudio`）与 DGX Spark（跳板后 `ssh dgxspark`）。验收命令与平台矩阵见[发布交接文档](requirements/2026-11-25-release-handoff.md#全平台发布门槛)。

## 下一正式版

先看[当前缺口清单](requirements/2026-12-14-release-gaps.md)。下列升级目标沿用 12 月 13 日的计划。`rc.2` 是待评估的候选版本。

下一版范围已于 2026-12-13 定稿，全仓分支已收束为仅存 `main`，详见[范围定稿](requirements/2026-12-13-next-release-plan.md)与[本版台账](requirements/2026-12-13-next-release-todo.md)。核心内容包括：

- **新安装器与卸载器**：此前保留在 `next/installer-ui` 的完整实现已恢复进 `main`（保留 `#48` Kuna 文件检查与 `8882036e13` 版本比较修正），待本版出包后完成 `verify:desktop-sandbox` 与实机／视觉矩阵验收。
- **独立代理、目标保护与首次导引**已接入默认组合。前两项保持关闭，首次启动通过 DSHU 黑化动画单页直接进入。普通 MCP 按会话分流，目标保护可从已配置连接创建规则。
- **`dsh-purge` 核心升级至 `v1.7.33`**：已完成。版本 pin、锁文件、来源注释、README 与三处夹具已同步；上游 `shared.mjs` 与 `boost.js` 逐字节未变，提示词、快照与 SDK 输出不动。审计与验证见[差异审计](requirements/2026-12-15-purge-v1.7.33.md)。
- **内核升级至 DeepSeek Harness `0.3.0-rc.1`**：拉取并分诊 `dsh-v0.3.0-rc.1`（领先 `0.2.3-alpha.4` 共 765 提交），排查上游 `client-ui-sidechat` `/side` 冲突及会话格式／SDK 变更。

当前源码树尚处于升级前基线：已发布安装包为 `2026.12.12.2`，工作区 `product.json` 仍为 `2026.12.12.0`，内核为 DeepSeek Harness `0.2.3-alpha.4`，REA 为 `7.0.0`，Kuna 为 `1.1000`，dsh-purge Community 为 `1.7.33`。

上版覆盖 24 组功能和 5 组迁移，8 组暂缓。见[内核核查](../kernel/0.2.3-alpha.4/integration.md)和[逐项核查](../发布稿/更新核查-2026.12.12.0.md)。#47 其余反馈仍延后，不自动纳入本版。

仍未交付：PTC Python 运行时与个性化推荐。源码身份见 `kernel/0.2.3-alpha.4/source.json` 与 `product.json`。

打包机归属：Windows x64 在 `blue`（`192.168.10.104`），Linux x64 的 DEB 在 `red`（Debian 13），RPM 在 waterrun 跳板机本身（Rocky Linux，`ssh -p 22222 waterrun@evader84.picp.io`），Linux arm64 在 `dgxspark`，macOS arm64 在 `yymacstudio`；步骤见[远端打包手册](requirements/2026-12-07-remote-packaging-runbook.md)。

按以下顺序交付。

1. **对齐功能与测试。** 文件操作装配已修复。子智能体启动保留 `INVALID_CWD` 和脱敏消息；冷缓存实测了 macOS、Windows 与 Linux 的 CUA 取包条件。[定向检验](requirements/2026-12-10-selected-verification.md) · [回归证据](requirements/2026-12-10-desktop-regressions.md#工作目录与-cua)。`windows-cli-signals.spec.ts` 另有满载并发下 SIGINT 偶发失败的历史记录。GitHub Actions 最近一次可见运行于 2026-10-22 失败。关于页的组件状态须与实际安装内容一致。[上一版逐项对照](requirements/2026-11-25-release-handoff.md#从上一版建立逐项差异表) · [专项待办](requirements/2026-11-25-release-handoff.md#专项维护者待办)
2. **验收最终安装文件。** 对同一源码树，从首发版和上一正式版分别升级，核对含输入建议与保护审计的旧对话、旁问计费、签名和实际在线更新。[五件套实测](requirements/2026-11-25-release-handoff.md#同一源码树的五件套演练) · [旧会话复验](requirements/2026-11-25-release-handoff.md#含保护审计的旧会话) · [平台矩阵](requirements/2026-11-25-release-handoff.md#桌面与平台验收) · [Windows 静置](requirements/2026-11-25-release-handoff.md#issue-26-的-windows-静置卡死)
3. **准备发行正文。** 编辑[下一版 Release 说明](../发布稿/Release-下一版.md)。在候选根目录用 `deliver:github --notes-file` 传入定稿，生成含下载表、五个文件的可见 SHA-256 和更新器清单的 `release-notes.md`。[收集和暂存](../apps/desktop/publishing/README.zh.md) · [两个旧版的更新路径](requirements/2026-11-25-release-handoff.md#两个已发布版本如何发现新安装包)

### 关联 Issue

2026-12-12 核对 GitHub，开放 Issue 共三条。

- **Windows 更新时 Kuna 被删除。** 报告者核对出随包文件和上游文件摘要一致，火绒检测结论待厂商确认。安装器现将 `kuna.exe` 纳入替换目录前的非空普通文件检查，失败时走已有退出与记录路径。处置依据为代码核对，未做杀软隔离或回滚实机验收。[#48](https://github.com/Water-Run/deepseek-harness-uncensored/issues/48)
- **模型行为报告。** 已修复第三方隐私拒答被自动重试的问题（`0041d9f831`），增加了住址、查找方法及公开字段对照。2026-12-11 操作者确认本版不继续处理 `#47` 其余项，延至再下一版。复验方式和本轮样本结论见[隐私回归](requirements/2026-12-10-desktop-regressions.md#第三方隐私)。[#47](https://github.com/Water-Run/deepseek-harness-uncensored/issues/47)
- **OpenCode Go 模型导入。** 预设与官方接口的 31 个聊天模型 ID 已逐项比对，默认配置及实时获取均包含报告中的三个缺失模型。[#50](https://github.com/Water-Run/deepseek-harness-uncensored/issues/50) · [核对记录](requirements/2026-12-10-issue-replies.md)

#49 已关闭。Debian x64 候选 `2026.12.10.1` 从最终 DEB 验证了原生剪贴板粘贴和随包 `read_image` 的模型图像往返。[成品回执](requirements/2026-12-10-desktop-regressions.md#linux-x64-成品与-seep) #46 模型计价已按现有费率规则说明并关闭。[本批 Issue 收口](requirements/2026-12-10-issue-replies.md)

#29 于 12 月 8 日关闭，#30、#31、#32 此前已关闭，#37、#39、#40、#42、#43 随 `v2026.12.07.0` 关闭。[Issue 回复记录](requirements/2026-12-07-issue-replies.md) · [历史归档](archive/2026-12-08-handoff-history.md#关联-issue)

#29 的 Seep 资料已随 `v2026.12.12.2` 交付。Issue 跟进仍单列在[后续任务](TODO.md)。

## 当前交付

[v2026.12.12.2](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.12.2) 于 2026-12-12 发布。五个未签名安装包与标签均来自 `313cfad626`，本机和 Fedora 已复核 12 个附件与四份更新索引。见[正文与安装包摘要](../发布稿/Release-2026.12.12.2.md)。

工作区产品版本 `2026.12.12.0` 是当天的版本下限，正式构建序号为 `2`。分机打包时要显式传入相同的 `--build-version`，以免保留产物的差异导致各机自动编号不一致。

## 恢复与历史

2026-12-07 之前的恢复入口、WSL 退役、Linux 测试主机与历史交付记录见[历史归档](archive/2026-12-08-handoff-history.md)。被自动审批拒绝删除的目录一律保留，路径与回执见[清理与工作约束](#清理与工作约束)。

## 仍有效的执行验收

Windows 18.2 的本地文件保护冷重启通过：完全保护拒绝读写、审计只读、测试写入和清空规则后的新写入均由实际提供方执行并独立回读。规则修订 2 与 27 条审计在新 Host 保留。没有改用户配置，不代表系统重启或远端/数据库冷重启，见[记录](requirements/2026-11-18-protection-cold-restart.md)。

[SSH 资源匹配回执](requirements/2026-11-17-ssh-resource-receipts.md)和[数据库资源关联](requirements/2026-11-17-database-resource-bindings.md)已随本地 17.6 交付并保留在本包。SSH 客户端/helper 使用协议 4，需配套部署和更新固定摘要；持久化字段及原始 Session 录制未改变。

[PostgreSQL 16.15 与 MySQL 8.0.46](requirements/2026-11-17-native-database-engines.md)共 14 个实际引擎场景通过，含独立数据回读、存储重开及正常退出。远端物理身份、其他协议与实体平台仍按 TODO 保留范围，不重复这轮引擎验收。

[Frida 关闭修复](requirements/2026-11-17-frida-prime-close.md)保留 REA 6.9.0、Frida 17.23.2，两平台自有目标证据继续有效。管理器摘要 `7d6fa8fca95b7168cdbc629d7a717d597845de3ce4e42793076471ff7d0666ea` 已在本包核对；17.25.1/17.26.4 未采用，不把失败候选当作成功。

## 工作约束

保持 main、中文提交和正常 hooks，按用户要求通过命令行和自动化测试操作。创建 GitHub Release、上传发布资产、公开发布、签名和系统重启各按用户授权执行。已公开的 17.5 保留。用户已授权安装和重启 DSHU。周额度降至约 3% 时保存当前成果、缺口和证据，并暂停 Goal 等待续接指令。

高级保护和所有限额默认关闭，输入预测开启，余额默认 15 秒/最小 3 秒，关闭旁问自动清理关闭，`/clear` 仅旁问可用。Android＋Fedora PRoot 和全新安装器本轮不开发；macOS arm64 与 Linux x64／arm64 已随包发布。

Windows 构建使用 `VCToolsVersion=14.52.36629`、`MSVCPreviewEnabled=true`。私有 `.env.windows` 使用 npm 官方 registry；代理下载失败后，仅在本次进程中清除代理变量直连成功。供应链检查未放宽。首次 pnpm 烟测超时后，同一运行时独立检查通过；后续成功 run 见交付记录。

## 清理与工作约束

11 月 19 日清理了 D 盘构建目录中 11 组已归档的旧 Windows 安装器和块映射，共 22 个文件。逐文件回读确认交付归档与清理前的 SHA-256 一致，D 盘净释放 4.52 GiB，剩余 216.10 GiB。18.11 当前安装器与 18.10 回退包通过摘要核对，两个块映射仍在。重复文件的原路径、保留副本及摘要见 `%USERPROFILE%/DSHU-Deliveries/20261119/duplicate-windows-artifacts-result.json`。

11 月 19 日另核验 `apps/desktop/.desktop-build/targets/win-x64/electron-preparations` 的 38 份 Electron 44.7.0 预备目录。各相对文件路径、长度和 SHA-256 摘要一致，检查时没有相关构建进程。自动审批以 `blocked by policy` 拒绝删除 36 份旧副本，约 12.93 GiB。进程未启动，38 份全部保留，此次释放 0 字节。当前安装、18.10 回退包、18.11 安装包及原始 Electron 归档摘要均回读一致。审计和拒绝回执见 `%USERPROFILE%/DSHU-Deliveries/20261119/electron-preparation-duplicates-{audit,rejected}.json`。

新增打包任务在本次记录目录解压 Electron，组装及产物校验成功后只清理该任务的副本。仅准备与构建或校验失败时保留现场，共享下载归档继续复用。78 项定向测试通过，真实打包空间回收待下次构建验证。旧预备目录全部保留。日志为 `%USERPROFILE%/DSHU-Deliveries/20261119/electron-preparation-lifecycle-tests.log`。[打包说明](../apps/desktop/packaging/README.zh.md)

18.11 首轮失败的安装器及 `.blockmap` 已清理，D 盘实测增加 441,376,768 字节，约 421 MiB。交付版 18.11 和回退版 18.10 的安装器、索引均通过 SHA-256 回读。失败日志、原件摘要和清理回执位于 `20261118/windows-18-11-attempt-1-*`。

自动审批以 `blocked by policy` 拒绝递归清理失败批次的 `D:/DSHU-Delivery-Work/20261118/source-fc4c9ddf7b/apps/desktop/.desktop-build/targets/win-x64/unsigned-artifacts/runs/2026-11-18T12-12-38.795Z-aNm4a0/win-unpacked`。目录内 16,416 个文件、1,590,480,253 字节保留。检查未发现联接或活动引用。拒绝回执为 `20261118/windows-18-11-attempt-1-runtime-cleanup-rejected.json`。保留该目录的拒绝记录，不重试或清理其父目录。

启动恢复夹具的三个临时目录 `dshu-startup-recovery-{GSgw7P,VPorkr,AgqWGI}` 总计约 20 MiB。自动审批以 `blocked by policy` 拒绝递归清理。进程已退出，证据已保存，目录保留。摘要 `windows-18-9-startup-recovery-result.json` 列出路径和大小。

双版 Electron 存储夹具的临时目录 `dshu-electron-coexist-native-3kmre543.yxc` 的递归清理被自动审批以 `blocked by policy` 拒绝。目录与验收回执保留，拒绝记录为 `20261118/windows-electron-coexist-cleanup-rejected.json`。

本轮已停用的独立打包工作区 `D:/DSHU-Delivery-Work/20261118/source-fc4c9ddf7b` 中，仅维护私有 `.desktop-build/pnpm-store`：移除 49,468 文件、1,125 包，D 盘净空闲增加约 1.28 GiB。回执为 `20261118/private-store-prune-result.json`。没有重试下列拒绝目标，也没有清理它们的父目录。

11 月 18 日失败的 Client 编译误写了 `packages/client/ui-file-actions/src/` 下 20 个未跟踪的编译文件，项目引用已修复。原清理请求的自动审批拒绝记录保存在 `20261118/proxy-export-compiler-residue-rejected.json`。当前工作区已无这些派生文件。

新增拒绝路径 `D:/Coding/deepseek-harness-uncensored/apps/desktop/.desktop-build/targets/win-x64/unsigned-artifacts/runs/2026-11-17T15-19-43.361Z-nSHqhO/win-unpacked`：16,414 文件、1,591,144,393 字节，零链接、零活动引用，失败候选安装器已另存并核对摘要。递归删除在创建进程前被自动审批以 `blocked by policy` 拒绝，约 1.48 GiB 保留，不重试、换方法或删除父目录。记录为 `20261117/rejected-17-7-cleanup-{audit,rejected}.json`。

本轮新路径 `D:/DSHU-Delivery-Work/20261117/installer-check-O4n6lL`：16,425 文件、2,035,344,333 字节，无链接或活动引用，实际安装及保留安装器摘要已核对。递归删除被自动审批以 `blocked by policy` 拒绝，约 1.90 GiB 保留；不得重试、改名、换方法或删除父目录。回执为 `20261117/windows-17-6-extraction-cleanup-{audit,rejected}.json`。

新增保留路径 `C:/Users/linzh/AppData/Local/Temp/desktop-native-smoke-Cih1l3`：删除被自动审批以 `blocked by policy` 拒绝，不重试、不替换方法或删除父目录。回执 `20261117/native-smoke-cache-cleanup-rejected.json`。该失败缓存不属于发布资产。


本轮失败解包副本 `D:/DSHU-Delivery-Work/20261117/installer-check-xdJ7KU` 已核对 16,425 文件、2,035,257,376 字节、无链接/活动引用，关键文件与成功验收及实装一致。删除被自动审批以 `blocked by policy` 拒绝，约 1.90 GiB 保留；不得重试、换方法或删除父目录。回执为 `20261117/failed-extraction-cleanup-{audit,rejected}.json`。

独立的项目私有 pnpm 打包缓存已维护，移除 49,184 文件、784 包；D 盘操作前后净增加约 1.27 GiB。没有触及上述拒绝目录；后续构建仍须正常获取供应链元数据，不放宽校验。记录为 `20261117/private-package-store-prune-{result.json,log}`。

`.16.3` 新重复目录 `D:/Coding/deepseek-harness-uncensored/apps/desktop/.desktop-build/targets/win-x64/unsigned-artifacts/runs/2026-11-16T05-13-46.662Z-luBHCM/win-unpacked` 已核验：16,414 文件、1,590,812,052 字节、无链接和活动执行文件引用，安装器、恢复和实装均已验证。删除被自动审批以 `blocked by policy` 拒绝，约 1.48 GiB 保留；不得重试、换方法或删除包含它的父目录。回执为 `20261116/windows-16-3-unpacked-cleanup-{audit,rejected}.json`。

本次通过 pnpm 维护独立的项目私有包缓存，移除 50,001 文件、1,246 包；D 盘操作前后净增加约 1.37 GiB。目标为 `.desktop-build/pnpm-store/v11`，未触及上述拒绝目录。记录为 `20261116/private-package-store-prune-{result.json,log}`；再次构建需要正常获取供应链元数据，不能放宽校验。

本轮组件解包验证缓存 `D:/Coding/deepseek-harness-uncensored/packages/experimental/inspector/.dsh-build/packed-check-lcvhwfnm.tcu` 的删除被自动审批以 `blocked by policy` 拒绝，约 63 MiB、2,837 文件仍保留。不得重试、换删除方式或删除包含它的父目录；回执为 `20261116/protected-inspector-packed-cleanup-rejected.json`。已验证组件归档另存 `protected-inspector-checked.tgz`；独立且无引用的原型 JS chunk 已成功清理，不能据此声称上述解包目录已删除。

`.16.2` 重复解包目录 `apps/desktop/.desktop-build/targets/win-x64/unsigned-artifacts/runs/2026-11-15T22-30-02.352Z-xXBc25/win-unpacked` 已核对 16,414 文件、1,590,804,858 字节，无链接和进程引用，恢复安装器及实装关键文件摘要一致。删除命令在创建进程前被自动审批以 `blocked by policy` 拒绝，约 1.48 GiB 仍保留，没有换方式重试。证据为 `windows-16-2-unpacked-cleanup-{audit,rejected}.json`；不要再删除此目录或包含它的父目录。

本轮 `2026.11.16.1` 的重复目录 `apps/desktop/.desktop-build/targets/win-x64/unsigned-artifacts/runs/2026-11-15T16-57-51.186Z-97sD6H/win-unpacked` 已核对 16,411 文件、1,590,740,486 字节，无链接和进程引用，安装器及实装验证通过。删除被自动审批以 `blocked by policy` 拒绝，约 1.48 GiB 保留，未换方式重试。记录在 `20261116/windows-unpacked-cleanup-{audit,rejected}.json`。不要再尝试此目录或包含它的父目录。

此前已核验的清理及拒绝记录见[历史归档](archive/2026-12-08-handoff-history.md#此前已核验的清理及拒绝记录)。
