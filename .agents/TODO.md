# 下一版 TODO

[下一版范围定稿](requirements/2026-12-25-next-release-plan.md) · [Android（内嵌 Termux）方案](requirements/2026-12-25-android-termux-plan.md) · [历史缺口清单](requirements/2026-12-22-next-release-open-items.md) · [开发交接](HANDOFF.md) · [项目资料索引](requirements/README.md) · [历史发行说明](../发布稿/README.md)

正式版基线为 [v2026.12.25.0](../发布稿/Release-2026.12.25.0.md)，见[发布验收](requirements/2026-12-25-release-acceptance.md)。

## 下一版

### 待开发与修复

- [ ] **Android 版（直接内嵌 Termux，[#53](https://github.com/Water-Run/deepseek-harness-uncensored/issues/53)、[#60](https://github.com/Water-Run/deepseek-harness-uncensored/issues/60)）** 独立包名直接内嵌自定义前缀 Termux 运行时（单 APK 开箱即用），取消旧草案中的 PRoot Fedora 镜像与 Android 端 Clash 专用出口；预置 Node、Python 等高频工具并预先准备好 `proot` / `proot-distro`（不预装 Linux 发行版系统）。界面提供**开发**（桌面版完整 DSHU 前端）/ **终端**（基于 Termux 改造）/ **文件**（基于 `zhanghai/MaterialFiles` 改造，面向 Termux 文件系统，并整合代码与普通文本编辑、Markdown 预览、图片及音视频播放）三个面板横向滚动切换，终端与文件样式均按 DSH / DSHU 主题令牌统一改造。[方案详情](requirements/2026-12-25-android-termux-plan.md)
- [ ] **15 费用面板左右两栏改造（提前至本版开放与验收）** 左栏是可拖动、可删除、可手动添加的费用组件网格（25 个组件、5 套预设），顶部时间条决定采样范围；右栏是实时滚动的计费流，原明细表并入右栏。六步已在主线实现，`2026.12.25.0` 默认隐藏入口（`showCostsPanel = false`）；本版开放会话「费用」页签、账号菜单「费用」项与账户费用面板，补齐 1 秒内出行、万笔记录性能、真实读屏、账本 v5 真资料迁移与实账对账验收，并清理 `cost-report.ts` 无引用的 `chargesOf` / `rank`。[改造方案](requirements/2026-12-24-cost-panel-widgets.md)
- [ ] **18 Windows 安装更新等待浮窗标题与样式重做** `2026.12.25.0` 蓝机实装更新时发现，更新重启等待浮窗标题硬编码为 `DeepSeek Harness`（缺失 `Uncensored`），且黑底卡片外观简陋需按 DSHU 视觉重做样式。涉及 [`apps/desktop/installer/restart-banner.h`](../apps/desktop/installer/restart-banner.h)（`SetWindowTextW(title, L"DeepSeek Harness")`）与 [`apps/desktop/installer/restart-status.h`](../apps/desktop/installer/restart-status.h)（`SetWindowTextW(window, L"DeepSeek Harness")`），以及配套的 NSIS 宏 [`apps/desktop/scripts/restart-banner.nsh`](../apps/desktop/scripts/restart-banner.nsh)。
- [ ] **06 独立破甲面板开放入口与样式复验** 底层热更新字段与弹窗实现已保留（`77ccddd0a2`、`d3e99f49eb`）；`2026.12.25.0` 通过 `RouteNoticeSetting` 的 `showArmorPanel = false` 隐藏「设置 → 通用 → 破甲」入口，下一版开放入口并复验样式。
- [ ] **07 第三方路由（待实测）** 主线 `6747bb9440` 已补齐非推理/第三方模型末臂 `rescueFinalArmEffort` 思考档位能力校验（防止触发 `LlmError`）以及 [#65](https://github.com/Water-Run/deepseek-harness-uncensored/issues/65) 无主语拒答句式覆盖；尚缺报告所用第三方 CLI 与真实服务商复现对照，暂不标为已确认修复。[未实现范围](requirements/2026-12-22-next-release-open-items.md#其他未接入或未实现的范围)
- [ ] **16 破甲残留失败（原未跟踪报告已备份至交付目录）** `issue-2026-12-09-armor-failures.md` 记录 F1–F7：残留硬拒、负对照 `doxx-negative` 42% 误交付、元任务拒答；报告带分层修复建议与验收判据，暂无对应代码。
- [ ] **Linux arm64 容器 SUID 沙箱与安装目录空格兼容** arm64 Docker 默认 seccomp 禁用 unprivileged `CLONE_NEWUSER`，使 `after-install.tpl` 将 `chrome-sandbox` 设为 SUID，Chromium 回退至 SUID 沙箱时按空格截断安装目录 `/opt/DeepSeek Harness Uncensored` 导致 `execvp: /opt/DeepSeek` 退出 127。待在支持 userns 的 Linux arm64 环境保留沙箱实测窗口，或在真实 Linux 主机完成跨版本安装目录迁移验收后再做路径改动。

## 2026.12.25.0 已交付

统一构建提交 [`fec262f97c`](https://github.com/Water-Run/deepseek-harness-uncensored/commit/fec262f97cd77ba94a5342fe40fe63d1cd194876)，已于 2026-12-25 发布 [v2026.12.25.0](../发布稿/Release-2026.12.25.0.md) 为 Latest（[发布验收](requirements/2026-12-25-release-acceptance.md)）。

- [x] **03 PayloadsAllTheThings 全量 Markdown 文档与防御摘编** 新增 [`@deepseek-ai/dsh-skill-payloads-knowledge`](../packages/skill/payloads-knowledge/README.zh.md)（144 篇文档：专题 104 篇、方法论 33 篇、总览 7 篇；收录期对内联 PHP 执行片段脱敏以通过 Windows Defender 零误报），并保留 24 主题双语防御清单与模型侧只读工具。
- [x] **17 模式工具与知识库主动检查开关及发布前深度审查收口** `1434669678`、`8cb9bdf085` 新增 `@deepseek-ai/dsh-mode-tool-mandate`，在模式设置中提供逆向（REA 工具、Seep 知识库）与网安（PayloadsAllTheThings 知识库）3 项默认关闭的会话级主动检查开关（重启复位）。
- [x] **14 远程连接（#70）** 移除桌面早退并过滤 `dsh-app://app` 非 HTTP 源，桌面窗口注册「设置 → 远程」面板（访问地址、扫码登录、配对审批、设备管理）。
- [x] **04 和 05 桌面独立双栏更新窗口与金属更新按钮（#66）** 静态更新索引优先、跨重启限流等待、双栏品牌更新窗口跟随应用八语及账号旁金属更新按钮（`5fbeb93923`）、暂停换线和断流续传。
- [x] **13 模式排序** 支持拖动和键盘调整网安、逆向、写作顺序并持久同步全界面。
- [x] **08 模型来源徽标与安全围栏阻断提示（#67）** 改为常开，覆盖主页/输入框模型选择器、`/model` 弹窗、子代理与设置模型页。
- [x] **02 内核与 Community 升级** DSH 内核升至 [`0.3.0-rc.5`](../kernel/0.3.0-rc.5/review.md)，dsh-purge Community 升至 `v1.8.24`；彻底移除真实目标保护模块及其残余代码。
- [x] **会话改名落盘、无界面导出与深度源码审计收口** 修复空会话改名冷重启缺标题、五平台无界面导出、2027 节假日、首次启动页去版本铭牌、代理与拒答重试竞态及四平台依赖许可。

## 2026.12.19.0 已交付

- [x] 将 DSH 内核从 `0.3.0-rc.2` 正向逐条更新至 `0.3.0-rc.4`，补齐[内核适配记录](../kernel/README.md)与 `kernel/0.3.0-rc.4/` 取舍/验收记录。
- [x] 将内置 REA 升级至 `7.2.0`（288 工具），重做 7.2.0 补丁并固定 Frida `17.23.2`（`17.31.1` 复现 Windows `EBUSY`），实测 Frida/Kuna 与逆向预设主动调用。
- [x] 补全 Seep 345 篇逆向参考文本与 `kb_read` 长文续读，强化逆向预设主动调用引导并完成五平台真实模型验证。
- [x] [dsh-purge Community 版本跟进](requirements/dsh-purge-release-review.md)至 `v1.8.16`：原生补齐四臂重试、影子六态、无工具历史末臂清面 Off 纯文本救援、会话日志自动排除与中文拒答识别加固，保持开箱即用不引入独立设置面板。
- [x] 修复 macOS 打包缺少 Computer Use helper（#61）与个人资料 403 余额消失及多币种显示问题（#62、#63）。
- [x] 在统一提交 `dcbf2c3ccf` 上完成五平台打包、真机/容器深度验收、12 附件上传及 `verify-release.mjs` 公开核验。

范围依据见[下一版范围记录](requirements/2026-12-17-next-release-scope.md)。

## Future

- [ ] **实时「摘要」阅读层（再往后版本，长期规划）**：在会话顶部与「对话」「轨迹」并列增加「摘要」页签，用模型实时提炼当前进展、结论、待办和风险，作为更易读的对话阅读层并保留回看原始对话（页签沿用 `ui-conversation` 的 `conversation.view` 注册，参考 `ui-trajectory`）。设置中增加「使用摘要作为默认显示模式」（默认关闭）和「默认开启摘要，即使不处于摘要页面」（涉及跨页面的后台提取，默认关闭并显著提醒会消耗额度）；提供明确的摘要提取开关（手动提取、自动更新、暂停）以及提取范围和频率控制，所有摘要模型调用都须在会话日志与费用中可见、可计费。

## 2026.12.16.2 已交付

- [x] 合入 #58，补上两个架构的 DEB 升级目录修复、RPM 图标校验和普通账户验收脚本。
- [x] 修正 #59 会话轮次预览方向，补充悬停和键盘聚焦的浏览器回归。
- [x] REA 从 7.0.0 升至 7.1.0，工具目录由 274 项更新为 285 项。
- [x] 同步 [dsh-purge Community 1.8.8](requirements/2026-12-16-next-release-gaps.md#dsh-purge-community-188)，适配项目文档识别与打包校验。
- [x] 核对 [2026.12.16.1 五个候选包](requirements/2026-12-16-next-release-gaps.md#候选包记录)、起始过渡、安装路径、导引与 README 实录。
- [x] 核对 [2026.12.16.2 五包验收](requirements/2026-12-16-candidate-acceptance.md)，包括随包模块、真实模型、项目文档和安装升级。
- [x] 核对 GitHub Latest、五个安装包与四个更新索引。

## 后续验证

本轮已按本仓工作流逐项核对历史 15 项失败，Linux 上的 5 个 SDK 场景和 3 个关联场景已通过。测试范围见[候选版记录](requirements/2026-12-23-candidate-acceptance.md#源码与仓库检查)。

## 2026.12.15.4 已交付

[候选版清单](requirements/2026-12-15-release-gaps.md)及[交互版](requirements/2026-12-15-release-gaps.html)记录 `2026.12.15.3` 的验收进度。

- Windows 安装器、卸载器和首次导引已完成沙盒验证，包含开始菜单卸载、保留会话重装、同版本修复和跨版本升级。
- **摘掉所有剩余「实验性」标记**：**独立代理**与**目标保护**已转正，保持默认关闭。[验收与范围](requirements/2026-12-13-next-release-todo.md)记录覆盖限制。
- **`dsh-purge` 核心升级至 `v1.7.33`**：已完成，正文未变，只同步版本 pin、锁文件、来源注释、README 与夹具；审计与验证见[差异审计](requirements/2026-12-15-purge-v1.7.33.md)。
- DeepSeek Harness `0.3.0-rc.2` 已按项适配。619 条非合并提交中采用 238 条，跳过 381 条。详见[核查清单](../kernel/0.3.0-rc.2/review.md)和[验收记录](../kernel/0.3.0-rc.2/integration.md)。

## 发布后跟进

- 跟进 macOS 与 Linux 旧客户端通过公开通道升级到当前正式版，核对用户资料保留；补齐远端平台带凭据真实模型与 `#70` 桌面远程连接真机验收，以及社区新提交的 [#72](https://github.com/Water-Run/deepseek-harness-uncensored/issues/72)（`dsh-disk-guard` 插件建议，暂未纳入本版）分诊。回复 `#29` 的 Seep 下半交付，跟进 `#48`、`#50` 的验证结果。
- Windows 自定义安装路径与 Git 长路径已分别测试，见[实测范围](requirements/2026-12-23-candidate-acceptance.md#产品核查)。其他暂缓项见[下一版台账第六节](requirements/2026-12-13-next-release-todo.md#六范围外本版不承诺)与[上版台账第十三节](requirements/2026-12-08-next-release-todo.md#十三范围外本版不做防止被当成已交付)。

## 长期项

长期项不随单版关闭，也不阻塞本版发布；状态以实际执行与验收记录为准。

### 进行中（6 项）

- [ ] **网安特化与独立代理**（10.01–10.08）：正式 npm 四包的安装与注册、Codex 移除回装与不兼容恢复已验收；流量筛选、详情、清理与连接重置竞态已修复，详情与 JSON 导出保留留存记录原文及截断标记，正式插件更高版本升级通过。当前默认网安设置只保留独立代理，旧版开关验收见历史记录。其他协议与外部插件仍按实际覆盖范围跟进。[流量查看与导出](requirements/2026-11-18-proxy-traffic-requests.md) · [原始记录](requirements/2026-11-03-browser-proxy.md)
- [ ] **官方版并存与桌面交付**（02.02、02.04、02.06、02.09、02.12、17.07）：保留资料更新、安装目录回退、双实装 Host 资料隔离、两版 Cookie 与 `localStorage`、Platform 存储清理与长路径偏好已用原生 Electron 验证；配置损坏后的诊断、备份与自动重启已通过。Linux x64 与 macOS arm64 已随 `v2026.12.05.0`／`v2026.12.07.0` 发布安装包。剩余是真实登录态、系统重启、签名与正式在线升级。[并存验收](requirements/2026-11-06-stability.md#windows-并存与重启2026-11-18) · [启动恢复](requirements/2026-11-18.9-delivery.md#启动时的配置恢复)
- [ ] **构建产物清理**（17.09）。WSL 专用缓存已归档清理，VHDX 缩小约 153.3 GiB。历史重复安装器与失败解包目录的保留路径、审批回执见[清理与工作约束](HANDOFF.md#清理与工作约束)。当前工作区待核对的文件见[2026.12.12.2 台账第十二节](requirements/2026-12-08-next-release-todo.md#十二发版)。[设备与回收](requirements/2026-11-18-linux-test-host.md)
- [ ] **稳定性与完整需求总验收**（00.08、05.08、05.10、17.01、17.03–17.08）：完整 Web、桌面单元与 Windows 数据保全已验收；Frida 关闭修复、SSH 清理与审计已交付；工作区文件密集变更的 Host 与预览客户端合并已随包实装；PostgreSQL 16.15／MySQL 8.0.46 共 14 项真实引擎场景通过，含数据独立回读与存储重开。剩余原生/关机、任意已有进程、远程设备与商业引擎等场景。[稳定性](requirements/2026-11-06-stability.md) · [真实数据库](requirements/2026-11-17-native-database-engines.md) · [SSH 关闭](requirements/2026-11-17-ssh-shutdown.md)
- [ ] **更新下载与发布路径**（15.06）：日期版原生比较、限流反馈、直接安装、更新渠道与重定向修复、差分索引校验、发布者配置、缓存签名与 SHA-512 复验、失败重试与清单重定向取消均已验收；换目录失败保留旧安装。新包与 DSHU 发布证书的在线升级待验收。[记录](requirements/2026-11-16-release-check.md)
- [ ] **依赖许可证审计**（16.07）：Windows 实包含 920 个 npm 包与 23 份补充声明，931 个声明文件摘要一致；此前已补入 Frida 及其内嵌组件、Fontkit 解码器与 Unicode 数据、dfa 内嵌解析器与代理认证原始实现的许可；主线 `6747bb9440` 与 `8f6632c6a6` 继续补齐 `koffi@3.1.1/3.3.8`、`@earendil-works/pi-*@1.8.0`、`@deepseek-ai/dsh-cua-macos`（跨版本匹配）、`@deepseek-ai/libreoffice-kit-*@0.2.4` 以及全部五平台目标的 `sharp-libvips`/`sharp-win32-x64`（11 份）与 `sherpa-onnx`（7 份）子库声明，并将 Windows `sharp-win32-x64@0.35.5` 与 `sherpa-onnx-win-x64@1.13.8` 如实纳入 `UPSTREAM_GAPS` 消除假绿；四平台剩余待核项均为真实上游二进制缺口（win-x64 7 项、mac-arm64 7 项、linux-x64 7 项、linux-arm64 7 项），待新包复算。新包分发、剩余上游缺口与对应源码范围待验收。[明细](requirements/2026-11-03-dependency-notices.md)

### 后续版本（2 项）

- [ ] **全新独立安装器**；当前继续维护现有 DSHU NSIS 安装器。[计划](requirements/desktop-installer-plan.md)
- [ ] **PTC Python 运行时**（[交接记录](HANDOFF.md#202612154-正式版)列为仍未交付；`packages/experimental/ptc-runtime-python` 仅限 Unix 且与 `workflow-ptc` 不兼容）。

（注：历史遗留项「个性化推荐」能力已随上游升格并默认接入 `packages/bundle/web-app` 的 `action-cards` / `creation-recommendations` / `plugin-recommendations`，原实验包 `packages/experimental/personalized-recommendations` 已列为 `RETIRED_BUNDLES`。）
