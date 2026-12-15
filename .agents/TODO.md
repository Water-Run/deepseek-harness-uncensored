# 下一版 TODO

当前正式版为 [v2026.12.12.2](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.12.2)。上版已完成项见[发布台账](requirements/2026-12-08-next-release-todo.md)、[发行说明](../发布稿/Release-2026.12.12.2.md)和[提交核查](../发布稿/提交核查-2026.12.12.0.md)。下一版范围已定稿，见[下一版范围定稿](requirements/2026-12-13-next-release-plan.md)与[下一版台账](requirements/2026-12-13-next-release-todo.md)。

[12 月 14 日缺口清单](requirements/2026-12-14-release-gaps.md)区分已实现功能、候选开发项与实包验收。新增的单页导引已接入。内核候选版本是否改为 `rc.2` 待定。

## 12 月 13 日原定范围

- **新安装器与卸载器**：此前暂存于 `next/installer-ui` 的实现已恢复至 `main`（保留 `#48` Kuna 文件检查与 `8882036e13` 版本比较修正），分支已收束为本地与远端仅存 `main`；待完成本版真包 `verify:desktop-sandbox`、安装／升级／卸载实机矩阵与 8 语言视觉抽检。
- **摘掉所有剩余「实验性」标记**：**独立代理**与**目标保护**已转正，保持默认关闭。[验收与范围](requirements/2026-12-13-next-release-todo.md)记录覆盖限制。
- **`dsh-purge` 核心升级至 `v1.7.33`**：已完成，正文未变，只同步版本 pin、锁文件、来源注释、README 与夹具；审计与验证见[差异审计](requirements/2026-12-15-purge-v1.7.33.md)。
- **内核升级至 DeepSeek Harness `0.3.0-rc.1`**：按[内核跟进策略](requirements/2026-12-01-kernel-tracking-policy.md)拉取并分诊 `dsh-v0.3.0-rc.1`（领先 `0.2.3-alpha.4` 共 765 提交），重点排查上游实验性 `client-ui-sidechat`（`/side`）与 DSHU 旁问 `/side` 冲突及会话格式／SDK 变更。

## 发布后跟进

