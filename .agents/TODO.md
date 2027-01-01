# 下一版 TODO

[下一版范围定稿](requirements/2026-12-25-next-release-plan.md) · [Android 原方案](requirements/2026-12-25-android-termux-plan.md) · [历史缺口清单](requirements/2026-12-22-next-release-open-items.md) · [开发交接](HANDOFF.md) · [项目资料索引](requirements/README.md) · [历史发行说明](../发布稿/README.md)

正式版基线为 [v2026.12.31.0](../发布稿/Release-2026.12.31.0.md)（[发布前复核](requirements/2026-12-31-release-readiness.md)），上一版为 [v2026.12.25.0](../发布稿/Release-2026.12.25.0.md)（[发布验收](requirements/2026-12-25-release-acceptance.md)）。

## 下一版

### 2026.12.31.0 之后

- [ ] **写作模式的优化扩展** 在现有写作模式（破甲完全自由写作、七类写作手册与 `story/` 资料管理）的基础上规划并实现写作模式的优化扩展。
- [ ] **Android：Mobile Use** 利用无障碍权限，在手机和平板上提供类似 Computer Use 的能力：智能体读取当前界面并执行点按、滑动、输入和返回，操作设备上的其他应用。动手前先定下四件事：
  - 接入方式：能否复用 [Computer Use](../packages/computer-use/cua/README.zh.md) 的应用、窗口与授权模型，由 Android 提供方实现；原生侧用 `AccessibilityService` 读取控件树、派发手势，截图需要 Android 11 及以上。
  - 授权：无障碍权限由用户在系统设置里手动开启。Android 13 及以上对侧载应用还要先“允许受限制的设置”，需要引导页。默认关闭，按应用授权，敏感操作沿用现有确认。
  - 可见与可停：操作期间常驻提示，并能一键停止。
  - 验收：Android 16 模拟器，以及小米 13 与小米平板 6 Pro（HyperOS 的后台限制可能关闭无障碍服务）。
- [ ] **Android 启动与恢复提速** 使用反馈：从后台恢复或重新启动本机服务，通常要等几十秒。界面上“通常只需数秒”的说法不符合实际，已改为几十秒。
  - 先在小米 13 与小米平板 6 Pro 上分段计时：Fedora 校验与准备、PRoot 启动、Node 加载 Host、网页首屏。冷启动、服务仍在运行时切回、服务被系统结束后恢复要分开测。
  - 按实测耗时从大到小处理，并记录每项改动前后的数据。服务仍在运行时切回，不应重新走启动流程。
