# 下一版 TODO

**下一个正式版指 `v2026.12.07.0` 之后的那一版。** 本文件按版本换代：每发布一个新版本就重新起一份，已发布的条目随发布归档，不搬进下一版。[2026-12-07 之前的进度](archive/2026-12-08-todo-history.md)与[已完成功能清单（36 项）](archive/2026-12-09-completed-items.md)是历史，不再计入 TODO。

基线 `v2026.12.07.0`（tag `6b294b52`，2026-12-07 14:52：五个安装包、macOS 更新 ZIP 与两个 blockmap、四个 `latest*.yml`，全部 unsigned）。本版首次交付 `main` 上尚未进包的内容：Daybreak 权限与凭据修复 `3238e1c297`、PR #44 三批、#48 Kuna 检查、#49 Linux 发图、#50 OpenCode Go 模型目录、Seep 知识层、三模式规定动作、新对话缺省模式三档、按钮对换、写作资料界面、工作区搜索框修复，以及 `alpha.4` 累计 33 个上游提交（首批 6 项 + `I01–I15`）。安装器与卸载器界面重做（`7680331fb2`、`b76b78defc`）已保留在远端分支 `next/installer-ui` 并延至下一版。

## 本版 TODO（1 项选型、9 项交付待办）

候选版本为 `2026.12.12.0`。**暂停发布**。[首批五包的 Git 快照检查](../kernel/0.2.3-alpha.4/integration.md#四平台成品检查)未通过，修复后需重新打包验收。见[简版 Release 说明](../发布稿/Release-下一版.md)、[31 项产品核查](../发布稿/更新核查-2026.12.12.0.md)与[提交核查](../发布稿/提交核查-2026.12.12.0.md)。下表统计[发布台账](requirements/2026-12-08-next-release-todo.md)的待办，真机验收记在第十二节。

[提示词、快照与旧版校验](requirements/2026-12-11-prompt-and-candidate-verification.md) · [12 月 10 日候选回执](requirements/2026-12-10-desktop-regressions.md) · [关联 Issue](HANDOFF.md#关联-issue)

| 顺序 | 台账节 | 未勾 | 本版交付的事 |
| --- | --- | --- | --- |
| 1 | 一 删除保护 | 0 | PowerShell 在用户命令前设置遇错即停，检查自动变量赋值、递归删除及嵌套调用。已验证受限语言模式、普通子进程和临时文件清理。[双版本回归与会话回放](requirements/2026-12-08-next-release-todo.md#一删除保护先做) |
| 2 | 二 安装器收尾 | 0 | **界面重做延至下一版**（保留在远端分支 `next/installer-ui`，`main` 回退至 `v2026.12.07.0` 安装器与卸载器并保留 `#48` Kuna 检查） |
| 3 | 三 提示词 | 0 | 三处 persona 与配套手册已改成规定动作；快照/两端 SDK 核对与三模式改前/改后真实 API 对比均已完成。[对比记录](requirements/2026-12-11-prompt-and-candidate-verification.md) |
| 4 | 四 按钮对换 | 0 | 旁问在会话面板左侧，1440 和 390 px 下均可点击 |
| 5 | 五 PR #44 残余 | 0 | Windows Sandbox 安装候选后带 key 验证通过，覆盖 shell、显式权限请求、工作区写删改名、缺依赖与代理变量。外置写入列在台账第十三节 |
| 6 | 六 缺省模式 | 0 | 已验证三档设置立即生效，同／跨工作区共创建 12 个新会话，空会话与已删会话均排除 |
| 7 | 七 内核 | 0 | 已适配 24 组功能及 K1–K5。8 组暂缓，安装包与实机复验归第十二节。[核查清单](../kernel/0.2.3-alpha.4/integration.md) |
| 8 | 八 Seep 知识层 | 1 | 完整桌面候选已有 `runtime:declared-entries` 回执。正式版出包后给 #29 补充交付版本 |
| 9 | 九 dsh-purge | 0 | 2026-12-12 核对 [Latest](https://github.com/kingcharleslzy-ai/dsh-purge/releases/latest)，仍为 `v1.7.26`，压缩包摘要和 4 个片段均与锁一致。 |
| 10 | 十 写作资料界面 | 0 | 写作资料阅读器、分栏、缺失文件与空分组在实际 Web 应用的亮暗主题和宽窄屏通过 |
| 11 | 十一 工作区搜索框 | 0 | 输入过滤、中文无匹配提示、键盘与焦点归位、列表滚动及工具搜索行通过。[界面检验](requirements/2026-12-10-selected-verification.md#9四项客户端检验通过) |
| 12 | 十二 发版 | 7 | 干净候选构建、最终回归、同提交五包、逐包真机验收、12 件上传、发布后校验、哈希与 README 回填 |
| — | 零 基线收口 | 1 | Kuna 实包验收随本版新包执行。旧版校验与[发行稿](../发布稿/Release-2026.12.07.0.md)哈希回填已完成 |

下轮评估安装器与卸载器界面及 #47 剩余反馈。其他暂缓项见[台账第十三节](requirements/2026-12-08-next-release-todo.md#十三范围外本版不做防止被当成已交付)。

## 长期项

长期项不随单版关闭，也不阻塞本版发布；状态以实际执行与验收记录为准。

### 进行中（8 项）

- [ ] **真实目标保护**（09.01–09.11、05.06、10.05）：默认关闭。`packages/guard/target-protection` 仍只有源码，没有 bundle 挂载行；Inspector 可选入口随包，Cua Driver 独立归档准入已验收，桌面包不分发该提供方。Windows 本地文件与 SQLite 规则、审计、文件监听与规则撤销已通过独立 Host 冷重启与实包验证；SSH 映射、PostgreSQL/MySQL 中央关联与未知路径拒绝已交付。远端执行、远端数据库重启、入站、部署、其他协议、物理身份与实体服务器验收继续保留。[本地冷重启](requirements/2026-11-18-protection-cold-restart.md) · [数据库关联](requirements/2026-11-17-database-resource-bindings.md) · [执行层](requirements/2026-11-02-native-execution.md)
- [ ] **网安特化与独立代理**（10.01–10.08）：正式 npm 四包的安装与注册、Codex 移除回装与不兼容恢复已验收；流量筛选、详情、清理与连接重置竞态已修复，完整脱敏 JSON 导出已随包验证，正式插件更高版本升级通过。剩余是进阶保护与更广的桌面联动验收。[流量查看与导出](requirements/2026-11-18-proxy-traffic-requests.md) · [原始记录](requirements/2026-11-03-browser-proxy.md)
- [ ] **官方版并存与桌面交付**（02.02、02.04、02.06、02.09、02.12、17.07）：保留资料更新、安装目录回退、双实装 Host 资料隔离、两版 Cookie 与 `localStorage`、Platform 存储清理与长路径偏好已用原生 Electron 验证；配置损坏后的诊断、备份与自动重启已通过。Linux x64 与 macOS arm64 已随 `v2026.12.05.0`／`v2026.12.07.0` 发布安装包。剩余是真实登录态、系统重启、签名与正式在线升级。[并存验收](requirements/2026-11-06-stability.md#windows-并存与重启2026-11-18) · [启动恢复](requirements/2026-11-18.9-delivery.md#启动时的配置恢复)
- [ ] **构建产物清理**（17.09）。WSL 专用缓存已归档清理，VHDX 缩小约 153.3 GiB。历史重复安装器与失败解包目录的保留路径、审批回执见[清理与工作约束](HANDOFF.md#清理与工作约束)。当前工作区待核对的文件见[下一版台账第十二节](requirements/2026-12-08-next-release-todo.md#十二发版)。[设备与回收](requirements/2026-11-18-linux-test-host.md)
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

优先推进[下一版台账](requirements/2026-12-08-next-release-todo.md)的未勾项与发行验收，顺序即台账节序，发版在最后。可选保护按「域名/主机与规则 → 服务器/数据库 → 审计联动」推进，保持默认关闭。仅 main、中文提交并推送，不使用 Computer Use。