- 逐平台复验上一正式版通过公开更新通道发现、下载和安装 `v2026.12.12.2`。回复 `#29` 的 Seep 下半交付，跟进 `#48`、`#50` 的验证结果。
- 评估 Windows 自定义长安装路径下 Git 的目录长度限制。默认安装路径已通过实际快照和文件差异检查。其他暂缓项见[下一版台账第六节](requirements/2026-12-13-next-release-todo.md#六范围外本版不承诺)与[上版台账第十三节](requirements/2026-12-08-next-release-todo.md#十三范围外本版不做防止被当成已交付)。

## 长期项

长期项不随单版关闭，也不阻塞本版发布；状态以实际执行与验收记录为准。

### 进行中（8 项）

- [ ] **真实目标保护**（09.01–09.11、05.06、10.05）：默认关闭。`web-app` 常驻所有者设置入口，确认后切换受控服务。Inspector 可选入口随包，Cua Driver 独立归档准入已验收，桌面包不分发该提供方。Windows 本地文件与 SQLite 规则、审计、文件监听与规则撤销已通过独立 Host 冷重启与实包验证；SSH 映射、PostgreSQL/MySQL 中央关联与未知路径拒绝已交付。远端执行、远端数据库重启、入站、部署、其他协议、物理身份与实体服务器验收继续保留。[本地冷重启](requirements/2026-11-18-protection-cold-restart.md) · [数据库关联](requirements/2026-11-17-database-resource-bindings.md) · [执行层](requirements/2026-11-02-native-execution.md)
- [ ] **网安特化与独立代理**（10.01–10.08）：正式 npm 四包的安装与注册、Codex 移除回装与不兼容恢复已验收；流量筛选、详情、清理与连接重置竞态已修复，详情与 JSON 导出保留留存记录原文及截断标记，正式插件更高版本升级通过。侧栏代理和目标保护开关已验收，其他协议与外部插件仍按实际覆盖范围跟进。[流量查看与导出](requirements/2026-11-18-proxy-traffic-requests.md) · [原始记录](requirements/2026-11-03-browser-proxy.md)
- [ ] **官方版并存与桌面交付**（02.02、02.04、02.06、02.09、02.12、17.07）：保留资料更新、安装目录回退、双实装 Host 资料隔离、两版 Cookie 与 `localStorage`、Platform 存储清理与长路径偏好已用原生 Electron 验证；配置损坏后的诊断、备份与自动重启已通过。Linux x64 与 macOS arm64 已随 `v2026.12.05.0`／`v2026.12.07.0` 发布安装包。剩余是真实登录态、系统重启、签名与正式在线升级。[并存验收](requirements/2026-11-06-stability.md#windows-并存与重启2026-11-18) · [启动恢复](requirements/2026-11-18.9-delivery.md#启动时的配置恢复)
- [ ] **构建产物清理**（17.09）。WSL 专用缓存已归档清理，VHDX 缩小约 153.3 GiB。历史重复安装器与失败解包目录的保留路径、审批回执见[清理与工作约束](HANDOFF.md#清理与工作约束)。当前工作区待核对的文件见[2026.12.12.2 台账第十二节](requirements/2026-12-08-next-release-todo.md#十二发版)。[设备与回收](requirements/2026-11-18-linux-test-host.md)
- [ ] **稳定性与完整需求总验收**（00.08、05.08、05.10、17.01、17.03–17.08）：完整 Web、桌面单元与 Windows 数据保全已验收；Frida 关闭修复、SSH 清理与审计已交付；工作区文件密集变更的 Host 与预览客户端合并已随包实装；PostgreSQL 16.15／MySQL 8.0.46 共 14 项真实引擎场景通过，含数据独立回读与存储重开。剩余原生/关机、任意已有进程、远程设备与商业引擎等场景。[稳定性](requirements/2026-11-06-stability.md) · [真实数据库](requirements/2026-11-17-native-database-engines.md) · [SSH 关闭](requirements/2026-11-17-ssh-shutdown.md)
- [ ] **更新下载与发布路径**（15.06）：日期版原生比较、限流反馈、直接安装、更新渠道与重定向修复、差分索引校验、发布者配置、缓存签名与 SHA-512 复验、失败重试与清单重定向取消均已验收；换目录失败保留旧安装。新包与 DSHU 发布证书的在线升级待验收。[记录](requirements/2026-11-16-release-check.md)
- [ ] **依赖许可证审计**（16.07）：Windows 实包含 920 个 npm 包与 23 份补充声明，931 个声明文件摘要一致；已补入 Frida 及其内嵌组件、Fontkit 解码器与 Unicode 数据、dfa 内嵌解析器与代理认证原始实现的许可，按实包复算为 35 份声明，仍有 6 项待核查。新包分发、剩余署名及对应源码范围待验收。[明细](requirements/2026-11-03-dependency-notices.md)
- [ ] **保护审计与各功能联动**（05.06、09.09–09.11、10.05）：默认关闭，普通调试入口不隐式受保护。SSH 匹配 UUID 与原生 PostgreSQL/MySQL 资源关联已交付，双平台回归、Session 重放与实包检查通过。剩余独立 Worker 部署、数据库物理身份、入站、其他协议与最终装配。[文件回执](requirements/2026-11-17-ssh-resource-receipts.md) · [数据库关联](requirements/2026-11-17-database-resource-bindings.md)

### 后续版本（4 项）

- [ ] **Android＋PRoot Fedora**。
- [ ] **全新独立安装器**；当前继续维护现有 DSHU NSIS 安装器。[计划](requirements/desktop-installer-plan.md)
- [ ] **PTC Python 运行时**（[交接记录](HANDOFF.md#下一正式版)列为仍未交付）。
- [ ] **个性化推荐**（[交接记录](HANDOFF.md#下一正式版)列为仍未交付）。

## 后续顺序

按[下一版范围定稿](requirements/2026-12-13-next-release-plan.md)顺序推进：内核 `0.3.0-rc.1` 候选清点与升级 → `dsh-purge v1.7.33` 升级与 0.3.0 适配 → 新安装／卸载器实机与 Windows Sandbox 验收及全平台发版，同时并行跟进 `v2026.12.12.2` 公开更新通道与 `#29`/`#48`/`#50`。可选保护保持默认关闭。仅 main、中文提交并推送，不使用 Computer Use。