- [x] **Android 外观与终端** 默认外观改为跟随系统，启动与加载画面使用同一深浅色；终端里的链接在内置浏览器打开，右上角可改用系统浏览器；点按终端里的目录和文件可在文件页打开。[使用说明](../apps/android/README.zh.md#three-shared-panels)
- [ ] **打包结果受构建顺序影响** 各包并行打包。源码引用了只列在 `devDependencies` 的工作区包时，对方产物已生成就内联，未生成就保留成外部引用，安装包里可能找不到它。`dsh-api-mode-dossiers` 曾因此让 Android 本机服务无法启动，已改为声明对等依赖。`tmux-context`、`repeat-tool-reminder`、`session-query`、`tool-skill` 和 `webworker-packer` 有同样的写法，需逐个处理，并让打包在遇到未解析的引用时失败。
- [x] **桌面更新按钮** 检查、下载、暂停、校验、安装和重试状态统一使用金属样式。

### 2026.12.27.0 候选已实现

- [x] [DSH 0.4.0-rc.1](../kernel/0.4.0-rc.1/review.md) 选取 180 个上游提交，完成 [Community 1.9.6](requirements/2026-12-29-community-1.9.6.md) 适配（含 `#77` 工具不存在防误判、模型/提供商范围限制、工具返回尾拒答重试收严与排除预设空段撤回单测），并收口 `#75` 模型行排版与五项静态门禁（`7122a2220c`）。

[缺口与复验](requirements/2026-12-27-next-release-gaps.md) · [实现记录与证据](requirements/2026-12-26-next-release-implementation.md) · [验收清单](../发布稿/下一版验收清单.md) · [用户更新说明](../发布稿/Release-下一版.md)

- [x] **Android（#53、#60）** 默认从左到右是文件、开发和终端。开发居中，当前页文字使用主题色并配滑动底部指示条，展开侧栏或抽屉时原生顶栏左上角图标以主题色高亮。横竖屏自动避让异形屏区域，横屏下顶部栏、工具栏、终端标题与扩展键及文件行距收紧，文件主目录切换为单行横向胶囊快捷入口；离线开发栈扩展至 Fedora 45 多语言/数据库与逆向安全工具链（`arm64-v8a` 候选 APK 约 761.34 MiB，16 KB 对齐），彻底按 Android 原生范式重构移动端交互（全屏二级页统一左上角返回并覆盖原生三栏而非弹窗叉号、设置首页类系统分组卡片与副标题、模式页 2×2 四方格与网安独立代理排版修复、未选工作区前直接进入网安模式授权确认、通用设置新增默认开启的「环境背景提示」开关注入 Android PRoot Fedora 与内置工具链背景、YAML 编辑器实时语法高亮与逐行诊断提示、主页工作区与模式胶囊左右对称对齐，以及 DSH 工作区/预览/交付文件通过 `DshuNativeOpen` 原生桥接到文件面板、内置查看器、系统应用选择器与终端；横屏与平板/桌面实时保留类桌面布局）；终端修复 `beginBatchEdit` 导致无法输入与命令模式误唤起安全键盘 P0 缺陷并补齐 `S-Tab`/`Home`/`End`/`PgUp`/`PgDn` TUI 扩展键；运行中覆盖升级 APK 区分包更新时间不误报中断；外部链接调用标准 Android 系统应用选择器，DeepSeek 登录走独立无桥接内置浏览器浮层；提供常驻前台通知保活、数据安全原子落盘、存储管理、镜像导入导出、加密个人备份和独立回退。[构建与使用](../apps/android/README.zh.md)
- [x] **Android 内置 WebView 浏览器** 独立无桥接浮层（`InAppBrowser.kt`）接管开发页外链、`BrowserLogin` 登录授权弹窗与 Markdown 预览外链，适配横屏紧凑工具栏与异形屏避让，保留返回、刷新、复制链接与系统浏览器兜底。[设计记录](requirements/2026-12-26-android-in-app-webview.md)
- [x] **15 费用面板与长会话布局复验** 开放账号和会话入口，深入打磨宽屏左右分栏（960px 断点、640px 四列图表）与右侧流水动态（进行中状态胶囊、筛选小计、新条目到达高亮、一键复位时间窗、面积图指针滑查与环形图图例交互），并修复长会话问答/压缩气泡间距与滚动条主题切换竞态（`7eeaa572fe`，Chromium + WebKit 全部 E2E 与账户包 V8 100% 覆盖通过；宽屏停靠会话面板按 DSHU 配置保留 99.5px 偏移）。[方案](requirements/2026-12-24-cost-panel-widgets.md)
- [x] **18 Windows 与桌面更新窗** 更新重启等待窗显示完整产品名，改进图标、高分屏、动画和深浅色；更新中心改用自绘下载链路下拉菜单，已是最新时居中显示勾选提示并隐藏链路选择；模式排序改为长按拖动。
- [x] **Linux arm64** DEB 使用无空格目录，保留菜单与产品显示名。[升级说明](../docs/upgrade-guide/v0.3.0-rc.5/linux-arm64-install-directory/guide.zh.md)
- [x] **macOS 更新（#74）** [10 件桌面附件演练](requirements/2026-12-26-remove-macos-zip.md)通过，索引直接列出 DMG 并修复未签名构建 `cdhash` 校验失败与本地网络权限声明；`2026.12.25.0` 及之前所有未签名 macOS 版本须手动覆盖 DMG 一次，升级后后续可正常自动更新。

### 待验收与未纳入候选

- [x] **赞助支持入口（爱发电）** 在客户端左下角 `…` 菜单（与「设置」「关于」同级）新增「赞助」入口与根级 `product-sponsor` 弹窗（自由软件与 GPL-3.0-or-later 说明、25×25 矢量二维码、打开爱发电、复制链接与原生分享/剪贴板回退），并在仓库 `README.md` 的 `## Credit` 下方、`## 友链` 正上方增加不折叠的爱发电赞助区块与深蓝品牌卡片；同步居中并补齐桌面引导「正在加载设置…」页的旋转加载指示。
- [ ] **Android** 数据安全修复与自行构建的 PRoot 已通过 Android 16 ARM64 模拟器验证，[根因、处理方式与结果](requirements/2026-12-31-android-runtime.md)。待完成：六平台从同一提交打包、正式签名，小米 13 与小米平板 6 Pro 用户态手工复验（HyperOS 安装确认、息屏与厂商后台策略、飞行模式、相册、局域网或 Tailscale 配对）。
- [ ] **Android 开发页侧栏终端的输入模式** 终端页可在“中文”和“命令”之间切换，开发页右侧栏里的网页终端没有这个切换，拼音输入法会把命令转成候选词。目前需改用英文输入法，或在终端页输入命令。
- [ ] **15 费用** 补验真实历史资料的账本迁移、充值、赠额、折扣、外部消费及真实读屏。八语布局与万笔记录拖动已在浏览器验证。
- [ ] **桌面** 从正式发版提交统一构建，完成签名、许可复核与公开在线更新验证。候选包已覆盖四平台本地资料迁移与真实问答、发图回读。
- [ ] **07 第三方路由** [#65](https://github.com/Water-Run/deepseek-harness-uncensored/issues/65) 已关闭，未使用原报告的 CLI 和服务商完成可复现对照。
- [ ] **06、16** [原计划](requirements/2026-12-25-next-release-plan.md)中的策略面板和重试规则调整未纳入该候选。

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

- [ ] **Android：PRoot 性能优化** 排在启动与恢复提速之后。在[自行构建的 PRoot](requirements/2026-12-31-android-runtime.md) 里降低系统调用拦截和路径转换的开销，让编译、安装依赖和大量小文件读写更充分地利用设备性能。先建立固定基准（进程创建、文件元数据、`git status`、依赖安装），再决定补丁；改动不得影响已修复的硬链接与主目录行为。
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

- 跟进 macOS 与 Linux 旧客户端通过公开通道升级到当前正式版，核对用户资料保留，补齐 `#70` 桌面远程连接真机验收。[#72](https://github.com/Water-Run/deepseek-harness-uncensored/issues/72) 已关闭，插件未纳入本版。回复 `#29` 的 Seep 下半交付，跟进 `#48`、`#50` 的验证结果。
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
