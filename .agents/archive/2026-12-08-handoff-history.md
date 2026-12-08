# 交接历史归档（2026-12-07 之前）

本页冻结保存 `.agents/HANDOFF.md` 在 2026-12-08 重构前的历史内容：原「下一正式版」与关联 Issue 表、当前交付、当前开发、Linux 测试与 WSL 状态、恢复与运行。当前状态见[交接记录](../HANDOFF.md)。以下内容按原样保留，不随新版本更新。

## 下一正式版

下一版范围按操作者 2026-12-08 的确认件定稿，见[下一版范围定稿](requirements/2026-12-07-following-release-plan.md)与[本版台账](requirements/2026-12-08-next-release-todo.md)：删除保护先做，安装器与卸载器收尾，三处提示词（网安、逆向的工具调用积极性，写作的文学质感）与两处去实验性（网安案件记录、逆向分析案件），旁问与会话面板按钮对换，PR #44 分三批合入，新对话缺省模式三档，内核改为跟随 alpha 只引入变更项，Seep 知识层随包，dsh-purge 发版前检查。内核策略已改写为「跟随 alpha、逐项引入」，整树合并不再做，见[跟进策略](requirements/2026-12-01-kernel-tracking-policy.md)。打包机归属不变：Windows x64 在 `blue`（`192.168.10.104`），Linux x64 的 DEB 在 `red`（Debian 13），RPM 在 waterrun 跳板机本身（Rocky Linux，`ssh -p 22222 waterrun@evader84.picp.io`），Linux arm64 在 `dgxspark`，macOS arm64 在 `yymacstudio`，打包步骤见[远端打包手册](requirements/2026-12-07-remote-packaging-runbook.md)。

线上基准为 `v2026.12.07.0`（12 个附件，五个安装包全 unsigned）：DSHU `2026.12.07.0`、DSH `0.2.3-alpha.3`、REA `7.0.0`（274 项工具）、Kuna `1.1000`、dsh-purge Community `1.7.26`。`main` 上另有未进包的安装器与卸载器界面重做（`7680331fb2`），随下一版交付。仍未交付的是真实目标保护（`packages/guard/target-protection` 只有源码，没有 bundle 挂载行）、PTC Python 运行时与个性化推荐。源码身份见 `kernel/0.2.3-alpha.3/source.json` 与 `product.json`，按以下顺序交付。

