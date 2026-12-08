# TODO 历史归档（2026-12-07 之前）

本页冻结保存 `.agents/TODO.md` 在 2026-12-08 重构前的历史内容：日期进度段、首发缺口表与验收记录表。当前状态见[开发清单](../TODO.md)。以下内容按原样保留，不随新版本更新。

## 2026-12-07 下一版进度（已发布）

下一版（修 #40/#42、#39、#37，REA 7.0.0 与随包 Kuna、#29，逆向提示词积极性，headless 导出）的完整勾选台账在[下一版 TODO](requirements/2026-12-07-next-release-todo.md)：八个条目完成 6、进行中 1（发版）、移出 1（Seep 知识层随下一版），本版台账内动作 46 项已完成 30 项。本轮推送 `a50bf38607`（条目 4.4 引擎解析与路径注入）、`700ec03657`（4.5 许可声明与 Kuna 条目）、`69de7d2d85`（条目 6 起步工具集）、`fd65d849e4`（条目 7 无界面导出）；`pnpm run build` 11 道门全绿。

## 2026-11-30 新版本进展

五条计划见[下一版开发计划](requirements/2026-11-30-next-release-plan.md)。**条目 1–4 已完成并验证**：旁问底栏零值读数、破坏性操作条款升级为 `prompt-appends` 附加层、拒答重试双窗口与 `CONTENT_REFUSED` 路径、dsh-purge 升到 v1.7.25。验证链：1,424 项单测通过 → `typecheck` 五门全绿 → `build:artifacts` 九门全绿（373 个客户端产物）。

**条目 5（DSH 内核升到 v0.2.3-alpha.3）未完成**：999 个合并冲突已全部解决，但合并树的构建被构建系统本身挡住——`tsconfig.base.json` 的路径策略把「源码面」与「产物面」混用，导致核心包之间形成包级双向依赖，补齐 project references 会触发 `TS6202` 环形图。需要先定解析策略再重建引用图，属独立改造。合并工作区在 `D:\Coding\dshu-kernel-alpha3-20261130`，不是发布资产。
# 开发项目进度

