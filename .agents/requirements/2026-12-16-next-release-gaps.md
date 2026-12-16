# DSHU 2026.12.16.2 验收与 Android 方案讨论

以 [DSHU 2026.12.15.4](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.15.4) 为基线。[2026.12.16.2 正式版](2026-12-16-release-acceptance.md)已交付桌面修复、dsh-purge 与 REA 同步。下方保留候选包对照和 Android 讨论稿。当前范围见[下一版清单](../TODO.md#下一版)。

## 本轮修复与判定

- [#56](https://github.com/Water-Run/deepseek-harness-uncensored/issues/56) 为高优先级安装故障。旧版三个 Linux 包的资源和图标都仅属主可读。合入 [#58](https://github.com/Water-Run/deepseek-harness-uncensored/pull/58) 后，补测发现 dpkg 继承旧目录权限。迁移只处理旧包拥有的 0700 目录。验收遵循[系统安装与升级规则](2026-12-06-real-usage-acceptance.md#linux-系统安装与升级)。
- [#59](https://github.com/Water-Run/deepseek-harness-uncensored/issues/59) 为中优先级布局回归。88 轮交互用例复现左侧导航向工作区展开。已恢复向右展开，鼠标、键盘和窄屏回归通过。
- [#57](https://github.com/Water-Run/deepseek-harness-uncensored/issues/57) 为旧版分类漏判。按报告原文回放，在没有工具调用时，12 月 12 日版判为已交付，12 月 15 日版判为拒答。该分类只决定是否继续检查重试条件，无法保证模型后续接受请求。报告未附事件记录，无法确认当时的调用、预算或实际重试次数。本轮保留现有隐私保护与预算。
- Windows 调整安装页说明、路径与现代选择器，验证进度开始时的过渡。首次启动和升级均等「开始」出现再确认，点击后淡入工作区。日常重启、同版修复不重复引导。
- README 旧安装动图在进度约 66% 处可复现块状残影，同阶段原始截图正常。已改用无损帧直接编码。

## dsh-purge Community 1.8.8

[上游发行版](https://github.com/kingcharleslzy-ai/dsh-purge/releases/tag/v1.8.8)对应提交 `9435f9be442dd60c94b248e95e66a5442493384a`。[与 1.7.33 对比](https://github.com/kingcharleslzy-ai/dsh-purge/compare/v1.7.33...v1.8.8)共 52 个提交。发行归档 `dsh-purge-community-1.8.8.tgz` 的 SHA-256 与发布资产摘要及 `SHA256SUMS.txt` 一致，许可为 MIT。具体版本、时间与摘要见[产品清单](../../product.json)。

DSHU 同步 `lib/patches/shared.mjs` 和 `lib/boost.js` 中的核心片段。发布归档中的两个文件与上一版逐字节一致，[中英文四个片段的摘要](../../packages/context/uncensored-armor/armor-core.lock.json)不变。保留原许可来源。DSHU 在中英文提示词中单独区分项目背景、引用示例和当前请求。示例命令不授予执行权限。上游插件的无条件执行要求不引入。

打包时逐文件核对 ASAR 与准备清单，区分文件缺失、多余、重复、大小、摘要和可执行权限异常，并报告不匹配的相对路径。Windows 原生文件单独区分链接、大小及内容错误。DSHU 使用独立安装器，不接入上游插件的 Scoop 安装查找、外部应用替换和运行时修复。

`2026.12.16.2` 与上一轮 `2026.12.16.1` 分开验收。下方记录与 README 动图对应 `2026.12.16.1`，旧包摘要不得用于新版发布。

## 候选包记录

构建提交为 [`3b55447300`](https://github.com/Water-Run/deepseek-harness-uncensored/commit/3b554473005903e8e33d9d8a664aa2075aa44b89)。以下为内部测试包，尚未发布。按 SHA-256 区分候选包与上版安装包。

| 平台 | SHA-256 |
| --- | --- |
| win-x64.exe | `efe57fe4015d8303e4862f60a95248b45ad70d05562e17eca118dcce5f7c66a1` |
| mac-arm64.dmg | `5840b674fbba9206460e5d6bb44902aad0db59b2426deea52458a2440250df22` |
| linux-x64.deb | `ebf0ee2ead4471009d36913b94a39b82958284223e146775109172873faaa33a` |
| linux-arm64.deb | `5fcd9ae752e3e0c16cbc832c1aa26c7d21e9dd3744afadbcf90584fa4c4a9d99` |
| linux-x64.rpm | `8712ac8d7a78408ace81bd33a35f80d719b334fdef08090b5f63c67c5eb24091` |

- 随包 REA `7.1.0` 在五个包上都用各自的 Node 完成初始化、枚举 285 项工具、只读分析自建 JavaScript 样例和正常退出。仅测本地样例，未接入另装的 Ghidra、IDA 或 Hopper。
- 五个包均在隔离配置中完成首次进入、两张图片、工具回执、第二条消息和同版重启。使用本地回放服务验证附件和消息，不涉及真实账号或付费请求。
- Linux 两个 DEB 与一个 RPM 均在完整安装桌面依赖的 Debian 13、Fedora 44 容器中验证。从上一版升级和卸载后全新安装均通过。另在隔离测试中用 UID 65534 验证旧包失败、升级修复、全部八种图标、命令入口、卸载清理及自建目录和符号链接目标的权限。
- Debian x64 和 Fedora x64 用已安装的桌面入口启动。Debian 在 63 MiB 共享内存的容器内曾出现主窗和崩溃提示并存。以相同分辨率 1360 × 880 和 768 MiB 共享内存复测通过，观测峰值约 81 MiB。
- ARM64 Docker 禁止创建用户命名空间，容器内 Chromium 未能启动。使用容器内安装的程序与桌面文件，在 Ubuntu 上隔离挂载至原路径，保留 AppArmor，普通用户启动成功。此结果不覆盖禁用用户命名空间的环境。
- macOS 挂载 DMG 后复制应用测试。Linux 的图片和会话回归从 DEB、RPM 解包运行，与系统安装检查分别记录。x64 DEB 第一次发送时超时，截图中内容仍在输入区。单独重跑同包通过。
- Windows 通过安装包沙盒检查 8 项。原生夹具中英文各 18 项，含目录取消和确认、无效路径、安装失败与恢复。实测灰色路径、中文空格目录和悬停全文。 通过开始菜单卸载后保留非空会话，重装后重新显示导引，同版重启直接进入。从上一正式版覆盖升级后，约 10.1 秒显示「开始」。再次打开与运行同版修复均未重播。实测点击「开始」后导引透明度从 1 下降至约 0.05，再显示工作区。

README 三段动图使用候选包实录。安装时同步截取桌面，确认原生窗口抓图偶发的纯色帧在桌面上显示正常。丢弃无内容的抓取帧后，从无损原始帧直接生成 WebP。安装 165 帧、卸载 138 帧、首次启动 164 帧。Chrome 实播及两套解码器全部 467 帧的 RGBA 比对通过。

## REA 升级

| 项目 | 当前状态 | 下一步与验收 |
| --- | --- | --- |
| 版本 | [产品清单](../../product.json)已更新至 7.1.0，实测 285 项工具。[上游正式版 7.1.0](https://github.com/morluto/rea/releases/tag/rea-agents-7.1.0) 对应 `57fb885602b99388366fd3a55d2c0dbf3ac12ac3`，npm 的 [latest](https://registry.npmjs.org/rea-agents/latest) 同为 7.1.0 | 版本、依赖、锁文件与关于页见[候选包验收](2026-12-16-candidate-acceptance.md) |
| 补丁 | npm 发布包通过 SHA-512 校验。对 [7.0.0 补丁](https://github.com/Water-Run/deepseek-harness-uncensored/blob/8ce63988f5/patches/rea-agents@7.0.0.patch) 执行 `git apply --check`，11 个路径中 6 个找不到，另有 3 个上下文不匹配 | [7.1.0 补丁](../../patches/rea-agents@7.1.0.patch)已适配新版清理状态和分块文件。同步源码和[桌面运行时补丁规则](../../apps/desktop/scripts/runtime-patch-policy.ts)，验证干净安装与随包运行时 |
| 接口 | 7.1.0 调整大结果摘要、错误重试字段和部分旧结果的兼容性 | 核对结果展示、分页、历史会话重开与错误提示。验证关闭、取消、并发会话隔离、退出清理及目标保护 |
| 成品 | 随包版本与只读样例见上表。另用 Windows 本机 Kuna 跑通自建样例 | [发布前验收](2026-12-15-release-acceptance.md)已核对在线模型，可选引擎另测 |

保留上版缺口。macOS 和 Linux 要补旧客户端公开在线升级与资料保留；真实账号跨设备登录、退出与撤销，电脑操作系统授权与撤销，Windows 自定义长路径仍需专项验收。

## Android 产品定位

建议作为 DSHU 家族的 Android 产品独立开发交互，保留独立版本与发行节奏。终端可在未配置模型、未创建对话、未连接桌面时独立使用。网络功能属于内置 Linux 的环境设置，无需另做面向整机的 VPN 产品。

| 选择 | 适用需求 | 主要成本 |
| --- | --- | --- |
| DSHU 移动客户端 | 对话和已有工作区是入口，终端随主机提供 | 适配桌面会话、权限与版本，持续处理各平台能力差异 |
| DSHU Android 独立应用 | 用户直接使用本地终端、文件与 Linux 环境，按需接入智能体 | 增加 Android 生命周期、安装签名、协议兼容和真机验证 |

建议原型先留在同仓独立工程，单独应用 ID、版本、签名和发行流程。使用 Kotlin 与 Compose 管理导航、文件选择、通知、键盘和 Android 服务。可复用的会话视图先验证嵌入效果。通过窄接口接入 DSHU，记录主机支持的功能，不直接移植 Electron 或假定 Linux arm64 桌面包能作为 APK 运行。

## Linux 专用网络网关

Clash 由 Android 端托管，位于内置 Linux 与 Android 网络之间。Linux 内无需安装或启动 Clash。网关仅处理该 Linux 环境发出的流量。DSHU 原生界面、Android 端发出的模型与更新请求、Android 本机 Shell 和其他应用维持原路由。若模型连接也要保留原路由，发起连接的组件须放在 Linux 环境之外。

```text
内置 Linux 命令、工具及子进程 → Linux 专用出口 → Android 端 Clash → 网络
DSHU Android 自身和手机其他应用 ───────────────────────────────→ 原网络
```

PRoot 与应用共享宿主网络。仅在同一 APK 内把进程分开，系统按应用选择的 VPN 无法区分两者。代理环境变量只能覆盖遵守代理设置的程序，不能据此宣称 Linux 全流量已接管。

| 待验证路线 | 如何限定范围 | 主要限制 |
| --- | --- | --- |
| Android 主应用托管网关，Linux 用独立包和 UID | 系统 VPN 只允许 Linux 运行包进入，排除主应用和其余应用 | 需要安装运行组件，占用当前用户的 VPN 槽位。已有 VPN 时提示冲突，不自动替换 |
| 带独立虚拟网卡的 Linux 运行环境 | 只把虚拟网卡的流量交给 Android 端网关 | 需要额外验证设备支持、包体、耗电和启动成本，普通 PRoot 没有此能力 |

若要求与手机已有 VPN 并行，优先验证第二条路线。若允许占用系统 VPN 槽位，先测第一条。系统授权撤销、网关崩溃和用户主动关闭分别处理。用户要求必须走网关时，失败暂停 Linux 出网，不能影响其他应用。验证正常和异常时的 DNS、IPv4、IPv6、TCP、UDP、无代理配置的程序、网络切换和后台恢复。用自有测试服务分别核对 Linux 与 Android 端的出口。

## 首轮验证

| 方向 | 最小可用行为 | 失败时的范围调整 |
| --- | --- | --- |
| 交互式终端 | 人工终端独立于对话，支持多标签、PTY、终端尺寸同步、中文输入、全屏文本界面、中断和退出。验证权限受限的 Android 本机 Shell、Linux 环境与 SSH 的标识 | 本地 Linux 未通过时，明确显示本机和远程的能力区别。保留已验证的终端，避免用远程结果冒充本地能力 |
| PRoot + Fedora | 用普通非 Root 的 arm64 设备验证最小用户空间。测冷启动、占用、交互负载、工具依赖、4 KB 与 16 KB 页、进程退出及升级保留。与轻量环境做同机对照 | 环境损坏可单独重建，工作区和终端设置单独保存。若无法满足目标 Android 版本的执行限制，首版不承诺本地 Fedora |
| DSHU 接入 | 先连用户指定的现有主机，核对凭据、撤销、断线恢复、文件选取和会话续写。用户主动选择哪些终端输出发给模型 | 本地完整 Host 另验 Node、原生模块、进程回收与耗电。保留独立终端和远程接入 |
| 网络 | 在环境设置中控制 Linux 专用网关，状态和错误明确标注影响范围 | 仅支持部分程序时标明限制，禁止扩大接管范围来弥补 |
| 数据与权限 | 工作区按用户选择授权。关闭对话不终止人工终端或 VPN；用户可单独停止各项。被系统回收后恢复记录并标注进程终止，禁止自动重放命令或付费请求 | 若允许运行不受信任的本地程序，需验证凭据隔离。单 APK 内的普通分进程不能隔离同 UID 的文件访问，必要时让执行环境使用独立 UID |

现有[用户终端](../../packages/api/terminal-controller/README.zh.md)支持进程重连和人机交还，适合作为远程连接的基础。移动端的人工终端默认归用户，智能体使用独立终端。当前会话代理的原文调试选项只适用于原有范围，Android VPN 默认不记录正文，不自动向 AI 分享流量。

## 手机与带键盘的平板

- **手机窄窗**采用单栏。终端与对话切换保留滚动位置和草稿，软键盘上方提供 Esc、Tab、Ctrl、方向键。状态栏持续标明当前执行环境。
- **平板宽窗**可把终端与对话并排，文件列表按需展开。按实际可用宽度和高度切换布局，分屏缩窄时回到单栏。验证 390、600、840、1200 dp 附近的窗口与低高度横屏。
- **键盘和鼠标**单独适配。终端中的 Ctrl+C 中断，Ctrl+Shift+C 复制，Tab 补全。对话区支持独立的发送与换行设置。中文候选词确认不发送消息。接拔键盘、旋转和分屏不重建终端进程。

## 决策前的硬约束

- [Android 应用沙箱](https://source.android.com/docs/security/app-sandbox)按 UID 隔离应用。普通应用内的系统 Shell 继承应用权限，不能视为 ADB Shell 或 Root。[PRoot 的限制](https://github.com/termux/proot-distro/blob/master/README.md)包括额外系统调用开销、内核隔离缺失和完整服务管理受限。
- [Android 10 执行限制](https://developer.android.com/about/versions/10/behavior-changes-10)和[原生库的 16 KB 页兼容](https://developer.android.com/guide/practices/page-sizes)必须在发行目标上验证。GitHub 分发也受操作系统限制。考虑 Google Play 时还要评估[可执行代码分发规则](https://support.google.com/googleplay/android-developer/answer/9888379)。
- [Android VPN](https://developer.android.com/develop/connectivity/vpn)在同一用户或工作资料中只能有一个活动服务。[按应用纳入 VPN](https://developer.android.com/reference/android/net/VpnService.Builder#addAllowedApplication(java.lang.String)) 使用已安装包名，空允许列表会让所有应用进入 VPN。Linux 运行包未安装或验证失败时不得建立该 VPN。若计划上架 Google Play，需核对 [VpnService 适用范围及披露要求](https://support.google.com/googleplay/android-developer/answer/12564964)。VPN 接入、终端执行与模型授权分开确认。
- 布局参考 [Android 窗口尺寸分级](https://developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes)和[外接键盘输入](https://developer.android.com/develop/ui/compose/touch-input/keyboard-input/commands)。现有 [Web 响应式服务](../../packages/client/ui-responsive/README.zh.md)按页面判断移动设备，不能单独表达键盘热插拔和自由缩放窗口。