1. **对齐功能。** 以[上一版逐项对照](requirements/2026-11-25-release-handoff.md#从上一版建立逐项差异表)和[专项待办](requirements/2026-11-25-release-handoff.md#专项维护者待办)登记余下差异、负责人和证据。`apps/desktop/tests` 已按日期版本、全平台发行口径与品牌文案修正过期断言（2143 项通过），剩两项：`cua-optional-package.spec.ts` 期望 `dsh-experimental-cua-macos` 可选依赖，而合并把 `optionalDependencies` 换成 `dsh-cua-windows` 却仍声明 `darwin` 平台，需产品决定“两个原生包并存”还是“收缩平台声明”；`windows-cli-signals.spec.ts` 的 SIGINT 时序在满载并发下偶发，单跑通过。仓库仍没有 CI 记录（最后一次运行停在 2026-10-22 且失败）。关于页的组件状态须与实际安装内容一致。[关于页验收](requirements/2026-11-25-release-handoff.md#合并后的关于页)
2. **验收最终安装文件。** 对同一源码树，从首发版和上一正式版分别升级，核对含输入建议与保护审计的旧对话、旁问计费、签名和实际在线更新。两版均有可复用的普通及压缩会话样本。余额清理另有[双账号切换用例](requirements/2026-11-25-release-handoff.md#清理期间切换余额账号)。Windows 静置问题保留独立结论。[五件套实测](requirements/2026-11-25-release-handoff.md#同一源码树的五件套演练) · [旧会话复验](requirements/2026-11-25-release-handoff.md#含保护审计的旧会话) · [平台矩阵](requirements/2026-11-25-release-handoff.md#桌面与平台验收) · [Windows 静置](requirements/2026-11-25-release-handoff.md#issue-26-的-windows-静置卡死)
3. **准备发行正文。** 编辑[下一版 Release 说明](../发布稿/Release-下一版.md)。在候选根目录用 `deliver:github --notes-file` 传入定稿，生成含下载表、五个文件的可见 SHA-256 和更新器清单的 `release-notes.md`。`2026.11.28.0` 可在应用内检查更新，更早的版本需覆盖安装。[完整命令](requirements/2026-11-25-release-handoff.md#发布前最后一次核对) · [两个旧版的更新路径](requirements/2026-11-25-release-handoff.md#两个已发布版本如何发现新安装包)

### 关联 Issue

以下状态核对至 2026-11-29，其中 #29、#31、#37、#39、#40、#42 核对至 2026-12-07。关闭评论注明修复所在提交、实际复验的版本和公开安装包是否已包含修复。

| Issue | GitHub 状态 | 已验证的结果与余项 |
| --- | --- | --- |
| [#20 旧工作区无法启动](https://github.com/Water-Run/deepseek-harness-uncensored/issues/20#issuecomment-7188254129) | 已评论并关闭 | 两个正式旧版的资料均已在 Mac 覆盖安装后打开。冷启动仍能读取原会话，用户插件保留。 |
| [#21 下载更新后仍是旧版](https://github.com/Water-Run/deepseek-harness-uncensored/issues/21) | 已关闭 | 报告缺少操作系统、起始版本和安装日志，无法判定是否命中 #24。首发版的手动升级路径已写入 Release 草稿。 |
| [#22 工具发现](https://github.com/Water-Run/deepseek-harness-uncensored/issues/22) | 已关闭 | 首轮文件头识别随 `2026.11.28.0` 交付。完整发行配置下的报告场景仍待专项维护者确认。 |
| [#23 动态工具与第三方 API 缓存](https://github.com/Water-Run/deepseek-harness-uncensored/issues/23) | 已关闭 | 修复仅字段顺序变化引起的声明重建。报告未指定服务商或模型，实际缓存读写量未知。 |
| [#24 Windows 安装器拒绝末段为零的版本](https://github.com/Water-Run/deepseek-harness-uncensored/issues/24#issuecomment-7188257670) | 已评论并关闭 | 首发版和上一版分别静默升级并同版重装成功。修复已随 `2026.11.28.0` 发布。 |
| [#25 工具声明导致原会话持续返回 400](https://github.com/Water-Run/deepseek-harness-uncensored/issues/25) | 已关闭 | 界面核对报错与请求记录中的工具名后提示停用共享服务；修复随 `2026.11.28.0` 交付。桌面账号中只停用被点名工具仍待实测。 |
| [#26 Windows 静置卡死](https://github.com/Water-Run/deepseek-harness-uncensored/issues/26) | 报告者已关闭 | 现有对照未复现报告中的连接数和内存增长，根因未确认。[复验环境与采样](requirements/2026-11-25-release-handoff.md#issue-26-的-windows-静置卡死) |
| [#28 CLI 拒绝四段日期版本](https://github.com/Water-Run/deepseek-harness-uncensored/issues/28) | 已关闭 | `d62c7e5193` 修复产品版本解析，工作区另加构建期 `--version` 门禁。下一版安装包为首次包含该修复的正式产物。 |
| [#29 Seep-Reverse-Lab 集成建议](https://github.com/Water-Run/deepseek-harness-uncensored/issues/29) | 开放 | 结论：不引入其 MCP 工具与 PE 引擎，那套工具链依赖 Python `mcp`、Java 与数百 MB 二进制；改为 REA 升到 7.0.0 并随包 Kuna，已在 main（`af848e174e`、`ed9b337688`、`a50bf38607`）。知识层 2026-12-07 移出本版，随下一版交付。出包并复验后回复。 |
| [#30 写作模式仍有限制](https://github.com/Water-Run/deepseek-harness-uncensored/issues/30) | 开放 | 拒答重试只识别回答前 220 字符、长度小于 500 字且未发起工具调用的拒绝；服务端级拒绝不重试。需按报告截图复现并扩分类器或加臂。 |
| [#31 WSL 无静默启动](https://github.com/Water-Run/deepseek-harness-uncensored/issues/31) | 开放 | 桌面应用没有只起服务不开窗的模式；安装包自带 `resources/runtime/cli/bin/dsh-uncensored`，可以 `web --no-open` 代替。绕开 Electron 的 `export-headless` 已在 main（`fd65d849e4`），手册新增「无界面运行」一节。出包并复验后回复。 |
| [#32 图片卡在导入进度条](https://github.com/Water-Run/deepseek-harness-uncensored/issues/32) | 开放 | 已定位为上传并发上限在客户端配置缺失时没有回退默认值，队列永不启动；修复在工作区，随下一版发布后才能关闭。 |
| [#37 非 Electron 部署下四个预设残缺](https://github.com/Water-Run/deepseek-harness-uncensored/issues/37) | 开放 | 包内唯一启动入口是 Electron 以 Node 模式运行，系统 node 读不了 asar，三个自有插件也不在 registry 上。`export-headless` 在 main（`fd65d849e4`）把 `app.asar/dsh` 与 `runtime` 复制成普通目录并写 `bin/dsh`；出包后按 `--version` 与四个预设不带 `broken` 复验再回复。 |
| [#39 团队模式不出子智能体](https://github.com/Water-Run/deepseek-harness-uncensored/issues/39) | 开放 | 任务板没有调度器，`TEAM_POLICY` 缺「主智能体自己拉人」的规则；写作与极简预设没有委派工具却暴露团队开关。修复在 main（`9330ed6341`），出包后复验再关闭。 |
| [#40 插件列表页同步失败](https://github.com/Water-Run/deepseek-harness-uncensored/issues/40) | 开放 | alpha.3 合并丢了 `connectorAccounts` Remote 的运行时挂载，不是批次循环等待。修复在 main（`9390c8e657`），该提交不在 `v2026.12.05.0` 标签内，所以已发布包仍有此缺陷；出包后与 #42 一起复验关闭。 |
| [#42 插件列表未能完成同步](https://github.com/Water-Run/deepseek-harness-uncensored/issues/42) | 开放 | 与 #40 同一症状（2026-12-06 15:55Z），报在 `2026.12.05.0` 安装包上；修复提交 `9390c8e657` 不在该版本标签内。随下一版出包后复验关闭。 |


下列为 2026-11-18 至 19 日的历史交付记录。

[Windows x64 首发交接与缺口清单](requirements/2026-11-19-first-release-handoff.md)记录当前源码和实装的对应关系、剩余任务、Release 核验与资料回退。

**本地 2026.11.18.11 已保留资料安装并启动。** 首次正式发布计划为 Windows x64。当前 36 项完成、8 项进行中、4 项列入后续版本。[开发清单](TODO.md)

## 当前交付

当前 Windows 构建源码 `5f9a129fedc44de85bb6a405b4ae60a866820ead`，显示和内部版本分别为 `2026.11.18.11` 和 `2026.1118.11`。本版包含更新渠道、重定向和差分索引校验。原位更新核对 7,428 个资料文件、实装载荷和启动。[交付与恢复](requirements/2026-11-18.11-delivery.md)

已交付流量 JSON 导出、连接切换及请求竞态修复、可选保护缺失提示。四个正式 npm 提供方完成 rc.3 → rc.4 升级及实际注册，四模式就绪，无 Host 加载警告。CLI 升级不运行依赖构建脚本，不调用模型账号，应用 ASAR 和升级前测试 patch 不变。

18.1 rc.3 候选已验证但未安装；17.7 失败候选仍隔离保留。检查实际外部插件导入 SDK client 和注册情况，不能只以包内文件存在代替运行通过。[历史 18.1](requirements/2026-11-18.1-delivery.md) · [历史 17.8](requirements/2026-11-17.8-delivery.md)

17.5 在此交付记录当时为预发布版本。该旧草稿的清理与本地备份见[新版接手文档](requirements/2026-11-25-release-handoff.md#release-维护记录)。本次没有创建 Release、修改公开资产或上传文件。源码已经推送；远端没有 CI 运行记录，不能记作 CI 通过。

## 当前开发

当前交付 [Windows x64 首发打包交接](requirements/windows-x64-first-release.md)。首发完整候选仍待构建与实装，rc.5 升级暂缓。真实目标保护、资源物理身份、关机与重启以及许可证事项按清单推进。内核和界面验证见 [rc.5 适配](requirements/2026-11-18-dsh-rc4.md#上游-rc5-对照2026-11-19)与[可选运行时反馈](requirements/2026-11-18-optional-runtime-feedback.md)。

已复核当前实装、历史安装器和回退文件的摘要。[同一候选的验收单](requirements/windows-x64-first-release.md#同一候选的验收单)列出每项已有证据及需要候选实包验证的内容。

## Linux 测试与 WSL 状态

Linux x64 验收列入后续版本。继续时使用用户指定的 Fedora 45 x86_64 实体机，经既有 Windows SSH 跳板的 `fedora` 别名访问。连接记录在 `%USERPROFILE%/DSHU-Deliveries/20261118/linux-test-connection.json`。CLI、版本身份、SDK 导入、18.7 依赖及 Frida 预构建已通过，图形界面与门户待验收。打包预检因缺少 `musl-gcc` 退出，工具链源归档已校验。[设备与回收记录](requirements/2026-11-18-linux-test-host.md)

本机 WSL 的 DSHU 专用缓存已经归档并清理，文件系统净增加约 153.2 GiB 空闲。三个工作区及 32 条 stash 已验证可恢复，备份在 `%USERPROFILE%/DSHU-Backups/20261118-wsl-retirement/`，恢复时须同时保留归档和 `borrowed-objects/`。旧 `/home/linzh/.cache/dshu-verification` 路径已移除，不再启动本机 WSL 或调用旧 Linux 构建脚本。

VHDX 实测从约 203.9 GiB 降至 50.7 GiB。北京时间 17:22 和 18:36 均未发现 WSL 虚拟机进程，18:36 的 `WslService` 为 `Stopped`。此前提权任务已退出且未返回压缩回执。Codex 的重连设置尚未操作。[Windows 磁盘与内存收尾](requirements/2026-11-18-linux-test-host.md#windows-磁盘与内存收尾)

## 恢复与运行

18.11 的安装器、资料备份和 18.10 恢复步骤见[本地交付记录](requirements/2026-11-18.11-delivery.md#安装与恢复)。Linux 已验证归档为 17.8。

两版真实 Host 已完成合成资料的[隔离回退与回读](requirements/2026-11-18.11-delivery.md#隔离回退演练2026-11-19)。旧版可读升级前副本，新版资料另存后可重开。

[原始升级前备份](requirements/2026-11-18.11-delivery.md#原始备份完整性复核2026-11-19)的 7,428 个文件也已逐一复核完整性。正式候选的实装资料回退验收仍在[首发验收单](requirements/windows-x64-first-release.md#同一候选的验收单)。

Windows 配置恢复已用实装载荷和独立资料验证。证据与测试替代范围见[启动时的配置恢复](requirements/2026-11-18.9-delivery.md#启动时的配置恢复)。

## 此前已核验的清理及拒绝记录

以下折叠块原位于「清理与工作约束」内，按原样保留。

<details>
<summary>此前已核验的清理及拒绝记录</summary>


第 9 版重复目录 `apps/desktop/.desktop-build/targets/win-x64/unsigned-artifacts/runs/2026-11-15T14-56-42.102Z-iG7VWe/win-unpacked` 已核验 16,411 文件、1,590,707,569 字节，无链接或进程引用，安装器与实装检查通过。删除被自动审批以 `blocked by policy` 拒绝，约 1.48 GiB 保留，未换方式重试。记录为 `windows-unpacked-9-cleanup-rejected.json`。

第 8 版重复目录 `apps/desktop/.desktop-build/targets/win-x64/unsigned-artifacts/runs/2026-11-15T12-15-21.912Z-28UNek/win-unpacked` 已核验 16,410 文件、1,590,704,861 字节，无链接或进程引用，恢复安装器与实装检查通过。删除被自动审批以 `blocked by policy` 拒绝，约 1.48 GiB 保留，未换方式重试。记录为 `windows-unpacked-8-cleanup-rejected.json`。

第 7 版重复目录 `apps/desktop/.desktop-build/targets/win-x64/unsigned-artifacts/runs/2026-11-15T10-08-04.390Z-pQnbhz/win-unpacked` 已核验 16,410 文件、1,590,704,440 字节，无链接或进程引用，恢复安装器与实装检查通过。删除仍被自动审批以 `blocked by policy` 拒绝，约 1.48 GiB 保留，未换方式重试。记录为 `windows-unpacked-7-cleanup-rejected.json`。

第 6 版重复目录 `apps/desktop/.desktop-build/targets/win-x64/unsigned-artifacts/runs/2026-11-15T09-12-09.714Z-r9RSGc/win-unpacked` 已核验 16,411 文件、1,590,690,261 字节，无链接或进程引用，恢复安装器及实装检查通过。删除被自动审批以 `blocked by policy` 拒绝，约 1.48 GiB 仍保留，没有重试。记录为 `windows-unpacked-6-cleanup-rejected.json`。

第 5 版重复构建目录 `apps/desktop/.desktop-build/targets/win-x64/unsigned-artifacts/runs/2026-11-15T06-15-31.325Z-BsBDM7/win-unpacked` 已核验：16,411 文件、1,590,687,914 字节，无链接、无进程引用；恢复安装器和实装检查通过。删除被自动审批以 `blocked by policy` 拒绝，约 1.48 GiB 仍保留，没有重试；回执为 `windows-unpacked-5-cleanup-rejected.json`。此前被拒绝的路径同样保留，不换方式重试。


此前已删除约 2.92 GiB 的 Linux 旧解包逻辑数据；未把它当作 Windows 宿主即时释放量。历史上约 5.78 GiB、两个构建目录及 C 盘约 1.9 GiB 旧解包目录的删除被自动审批以 `blocked by policy` 拒绝，仍保留，没有换方式重试。此前已核验 `.2` 的旧 Windows 解包目录 `D:/DSHU-Delivery-Work/20261115/installer-check-CtUwda`：16,422 个文件、2,035,029,157 字节、无链接或进程引用，原安装包摘要一致。其删除同样被自动审批以 `blocked by policy` 拒绝；约 1.90 GiB 仍保留，未换方式重试，回执为 `old-windows-2-extraction-cleanup-rejected.json`。第 4 版重复构建目录 `apps/desktop/.desktop-build/targets/win-x64/unsigned-artifacts/runs/2026-11-15T03-41-25.591Z-vBjugI/win-unpacked` 也已核验：16,411 文件、1,590,687,931 字节、无链接和进程引用，安装器与已安装版本均已验证。删除被自动审批以 `blocked by policy` 拒绝，约 1.48 GiB 仍保留，未换方式重试；回执为 `windows-unpacked-4-cleanup-rejected.json`。安装包、备份和回执继续保留。

Windows 18.6 的旧 `win-unpacked` 目录包含 16,415 个文件，占 1,590,425,409 字节。核对了保留的恢复安装器和四个载荷文件的摘要，未发现链接或活动进程引用。自动审批以 `blocked by policy` 拒绝递归删除，目录保留。回执位于 20261118 交付目录的 `windows-18-6-unpacked-cleanup-audit.json` 和 `windows-18-6-unpacked-cleanup-rejected.json`。

继续时读取 TODO 并核对实际工作树与安装版本。保持 main、中文提交、正常 Git hooks，不使用 Computer Use。进阶目标保护和所有限额默认关闭；保护按域名/主机规则、服务器/数据库、审计联动顺序推进。

</details>

下一正式版已发布：2026.12.07.0（2026-12-07），12 个资产，正文含五行说明、安装表与 SHA-256 校验块。tag 指向 `6b294b52`；Windows 包构建于 `723b3cee`，与其余四个只差文档。Linux x64 的 DEB 与 RPM 来自同一次 Rocky 打包（更新索引里的摘要必须与上传文件一致）。公开 Issue 只留 `#29`（已回答「下一个版本」）。