当前下一正式版以 `v2026.11.24.3` 为功能基线。接手顺序、最终平台验收和可编辑的 Release 说明集中在[下一正式版入口](HANDOFF.md#下一正式版)。

下一版的范围与排期在[下一版开发计划](requirements/2026-11-30-next-release-plan.md)整理：已核对 `2026.11.29.0` 发布基线，登记了从上一轮继承的未交付项与待定决策，范围由用户整理后填入。

[四模式并档记录](requirements/2026-11-27-four-mode-merge.md)登记候选树 `e6b3c3ab66e1`（DSHU `2026.11.27.0`）把破甲核心、REA、拒答重试与网安/逆向预设并回 alpha.2 内核的过程、237 项定向测试与仍缺的 target-protection、代理面板、插件设置页与 PTC Python 运行时。

[暂停提示与额度设置](requirements/2026-11-25-release-handoff.md#从超额暂停的会话打开额度设置)记录缺失入口、修复和真实会话恢复测试。Windows 打包与安装验收的存储处理见 [D 盘开发目录与验收资料](requirements/2026-11-25-release-handoff.md#d-盘开发目录与验收资料)。

[会话费用与额度恢复](requirements/2026-11-25-release-handoff.md#会话费用的实时入账与额度恢复)记录输入预测入账后页脚和明细的自动刷新，以及写作会话在额度重设后实际发送的请求数。Windows x64 安装包已用相同的旧版旁问资料分别复现和复验。

[写作手册、工具与旧资料复验](requirements/2026-11-25-release-handoff.md#写作手册工具与旧资料复验)记录新版写作预设的七份手册、五份参考资料、恢复的工具及两个正式版的资料兼容性。Windows x64 已用最终候选覆盖安装并冷启动，三份写作资料及其勾选和修订状态已核对。

[Windows 余额升级回执](requirements/2026-11-25-release-handoff.md#windows-安装版的余额历史与清理偏好)覆盖旧版 513 条采样、默认保留 30 天、显式关闭清理、双端拖动，以及冷启动后三档侧栏曲线。新版已修正按条数自动清理的最小值提示，检查器和两组安装回执均可交接。

[插件列表与插件管理](requirements/2026-11-25-release-handoff.md#插件列表与插件管理)记录上一正式版、缺少清单的旧候选和修复后 Windows 安装包的对照。已在独立资料中检索全局和写作实例，并验证用户显式停用清单后的冷启动。该节附验收用配置、安装文件摘要与桌面实测回执。

[macOS 更新下载重试](requirements/2026-11-25-release-handoff.md#macos-更新下载重试)已在 Mac Studio 上复现并修复缓存镜像损坏后重复挂载失败的问题。新内核用发布的 SHA-512 决定是否重新下载，正式签名、公证和在线安装仍需用最终 DMG 验收。

[Windows 安装版的跨对话写作记忆](requirements/2026-11-25-release-handoff.md#windows-安装版的跨对话写作记忆)已在锁定源码对应的缺省与写作候选上复验。五个会话覆盖自动提炼、跨对话读取、原记录修订、关闭记忆、冷启动和模式隔离。正式安装包可复用同一组操作与离线检查器。官方 `deepseek-flash` 已在 `3727e1fb` 上两次验证长期设定提炼、修订、停用和工作区隔离。[真实模型写作记忆回执](requirements/2026-11-25-release-handoff.md#真实模型的跨对话写作记忆)

[输入预测与会话费用](requirements/2026-11-25-release-handoff.md#windows-安装版的三个输入框)记录主输入框、旁问与随问的桌面验收、旧旁问冷启动，以及已知费用和无法计价请求的对照。正式四模式安装包须重复这组操作。

[Windows 静置卡死 #26](requirements/2026-11-25-release-handoff.md#issue-26-的-windows-静置卡死)仍列入发行阻断。报告者已关闭 GitHub Issue。[保留旧写作会话的安装包对照](requirements/2026-11-25-release-handoff.md#保留旧写作会话的-windows-安装包对照)记录原版与候选的资料来源、逐进程采样和旁问开关前后的观测。[专项维护者待办](requirements/2026-11-25-release-handoff.md#专项维护者待办)记录四模式、组件和历史会话的交付责任。

[新版发行条件](requirements/2026-11-25-release-handoff.md#正式版接手清单)以 `v2026.11.24.3` 为完整功能基线。[逐项差异表](requirements/2026-11-25-release-handoff.md#从上一版建立逐项差异表)记录旧版与最终包的实际行为、权限和限额；[合并后的关于页](requirements/2026-11-25-release-handoff.md#合并后的关于页)列出正式包需要复核的内容。[候选文档与接口目录](requirements/2026-11-25-release-handoff.md#候选文档与接口目录)列出中英文记忆、余额参考和已复验的源码树。

11 月 24 日的[历史勾选清单](requirements/2026-11-24-next-release-todo.md)以 `v2026.11.23.0` 为当时的基线，保存该轮提交与组件变更记录。

**2026.11.18.11 已保留资料安装并正常启动。** 本版修复更新请求并核验差分索引。当前公开正式版为 [2026.11.24.3](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.11.24.3)。[本地交付与恢复](requirements/2026-11-18.11-delivery.md)

首次正式发布为 Windows x64 完整交付。Linux x64 转入后续版本，历史 Linux 验收产物为 17.8。36 项完成、8 项进行中、4 项列入后续版本。[交付矩阵](requirements/desktop-installer-plan.md#交付矩阵)

`0.2.3-alpha.2` 已核对标签并完成试合并。在 Windows x64 已用目标工具链完成上游冻结锁文件安装、ConPTY 子进程检查和构建，10 项构建检查通过。主线已合入并验证会话日志内核、多级分叉计费和写作资料压缩后撤回。固定标签候选源和还原脚本已收录在唯一的 `main` 分支。写作及额度设置已通过真实浏览器操作，双窗口拦截和冷会话恢复连续三次通过。桌面设置已移除渠道选择，旧偏好使用安装包更新源。候选的写作、额度、预设及旧桌面接口联合回归 18 项通过。正式标签写入的 16 份资料文件已跨版本复验，覆盖工作区索引、两代连续分叉、旧写作会话的记忆提炼费用和记忆资料库。候选缺省、写作已接入跨对话记忆，59 项定向测试、浏览器管理流程、Node 与 Electron 的冷重启验证均通过。候选的余额历史、30 天留存、侧栏范围和左侧导航见[复验说明](requirements/2026-11-25-release-handoff.md#余额与左侧导航的候选验收)。Windows 候选还修复了终端自然退出后转发线程留存的问题，已用 Electron 运行时复验。关于页、桌面菜单与模式设置已接入[同一源码候选](requirements/2026-11-25-release-handoff.md#关于页与模式设置的候选验收)。缺省与写作的 Windows x64 未签名安装器已从两个正式版完成静默升级，并从 2026.11.24.3 保留资料升级，四模式及其他平台的发行验收仍待完成。[内核升级计划](requirements/2026-11-24-dsh-kernel-upgrade.md)

源码已合入 DSH `0.2.2-rc.5`，接入自动搜索路由、保护配置与网关凭据同源约束。此前通过 Windows 打包预检及四条搜索和抓取完整回放。本机仍为 rc.4，暂缓 rc.5 升级与实装。[内核记录](requirements/2026-11-18-dsh-rc4.md#上游-rc5-对照2026-11-19)

桌面读取旧 profile 时，随应用提供的 DSH 包优先于资料目录中的同名副本。已覆盖 ESM、CommonJS 及第三方插件解析。Windows x64 保留旧 profile 及其 37 个控制器文件。macOS arm64 已分别从两份正式 DMG 覆盖测试应用，随包 Host 保留工作区与旧会话，冷重开后可读取，空资料对照成功。Mac Studio 的登录桌面已逐条打开两份旧资料中的会话，最终签名包仍须复验。[复验命令与判据](requirements/2026-11-25-release-handoff.md#旧资料与问题-20) · [用户报告](https://github.com/Water-Run/deepseek-harness-uncensored/issues/20)

[Issue #22 的只读识别](requirements/2026-11-25-release-handoff.md#issue-22-的首轮文件头识别)已接入主线，模型在用户未提及 REA 时可以从原消息识别 ELF、PE 和单架构 Mach-O 文件头。

[#25 会话恢复](requirements/2026-11-25-release-handoff.md#issue-25-的工具声明与会话恢复)列为下一版优先项。主线关闭 REA 后会停止声明及调用已选外部工具。缺省与写作 Windows 候选 `ccf4f669…` 已从两个正式版升级，安装后通过三种普通投影和具名拒绝恢复。[安装器摘要与回执](requirements/2026-11-25-release-handoff.md#具名工具拒绝修复的-windows-实装验收)。还已核对官方 API 响应、账号路由的回环 HTTP 请求及两个正式版写出的 v4 会话。主线和内核候选已验证[连续具名拒绝、保留无关声明与原会话的恢复提示](requirements/2026-11-25-release-handoff.md#点名拒绝后的恢复与缓存排查)。新版候选在 Fedora 45 通过 Headless 与 SDK 的两条动态工具回放。旧主线的标准环境回放、桌面账号真实登录和单会话单工具停用仍待验收。[#23 缓存报告](https://github.com/Water-Run/deepseek-harness-uncensored/issues/23)未核定第三方服务的实际命中率。

下一版源码已完成关于页与设置调整、跨对话记忆总开关和余额历史范围选择。Windows x64 上已验收桌面与窄屏布局、余额双端拖动和开关持久化。新版内核已纳入代码预览及最小模式回放修正，`c048b2e78877` 在 Debian 实机通过 19 项 Web 回放。[默认值升级说明](../docs/upgrade-guide/v0.2.2-rc.5/memory-and-balance-defaults/guide.zh.md) · [Web 回放复验](requirements/2026-11-25-release-handoff.md#debian-的新版-web-回放)

## Windows 首发缺口

旧会话升级已补测输入建议。两个正式版分别调用原版输入建议写入器生成压缩 v4 会话，候选 `6283464b` 续写后冷重开，两组各 30 个原文件的 SHA-256 均一致。缺省与写作的 Windows 安装器 `ad437c3b…` 也已从两个正式版实装升级，用安装后的应用续写旧会话并在同版重装后重新读取。[漏检原因、安装器摘要与复验步骤](requirements/2026-11-25-release-handoff.md#含输入建议的旧会话)

Windows x64 已从 `c048b2e78877` 重建未签名 EXE。两个正式版到新包的覆盖升级、同版重装、两种格式旧会话续写与重开，以及具名拒绝恢复均通过。342 个运行时 npm 依赖版本的发布时间和完整性已核对。[重建与实装回执](requirements/2026-11-25-release-handoff.md#回放修正后的-windows-x64-重建)

Linux 候选已接入 x64（deb、rpm、tar.gz）与 arm64（deb、tar.gz）的原生打包。Debian 13 已从 `c048b2e78877` 重建 x64 三种未签名包。DEB 与 RPM 均从两个正式版覆盖升级，普通用户启动及旧会话续写、同版重装后重开全部通过。Debian 实机的独立 X11 会话已通过 GTK 目录选择门户测试。DGX Spark 同树通过 ARM64 打包及两个正式版的 DEB 覆盖升级与重装，Mac Studio 同树通过 DMG 与会话复验。Linux x64 的两种包和 Mac DMG 都已在登录图形桌面复验。Linux ARM64 的候选已在 Ubuntu 虚拟机登录桌面打开工作区。物理控制台及最终四模式包仍待验。[桌面实测](requirements/2026-11-25-release-handoff.md#已登录桌面的实机验收) · [Linux x64 回执](requirements/2026-11-25-release-handoff.md#回放修正后的-linux-x64-重建) · [原生 ARM64 回执](requirements/2026-11-25-release-handoff.md#原生-arm64-候选)

当前交付为[Windows x64 首发打包交接](requirements/windows-x64-first-release.md)。应交付功能须在同一候选逐项验证，缺项或待验均使首发保持待交付。

| 缺口 | 当前状态 |
| --- | --- |
| 完整候选与实装 | 缺省与写作候选已实装，通过保留资料升级、缺失主程序的同版修复及保留资料卸载重装，详见[安装器验收](requirements/2026-11-25-release-handoff.md#windows-安装器与版本身份)。以完整四模式候选实装核对 DSHU 身份、四模式启动、冷会话分叉、保留数据升级、官方版并存、同版修复及启动恢复。新修复已有源码、浏览器或隔离载荷验证。 |
| 正式更新链路 | [#24 首发升级](requirements/2026-11-25-release-handoff.md#issue-24-的首发版静默升级)已用两个正式包复现，阻断版本是 `2026.11.24.3`。新版未签名包已从两个旧版完成静默覆盖升级，降级和无效登记均返回 2。最终包须从两个起点复验签名安装与资料保留。采用五附件规则的新版客户端须另验实际在线更新。[记录](requirements/2026-11-16-release-check.md) |
| 发行文件与许可证 | 核对候选安装器、源码提交、SHA-256、回退包与发行说明。Windows 实装清单有 6 项依赖材料待核查，35 份补充声明已按实装输入复算。上传和公开发布由用户手动执行。 |
| 实机回归 | 新候选的真实登录态、系统重启与原生桌面验证仍待完成。按候选改动做定向回归。 |

进阶的真实目标保护、网安独立代理和审计联动仍在下方清单，默认关闭的配置和已有实测证据分别记录。

| 验收记录 | 范围 |
| --- | --- |
| [当前交付](requirements/2026-11-18.11-delivery.md) | 更新渠道、重定向、差分索引、本地下载与实装回退入口。 |
| [会话分叉](requirements/2026-11-06-stability.md#冷会话分叉2026-11-19) | 自动打开与模式继承已纳入 18.11。源码修复冷会话的中断切点及消息分叉抢回选择的问题，浏览器五场景通过，待新包实装。 |
| [文件预览](requirements/2026-11-18.4-delivery.md) | 18.4 的文件通知合并与实装记录。 |
| [保护监听](requirements/2026-11-18.3-delivery.md) | 18.3 候选包保护下的原生文件监听及规则撤销。 |
| [Web 基线](requirements/2026-11-16-regression-followup.md) | `668ec5146d` 的 1,087 项通过、32 项条件跳过；后续使用定向回归和实际产物检查。 |
| [SSH 与数据库关联](requirements/2026-11-17.6-delivery.md) | 资源 UUID、协议 4、PostgreSQL/MySQL 中央关联及未知路径拒绝已交付。 |
| [实际数据库](requirements/2026-11-17-native-database-engines.md) | Linux 17.6 的 PostgreSQL/MySQL 共 14 场景通过，保留数据回读、存储重开及正常退出证据。 |
| [更新交接与安装回退](requirements/2026-11-06-stability.md#windows-更新交接与目录回退2026-11-18) | 更新交接、目录回退和启动配置恢复已验收。主程序缺失时的同版修复通过隔离静默测试，待入包。 |

状态以实际执行与验收记录为准。原始编号见[完整需求清单](requirements/development-checklist.md)。
