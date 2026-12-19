# 下一版 TODO

当前正式版为 [v2026.12.19.0](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.19.0)。查看[发行说明](../发布稿/Release-2026.12.19.0.md)和[发布验收](requirements/2026-12-19-release-acceptance.md)。

[开发交接](HANDOFF.md) · [项目资料索引](requirements/README.md) · [历史发行说明](../发布稿/README.md)

## 下一版

- [ ] 修复 `export-headless` 在 Electron `44.11.5` 下复制目录 `app.asar/dsh` 报 `ENOENT` 的问题（Electron 44 的 `fs.cpSync` ASAR 包装层仅支持单文件 `copyFileOut`，改用递归目录读取与写出并在实包上补齐五平台冒烟）。
- [ ] 跟进上游 DeepSeek Harness、REA 与 [dsh-purge](requirements/dsh-purge-release-review.md) 新版本及社区反馈。

## 2026.12.19.0 已交付

- [x] 将 DSH 内核从 `0.3.0-rc.2` 正向逐条更新至 `0.3.0-rc.4`，补齐[内核适配记录](../kernel/README.md)与 `kernel/0.3.0-rc.4/` 取舍/验收记录。
- [x] 将内置 REA 升级至 `7.2.0`（288 工具），重做 7.2.0 补丁并固定 Frida `17.23.2`（`17.31.1` 复现 Windows `EBUSY`），实测 Frida/Kuna 与逆向预设主动调用。
- [x] 补全 Seep 345 篇逆向参考文本与 `kb_read` 长文续读，强化逆向预设主动调用引导并完成五平台真实模型验证。
- [x] [dsh-purge Community 版本跟进](requirements/dsh-purge-release-review.md)至 `v1.8.16`：原生补齐四臂重试、影子六态、无工具历史末臂清面 Off 纯文本救援、会话日志自动排除与中文拒答识别加固，保持开箱即用不引入独立设置面板。
- [x] 修复 macOS 打包缺少 Computer Use helper（#61）与个人资料 403 余额消失及多币种显示问题（#62、#63）。
- [x] 在统一提交 `dcbf2c3ccf` 上完成五平台打包、真机/容器深度验收、12 附件上传及 `verify-release.mjs` 公开核验。

范围依据见[下一版范围记录](requirements/2026-12-17-next-release-scope.md)。

## Future

- [ ] [Android 版](requirements/2026-12-16-next-release-gaps.md#android-产品定位)（[#53](https://github.com/Water-Run/deepseek-harness-uncensored/issues/53)）需要大量开发，列为 Future，不列入下一版。既有方案涵盖交互式终端、PRoot Fedora、手机与键盘平板适配；Clash 位于 Android 端，仅为内置 Linux 提供网络出口。

## 2026.12.16.2 已交付

- [x] 合入 #58，补上两个架构的 DEB 升级目录修复、RPM 图标校验和普通账户验收脚本。
- [x] 修正 #59 会话轮次预览方向，补充悬停和键盘聚焦的浏览器回归。
- [x] REA 从 7.0.0 升至 7.1.0，工具目录由 274 项更新为 285 项。
- [x] 同步 [dsh-purge Community 1.8.8](requirements/2026-12-16-next-release-gaps.md#dsh-purge-community-188)，适配项目文档识别与打包校验。
- [x] 核对 [2026.12.16.1 五个候选包](requirements/2026-12-16-next-release-gaps.md#候选包记录)、起始过渡、安装路径、导引与 README 实录。
- [x] 核对 [2026.12.16.2 五包验收](requirements/2026-12-16-candidate-acceptance.md)，包括随包模块、真实模型、项目文档和安装升级。
- [x] 核对 GitHub Latest、五个安装包与四个更新索引。

## 后续验证

- [ ] 核对上游 GitHub 审批和 Issue 策略测试在本仓的适用范围。15 项失败涉及缺失的 `issue-policy.yml`、`issue-lifecycle.yml` 及旧发布机器人接口。调整前先核实工作流触发条件和权限。
- [ ] 跟进 5 项在上版和本版均失败的 SDK 快照。

## 2026.12.15.4 已交付

[候选版清单](requirements/2026-12-15-release-gaps.md)及[交互版](requirements/2026-12-15-release-gaps.html)记录 `2026.12.15.3` 的验收进度。

- Windows 安装器、卸载器和首次导引已完成沙盒验证，包含开始菜单卸载、保留会话重装、同版本修复和跨版本升级。
- **摘掉所有剩余「实验性」标记**：**独立代理**与**目标保护**已转正，保持默认关闭。[验收与范围](requirements/2026-12-13-next-release-todo.md)记录覆盖限制。
- **`dsh-purge` 核心升级至 `v1.7.33`**：已完成，正文未变，只同步版本 pin、锁文件、来源注释、README 与夹具；审计与验证见[差异审计](requirements/2026-12-15-purge-v1.7.33.md)。
- DeepSeek Harness `0.3.0-rc.2` 已按项适配。619 条非合并提交中采用 238 条，跳过 381 条。详见[核查清单](../kernel/0.3.0-rc.2/review.md)和[验收记录](../kernel/0.3.0-rc.2/integration.md)。

## 发布后跟进

- 跟进 macOS 与 Linux 旧客户端通过公开通道升级到当前正式版，核对用户资料保留。回复 `#29` 的 Seep 下半交付，跟进 `#48`、`#50` 的验证结果。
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

### 后续版本（3 项）

- [ ] **全新独立安装器**；当前继续维护现有 DSHU NSIS 安装器。[计划](requirements/desktop-installer-plan.md)
- [ ] **PTC Python 运行时**（[交接记录](HANDOFF.md#202612154-正式版)列为仍未交付）。
- [ ] **个性化推荐**（[交接记录](HANDOFF.md#202612154-正式版)列为仍未交付）。
