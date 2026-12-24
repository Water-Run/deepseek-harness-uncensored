# DSHU 开发交接

**2026.12.23.1 五个候选包（源码 `fa11b01c0a`）已收录 [24 个主题的网安防御摘编](requirements/2026-12-23-defense-library.md)，关于页第四格改回 PayloadsAllTheThings。** 后续主线 `1e41357c49`–`9900822f3b` 已完成首轮缺口收口、全仓源码深度审计三批修复、TODO 高优先级五组收口、彻底清理真实目标保护以及 DSH `0.3.0-rc.5` / Community `1.8.23` 升级（并明确后续只跟进 `rc` / 正式版）；2026-12-24 决定本版默认隐藏独立「破甲」面板入口（保留后端配置与弹窗组件，顺延下一版）。重打五平台安装包后方可随包交付。下文 `2026.12.23.0` 的实包结果只适用于旧版。

[项目资料索引](requirements/README.md) · [开发清单](TODO.md) · [发布稿](../发布稿/README.md)

当前正式版为 [v2026.12.19.0](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.19.0)。查看[五包验收记录](requirements/2026-12-19-release-acceptance.md)、[发行说明](../发布稿/Release-2026.12.19.0.md)。

## 下一版

主线代码位于 `910e616621` 及随后的文档同步提交（已推送至 `origin/main`），在本地 `2026.12.23.1` 候选包（`fa11b01c0a`）基础上已完成十三笔功能与加固提交：`1e41357c49`–`b4c2100dd7` 完成空会话改名落盘、独立破甲面板、网安只读参考库工具、ASAR 解包、2027 节假日、许可真值表、代理防漏、写作排除 CUA、缓存/账本/更新器/关于页加固；`e4efa4651e` 为更新检查接入所选路线并补齐 Linux 安装前 SHA-512 校验与下载限流记录；`0c75a1de30` 修复余额稀疏窗口基线保留、精确十进制比较、窗口样本计数与清理后滑块锁死；`dcc401ecb8` 优化费用报表节流与范围摘要、统一 `origin === 'side'` 旁问归账并修正空白旁问、未定价 `≥ ` 前缀与阶梯图填充；`d3e99f49eb` 修复破甲面板 `language=none`/`postPromptOrder<=0`/高优先级 `rescueEffort` 提示、补强拒答重试英文句式与短阶梯末臂判定并扩展模型来源正则；`910e616621` 修复底栏 `760px` 限宽与窄屏空行、补全 `StatPopover` 提示与 `ResizeObserver` 防护，并同步记忆页与模式配置页签的实时 `modeOrder`。详见[资料库内容与验证](requirements/2026-12-23-defense-library.md)及[未完成清单](requirements/2026-12-22-next-release-open-items.md)。

`43c347720a` 对应旧候选版 `2026.12.23.0`（网安资料 0 篇），`fa11b01c0a` 对应 `2026.12.23.1`，两者均未包含上述四笔主线改动。Linux arm64 图形启动失败已定位为 Docker 默认 seccomp 禁用 userns 触发 SUID `chrome-sandbox`、按空格截断 `/opt/DeepSeek Harness Uncensored` 导致 `execvp: /opt/DeepSeek` 退出 127；正式发版前需从统一主线提交重打五平台安装包，并复验 Linux arm64 图形启动、Windows 空会话改名冷列表、远端真实模型与第三方 CLI 对照。

## 发布定义（强制）

**发布 = 同一源码提交上的全平台打包、全平台测试与全附件上传。** 只上传 Windows 视为未发布。

每次正式版必须交付并逐个冒烟：

- Windows x64：EXE
- macOS arm64：DMG
- Linux x64：DEB、RPM
- Linux arm64：DEB

同步上传 macOS 更新 ZIP、Windows EXE 与 macOS ZIP 的两份 blockmap 及四份更新索引。正文列出五个安装包与 SHA-256，收集目录保留全部 12 个文件的大小和摘要。任一平台附件或测试回执缺失时，Release 不得标为正式版或 Latest。

## 下一正式版

1. 在[开发清单](TODO.md#下一版)确认范围，核对[内核记录](../kernel/README.md)和[上游版本](requirements/dsh-purge-release-review.md)（DSH 内核只跟进 `rc` / 正式版，不跟进 `alpha`）。从同一个干净提交打包，所有机器显式指定相同的 `--build-version`。
2. 按[真机验收](requirements/2026-12-06-real-usage-acceptance.md)验证最终安装包，记录来源提交和文件摘要。覆盖旧版升级、会话与用户资料保留、图片发送、真实模型、子进程启动和平台依赖。分机操作参考[远端打包手册](requirements/2026-12-07-remote-packaging-runbook.md)，按当次实际主机核实路径。
3. 确认[下一版 Release 说明](../发布稿/Release-下一版.md)已替换为本轮版本和内容，再按[收集和暂存](../apps/desktop/publishing/README.zh.md)生成下载表、校验值和更新器清单。发布后复核公开下载、Latest、标签和[旧客户端的更新路径](requirements/2026-11-25-release-handoff.md#两个已发布版本如何发现新安装包)。
4. 公开下载与摘要核对通过后，立即按[构建后清理规范](requirements/post-build-cleanup.md)清理 `%USERPROFILE%/DSHU-Deliveries/` 及各打包机上的大体积安装包与中间构建目录，只保留轻量回执和验收记录，避免堆积占满 C 盘。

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

保持 main、中文提交和正常 hooks，按用户要求通过命令行和自动化测试操作。创建 GitHub Release、上传发布资产、公开发布、签名和系统重启各按用户授权执行。已公开的 17.5 保留。用户已授权安装和重启 DSHU。周额度降至约 3% 时保存当前成果、缺口和证据，并暂停 Goal 等待续接指令。

高级保护已彻底移除（历史 v4 会话日志中的 `target/admission` 事件保留只读兼容）；所有限额默认关闭，输入预测开启，余额默认 15 秒/最小 3 秒，关闭旁问自动清理关闭，`/clear` 仅旁问可用。全新独立安装器仍在后续计划中。

Windows 构建使用 `VCToolsVersion=14.52.36629`、`MSVCPreviewEnabled=true`。私有 `.env.windows` 使用 npm 官方 registry；代理下载失败后，仅在本次进程中清除代理变量直连成功。供应链检查未放宽。首次 pnpm 烟测超时后，同一运行时独立检查通过；后续成功 run 见交付记录。

## 清理与工作约束

每次构建、验收或正式发布收尾后必须按[构建后清理规范](requirements/post-build-cleanup.md)主动清理大体积二进制产物与中间目录。先查[历次清理与被拒路径](archive/2026-12-16-handoff-history.md#清理与工作约束)和[更早的记录](archive/2026-12-08-handoff-history.md#此前已核验的清理及拒绝记录)。保留被拒路径、失败现场和唯一验收证据。清理按[仓库安全规则](../AGENTS.md#destructive-operations)执行。
