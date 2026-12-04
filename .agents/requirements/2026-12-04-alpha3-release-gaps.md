# DSHU 2026.11.30.0 产品取舍与发布缺口

核对日期为 2026-12-04。本文比较上一正式版 `v2026.11.29.0`、DSH 官方 `dsh-v0.2.3-alpha.3`、DSHU 的产品要求，以及提交 `ba6530bb95` 产出的 Windows x64 候选。**内核已经合入，Windows 安装包已通过安装验收，候选的模式名单仍与 DSHU 的产品定义不一致。** 安装包对应的提交固定，后续文档提交不会改变这份二进制。[上版发行资产](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.11.29.0) · [上游发行说明](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.3-alpha.3)

## 四种模式究竟指什么

已只读核对原始 11.30 Windows 安装器。其六项注册中，缺省、网安、逆向、写作对新会话可见，PTC 与极简隐藏。当前 alpha.3 候选的四项注册中只有缺省、写作可见。[原包哈希、定制与删减清单、验收规则](2026-12-04-windows-product-baseline.md)

DSHU 用用户要做的事划分主模式。产品要求固定为 **缺省 → 网安 → 逆向 → 写作**。新主会话从缺省开始，首条消息前可选择模式，已有会话保留原来的模式和历史。PTC 是工具调用方式，极简是精简配置，Creator 面向插件创作。三者均不占产品主模式名额。已发布版本还保留旧会话名称和可选扩展入口。[产品清单 00.01、00.02、04.04、05.01](development-checklist.md) · [模式选择与旧会话记录](2026-11-15-mode-flow.md)

| 核对对象 | 实际结果 | 发布判断 |
| --- | --- | --- |
| 用户定义的模式 | 缺省、网安、逆向、写作，固定顺序 | 不新增第五个 Creator；旧 PTC、极简会话的可读性仍需保留。 |
| 候选包内的 Host 预设 | `standard`、`writing`、`ptc`、`minimal`。打包清单和实际 Host 烟测均为这四个 | 只有缺省和写作与产品名单重合。上次“4 个预设就绪”证明的是这份运行时名单，不能据此验收 DSHU 四模式。[发行清单](../../packages/bundle/web-app/package.json) |
| 新会话选择器 | Host 的 `remoteExportList()` 先剔除 `hidden: true` 的注册，再向客户端返回名单。开发工具开关无法把已被 Host 剔除的项带回。原包允许的四项与当前缺省、写作两项已通过声明核对 | 验收以默认组合的新会话名单为准，另验历史显示和已有用户偏好。[注册表](../../packages/preset/agent-preset-registry/src/index.ts) · [选择器](../../packages/client/ui-agent-preset/src/client/AgentPresetSeat.tsx) |
| 文档与旧资料 | 首页仍介绍 DSHU 四模式。候选升级指南和使用手册已区分产品要求、实际可选的两个模式及隐藏兼容项，并纠正此前“更改默认预设”的表述 | 已有会话保留 ID。能否继续、资料能否读取须分别验证。[首页](../../README.md) · [候选升级指南](../../docs/upgrade-guide/v0.2.3-alpha.3/shipped-presets/guide.zh.md) |

本候选将面向真实目标的自动化进攻、自动规避拒答、专用原生逆向执行排除在发行组合之外。这是交付范围记录。上版产品明确包含网安和逆向两个模式。当前没有用户主动取消两者的决定，已有资料、目标保护和审计也应单独核对。

## 哪些差异是有意的

| 产品选择 | 跟进 DSH 时应保留的行为 |
| --- | --- |
| DSHU 是可与官方版共存的独立桌面工作台 | 使用自己的品牌、日历版本、程序标识、CLI 和用户目录；关于页分别说明 DSHU 版本、内核来源和实际随包组件。安装与更新要保护两个产品各自的资料。[原始需求 O01–O04](original-dsh-requests.md) · [产品清单第 02、15 组](development-checklist.md) |
| 主模式收敛、历史兼容 | 不恢复新会话主菜单中的上游全套预设、旧三模式方案、“设为默认”按钮或旧的组件选择下拉。用户配置、已有会话及其名称要区分保留。运行时支持与首页显示可有不同范围。[产品清单第 00、04、05 组](development-checklist.md) |
| 默认值按 DSHU 的工作方式选择 | 默认采用 Flash、Max 推理，默认权限按 DSHU 设定；保留已有会话的模型选择。运行中普通 Enter 直接插话，排队另有操作。不要把上游不同的默认值当成待恢复功能。[产品清单 03.02、04.10](development-checklist.md) · [插话与排队验收](2026-11-15-core-flow.md) |
| 把设置集中到用户找得到的地方 | 通用、模型、额度、模式、插件各有归属，账号与账单进入对应页面。插件管理集中在设置，曾移除左栏独立入口；本轮用户明确选择按 alpha.3 隐藏持久终端插件卡片。只隐藏这张卡不等于撤销终端能力。[产品清单第 04 组](development-checklist.md) · [终端入口决定](2026-12-01-release-dashboard.md) |
| 保留 DSHU 自己的会话和费用体验 | 旁问、随问、输入预测、余额曲线、额度暂停与恢复、跨会话记忆和写作资料均有独立产品价值。额度限制、自动恢复和自动提炼等有明确的默认关闭策略，需保留用户选择。历史语言策略默认中、英，其他语言可由扩展注册，翻译资源数量不等于默认语言数量。[使用手册](../../docs/user/guide/dshu.md) · [设置与语言记录](2026-11-15-settings-regression.md) |
| SDK 与桌面允许有按用途划分的差别 | SDK 保留完整工具结果，由调用者提供跨会话上下文；桌面标准预设提供持久记忆、中断委派任务的入口，并可在压缩时裁剪过长的工具结果。这些已登记的差别不按“两个端都必须暴露同一个控件”验收。[SDK 与桌面对照表](../../apps/cli/tests/profiles/sdk/parity-exceptions.ts) |
| 发行与维护沿用 fork 的渠道 | 正式更新走自己的 GitHub Release，反馈指向本仓 Issues；公开说明集中在 README 与随包文档，不单独交付上游官网。旧需求要求简化维护流程，保留本地检查与单一 `main`；上游流程数量并非功能验收指标。[原始需求 O03、O04、O14](original-dsh-requests.md) · [产品清单第 15、16 组](development-checklist.md) |
| 保留 fork 的渠道与视觉细节 | 实际桌面渠道枚举保留 `latest` 和 `nightly`。合并记录明确保留了 fork 的插件页嵌入样式、文本预览和权限面板样式。版本行与渠道行是否应合并则缺少同等明确的决定，应按可见行为复核。[桌面渠道定义](../../apps/desktop/src/settings-file.ts) · [合并取舍记录](2026-11-30-next-release-plan.md) |
| 控制升级与平台范围 | 此次基线固定为 alpha.3，后续常规跟进 RC、正式版。既定发行矩阵和上一正式版均不含 macOS Intel；此次没有新增该目标。上一正式版已用未签名资产发布，生产签名、公证只有在改变发行策略时才是前置工作。[内核跟进策略](2026-12-01-kernel-tracking-policy.md) · [目标矩阵](2026-11-24-platform-targets.md) |

## 当前缺口与完成标准

以下按问题归属交接。开放工单表示仍需处置；历史测试失败、缺一份回执和用户可以复现的故障分别记录。

| 项目 | 候选上的事实 | 完成标准 |
| --- | --- | --- |
| 产品模式与迁移 | 四个产品模式已在 `2026.12.04.0` 回到发行组合，验收清单见[Windows 验收](2026-12-04-windows-acceptance.md)；选模锁定、历史名称与资料可读性仍按该清单逐项验收 | 对外明确本版能提供的范围。核对新会话的默认项、顺序、首条发送后的锁定、历史名称、已有会话和资料可读性；把结果与产品四项逐个对应。 |
| 自有功能合验 | 安装开窗与四个 Host 预设加载都有回执；它们没有覆盖从上一正式版使用全部日常功能 | 用上一版资料副本验收旁问/随问及清空和恢复、主线与旁问底栏、预测接受/取消、余额与额度跨窗口恢复、记忆范围/删除、写作资料选择、插件设置、语音输入及保护状态/审计显示；记录哪些已有分项证据，哪些本包亲验。 |
| 聊天与额度的现测失败 | 根因是合并 alpha.3 时测试运行时保留了 DSHU 旧版，丢了上游为 `ui-conversation` 新增依赖 `uiSession.sessionStatus` 准备的装配；生产 Web bundle 的插件顺序正常。提交 `22b3eeca3b` 按上游恢复后，聊天注入 17 项与额度通知 7 项全部通过，同因无法挂载的另外 5 个用例文件恢复执行 | 用实际 UI 验证通知、关闭与重试；通知行为目前只有组件测试证据。[聊天注入测试](../../packages/client/ui-chat/tests/apply-inject.client.spec.tsx) · [额度通知测试](../../packages/client/ui-chat/tests/quota-notice.client.spec.tsx) · [运行时](../../packages/test-support/client-runtime/src/index.ts) |
| Office 工具行 | `tool-document` 发出的工具名是 `document_render`、`document_convert`、`document_recalculate`，而工具行只为旧名 `office_*` 注册，现行 Office 调用在候选里退化为通用工具卡片。提交 `69fb354b07` 按上游同时注册两套名字；已验收的 Windows 候选 `ba6530bb95` 不含该修复。随包 Office 技能文档引用的工具名是否与实际注册一致尚未核对：桌面烟测断言技能内容含 `office_render`，上游同一断言为 `document_render` | 重新打包后在真实会话里确认三种 Office 调用显示标题、文件入口和可展开结果；核对技能文档与实际工具名一致。[工具行注册](../../packages/client/ui-tool/src/client/tool/toolviews/office-row.tsx) · [桌面烟测](../../apps/desktop/tests/office-resources.e2e.ts) |
| 合并时保留旧版的文件 | 已按三方 Git 对象筛出本次内核更新也改过的 52 个同路径源码文件。隔离插件异步菜单已有失败与修复证据。其余文件的内容差异仍需按实际行为判断 | 逐项记录历史取舍、对应测试或待复验场景。[逐路径索引](2026-12-04-alpha3-retained-source.tsv) |
| 定向运行中的既有失败 | 已复现原先的 5 文件 31 项失败，并修正程序调用行和过期测试装配。同一组 5 个文件现在 61 项全部通过，含恢复的 alpha.3 程序调用场景 | 这一批可以结案。旧会话源码行另有 Chromium 只读回放，详见下方接续记录。 |
| 设置与界面差异 | 上游新加的通用设置分组组件及其测试在候选中没有同名路径；DSHU 自己的通用设置页仍在。历史记录还留有重试行视觉、部分语言术语核对 | 按 DSHU 的设置布局检查同一操作能否找到，核对重试状态、窄屏和选定语言。仅凭上游组件名缺失不认定功能丢失。[通用设置页](../../packages/client/ui-settings-general/src/client/GeneralSection.tsx) |
| 安装升级及官方版并存 | Windows Sandbox 已验收全新安装和可用窗口。本轮尚无同一候选从 `v2026.11.29.0` 原位升级、已有数据保留、与官方 DSH 并存及升级失败恢复的整套记录 | 在独立资料副本上核对版本、工作区、会话及附件、账号/余额、写作资料；验证升级或修复后的重新启动及官方版资料隔离。保留可恢复备份。[历史安装要求](development-checklist.md) |
| 存储与 Windows 防误删 | 默认 JSONL 支持永久删除；可选 SQLite 沿用不支持删除的提供方行为，Host 返回 `session/delete-unsupported`。PowerShell 遇错停止与部分路径保护已实现，历史交接尚列有动态路径、链接变化及其他删除入口的核验余项 | 在平台说明中写清后端差异，验证切换、迁移、分叉与删除反馈。Windows 防护仅用隔离临时夹具核验。事故原会话不可重建的部分保留为未知。[删除控制器](../../packages/api/session-controller/src/deletion.ts) · [历史事故修复与限制](2026-12-01-release-dashboard.md) |
| 更新限流 #35 | 已有公开发行源的更新处理代码，本地 `latest.yml` 与 blockmap 已生成并校验。工单仍开放 | 在受控发行源复验 API 返回 403 时的清单回退、下载、哈希不符时拒绝、重启后的版本。真实渠道发布后再核实线上结果。[#35](https://github.com/Water-Run/deepseek-harness-uncensored/issues/35) |
| 时间线 #36 | 已读取 Windows 打包输出的实际 `app.asar`，其中存在 timeline 的 `lib/index.js`（143,433 字节）。原报告来自 Linux；文件存在只解决了其中一个判断 | 在对应 Linux 成品上验证包入口、加载日志和时间线操作，再决定是否关闭工单。[#36](https://github.com/Water-Run/deepseek-harness-uncensored/issues/36) |
| 非 Electron 安装 #37 | Windows ASAR 中可读到记忆与手册包的入口；对公共 npm 查询这两个包的 `0.2.3-alpha.3` 版本都返回 E404。桌面随包可用不能证明独立部署可安装 | 对支持的非 Electron 部署明确交付介质和功能范围，在全新环境核验普通记忆与写作能力。工单涉及的专用执行部分仍按本候选交付边界记录。[#37](https://github.com/Water-Run/deepseek-harness-uncensored/issues/37) |
| 第三方建议 #29 | 开放的第三方集成建议；未找到本版产品采纳决定 | 记录维护者对建议的处置。它本身不构成内核发布阻断。[#29](https://github.com/Water-Run/deepseek-harness-uncensored/issues/29) |
| 全仓质量证据 | 在 `69fb354b07` 上：`pnpm run build` 11 项通过，`pnpm run typecheck` 5 项通过，`doc-sync` 通过。上一轮 hygiene 的三个检查返回非零：`verify-package-dependencies` 报 6 项违规（`core/session`、`experimental/liveshare`、`experimental/timeline`），`verify-package-meta` 报 `uncensored-armor` 未暴露 locale 资源，`verify-client-packages` 报 `ui-settings-account` 的 `inject` 重复。接续修正了响应式服务的重复声明，`verify-client-packages` 已通过。另外两个检查沿用上次未通过状态。全仓 lint 此前返回非零，包含生成声明的格式诊断；导出 JSDoc 检查此前报告 4 项，这两项本轮未重跑。GitHub 对候选 SHA 的 Actions 查询返回空列表 | 分清源码、生成文件与测试装配诊断，取得相应复验结果；给受支持组合的覆盖率、会话快照、GUI/expected、hygiene、duplication 和平台矩阵留下结果或逐项说明。旧表中的 1,247、262、132 等失败数不能移作当前计数。 |

### 上游功能有源码、还缺哪些用户侧证据

上游 alpha.3 的 419 个包清单在候选中均存在，历史表列的 38 个新增包目录也已全部找到。就 alpha.2 到 alpha.3 **新增**的路径核对，仍缺 5 个同名路径：通用设置分组组件及其测试，以及旁问来源持久化记录的文档三件套；DSHU 自有通用设置页与旁问持久化登记都存在。对原开发分支 6,856 个变更路径复核，6,348 项与原分支末端相同，179 项与原产品基线相同，329 项采用其他内容。路径统计包括删除，不能换算为缺失功能数。[历史核对方法](2026-12-02-alpha3-source-inventory.md) · [旁问持久化登记](../persistence/changes/2026-11-20-side-session-origin.zh.md)

| 验收场景 | 当前分项证据与待补范围 |
| --- | --- |
| 语音、Office、IM、连接器 | Windows 包已实测 Office 技能、渲染、转换和表格重算；原生交互预览、缩放/选区/放映应另验。云端语音输入/朗读、群聊与私聊、连接器真实账号授权和失效恢复需要单独回执。历史连接器页面与 Host 测试使用了测试账号。实验插件按选装范围验收。 |
| 聊天、子会话与工作区 | 已有面板宽窄布局、附件草稿、跨会话传递、工作目录和推荐卡片等分项证据。仍需核对轨迹/指令来源、工具与重试展示、子会话选模/图片/停止、复制会话 ID、外部目录链接和工作树、PR/MR 变更审阅、统计滚动与布局、待办提醒。旧摘要缺少正文和序号、刷新页面后需重添待发附件等限制需体现在使用说明。 |
| 设置、插件与外部会话 | 核对模型排序及账号重登后偏好、插件引用与更新进度、构建脚本批准、MCP 服务独立启停和流会话恢复、Web 扫码登录、LiveShare 重连、实验性侧栏对话。DSHU 自己的旁问已有入口，不能仅凭上游有同名命令认定必须替换。 |
| 开发接口及平台行为 | 已有 React 19 构建、SDK/桌面 15 项对照、定时任务 830 项及 SQLite 实际配置证据。仍需按使用范围覆盖插件样式隔离及加载、Native/PTC 注册表和外部插件兼容、Python PTC 选装、文件字节写入、模型适配器元数据和错误、Linux SDK 启停、macOS 全屏及原生交互权限。默认关闭、选装、尚无实测三种状态分别写清。 |

## 按既定发行矩阵还差什么

| 目标 | 候选实物及余项 |
| --- | --- |
| Windows x64 | 已有未签名 EXE、blockmap、`latest.yml`。EXE 为 375,699,320 字节，SHA-256 为 `ebbbc450f98b38da985210aa8bf8f4ee17f9e26887b8c8b6d6e8aa111223f4e7`。Sandbox 实装、启动、窗口可见/响应、文本与无启动错误页等 8 项通过。剩余工作是旧版升级、更新链路及最终公开资产核对。 |
| macOS arm64 | 缺本提交的 DMG、更新 ZIP、ZIP blockmap、`latest-mac.yml` 及原生安装/启动/更新回执。历史平台记录特别标出未签名应用内更新需实测。 |
| Linux x64 DEB | 缺本提交的 amd64 DEB 与 Debian 安装、保留资料升级和图形界面启动回执。 |
| Linux x64 RPM | 缺本提交的 x86_64 RPM 与 RPM 系发行版独立安装/升级回执。x64 两种格式共用的 `latest-linux.yml` 要与实际交付文件对应。 |
| Linux arm64 DEB | 缺本提交的 arm64 DEB、`latest-linux-arm64.yml` 和原生 ARM64 安装、启动、更新回执。 |
| 第三方声明 | Windows 运行时清单共 778 条，9 条标为需复核。无已收录声明文件的 5 项为 `@deepseek-ai/libreoffice-kit-win32-x64@0.2.4`、`@koromix/koffi-win32-x64@3.3.8`、`@xterm/addon-serialize@0.14.0`、`@xterm/headless@6.0.0`、`saxes@6.0.0`。已收录部分文件仍被标记的 4 项为 `brotli@1.3.3`、`dfa@1.2.0`、`fontkit@2.0.4`、`proxy-agent-negotiate@1.1.0`。对每项记录复核结论，其他平台从各自实物盘点。[清单生成规则](../../apps/desktop/scripts/runtime-notices.ts) |
| 正式发布 | 核对时最新公开 Release 仍是 `v2026.11.29.0`，远端无 `v2026.11.30.0` 标签。待定稿发行说明、按平台核对文件名与哈希、上传经授权的正式资产、验证公开更新源能从上版发现并取得目标版本。是否改变签名策略另行决定。[上一版的资产清单](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.11.29.0) |

**可以结案的旧阻断**：官方 alpha.3 已作为真实父提交并入主线，两个 SDK 标题场景已只读回放；定时任务外部投递可用，SQLite 已进入候选运行时，持久化登记核对了 72 个根类型与 26 条记录。Windows 工具链、打包资源、可选对等依赖和安装开窗也已有对应实物证据。后续核验应绑定该平台安装包的哈希与实际使用场景。

## 12 月 4 日上午的推进

本轮从“聊天与额度的现测失败”入手，修复后暴露出 Office 工具行的缺陷并一并修复。两个提交都在 `main`，基线为 `41ebb4b7bc`。

| 提交 | 内容 | 证据 |
| --- | --- | --- |
| `22b3eeca3b` | 恢复 `SlotTestRuntime` 的会话状态表：`TestRemote.$stream`、空的阅读记录基线流、`ui-session-status` 客户端插件的挂载，以及该包对 `dsh-client-ui-session-status` 的依赖声明。面板钩子用例改为在同一步释放并替换根数据源 | 聊天注入 17 项、额度通知 7 项通过；同因无法挂载的 `chat-apply`、`fence-slot`、`quota-notice-hold`、`assembly-surfaces`、`toolview-slot` 恢复执行 |
| `69fb354b07` | Office 行同时注册 `document_*` 与旧名 `office_*`；文件路径点击用例的期望改为会话工作目录下的地址；README 双语同步 | `toolview-slot` 全部通过；双语配对检查通过 |

本轮运行的检查：定向 Vitest 39 个文件 686 项通过、31 项失败，失败项见“定向运行中的既有失败”；`pnpm run typecheck` 5 项通过；`pnpm run build` 11 项通过；`doc-sync` 通过；三个 hygiene 检查返回非零，报错位置均不在本轮两个包内。未运行全量单测、覆盖率、会话快照、duplication 和真实界面走查，Office 行的界面效果只有组件测试证据。

本地环境备注：工作树有 92 个未跟踪的生成残留，其中 `.d.ts` 34 个、`.d.ts.map` 12 个、`.js` 23 个、`.js.map` 23 个，分布在 23 个包的 `src/` 目录下，生成时间为 12 月 3 日，不属于任何提交。全仓 lint 的“生成声明格式诊断”可能来自这些文件，尚未验证，清理前需确认来源。`.tmp/`、`2026-12-03-dshu-handoff.md`、`packages/guard/refusal-retry/README.i18n.yaml` 三个未跟踪路径，以及暂存区里 `packages/mcp/rea/README.i18n.yaml` 的改动，本轮均未触碰。

接续时先做“合并时保留旧版的文件”的专项核对，再按缺口表逐项推进。本轮运行日志在 `.artifacts/handoff-1204/`。

## 12 月 4 日接续核验

源码起点为 `c9849ba563`。本轮修改位于主线源码。Windows Sandbox 的安装验收仍对应 `ba6530bb95` 的未签名 EXE。

| 范围 | 修正与复验 |
| --- | --- |
| 程序调用行 | 展开程序标题后可查看源码与嵌套工具行。旧的 Computer Use 调用也显示为源码行，图片结果显示名称或附件 ID、尺寸和字节数，保留相邻的文本输出。恢复的组件用例覆盖运行中、失败、中断与折叠状态，以及按会话工作目录打开文件。真实 Chromium 直接打开已有 SDK 会话记录，未执行记录中的程序，核验源码和图片标签并只读比对无障碍快照。[浏览器回归](../../apps/web/tests/program-history.e2e.ts) |
| 终端输出与客户端装配 | 20 项终端失败原先发生在工具注册之前。测试现挂载真实投影注册表，并采用当前 PTC 工具结果协议。Web 名单测试按源码声明的浏览器平台模块核对依赖，不再读取仅存在于构建产物里的清单。HMR 测试核对实际必需的配置与 Remote 服务。上述修复不涉及更改产品权限或模式组合。 |
| 包清单 | 移除账号设置包对响应式服务的重复声明。85 个客户端包的 `verify-client-packages` 检查通过。 |
| 隔离插件菜单 | 菜单现在能等待其他窗口创建的 Promise。文件、文件夹和链接的复制操作使用已有的剪贴板控件；浏览器拒绝写入时显示失败提示。Chromium 分别在普通配置和实际启用脚本隔离的配置中选择“复制文件夹路径”，从系统剪贴板读回了所选目录。拒绝写入另有组件测试。[浏览器回归](../../apps/web/tests/context-menus.e2e.ts) |
| 定向结果 | 工具行、装配、菜单与聊天/额度 40 个文件共 702 项通过，另 1 项为测试显式声明的预期失败。五个原失败文件单独复跑 61/61；复制动作的两份测试共 18/18。完整构建 11 项通过，浏览器测试最终调整后的 Host、Client 两项聚合类型检查均通过。以前记录的全仓 lint、覆盖率和其他平台结果仍需各自的证据。 |

### 保留旧版源码的核对方法

对合并提交 `b745294beb` 的树和两个父提交逐文件比较。范围为 `apps/`、`packages/`、`scripts/` 下的 `.ts`、`.tsx`、`.mjs`、`.css`，排除 `tests/`、`.spec.ts(x)` 和 `.d.ts`。在保留第一父提交内容并与上游不同的路径中，412 个路径只在 fork 出现，406 个在两边均存在。后者中 354 个在上游从 alpha.2 到 alpha.3 期间没有变动，另外 52 个进入专项索引。历史欠账也可能位于前 354 个文件中，此划分仅用于排查本次升级的新增差异。

[52 个源码路径及核对结果](2026-12-04-alpha3-retained-source.tsv) 记录上游 alpha.2 到 alpha.3 的单文件补丁在交接点 `c9849ba563` 索引上的正向和反向只读检查。1 份可以整份反向应用，2 份可以整份正向应用，另 49 份需要逐段核对。补丁能应用不等于产品应该接受；两向均不能应用也不等于功能缺失。本轮已在 `ui-context-menu` 的菜单注册表内验证一个遗漏：隔离窗口的 Promise 无法通过原窗口的 `instanceof` 判断，导致异步菜单项无法出现。修复保留了 DSHU 的等待时限和菜单关闭时的取消行为。
## 12 月 4 日下午的推进

本轮把四个产品模式接回发行组合，恢复逆向模式使用的内置引擎，并把上一轮登记的失败项全部归因。产品版本提到 `2026.12.04.0`，内核仍为 `0.2.3-alpha.3`。

| 范围 | 改动 | 证据 |
| --- | --- | --- |
| 发行预设 | `web-app` 的 `files` 与 `dsh.bundle.patch` 重新列出 `security`、`reverse`；`cordis.patch.yml` 重新挂载 `rea` 服务行 | `pnpm run verify:dshu-primary-modes` → `matches: true` |
| 破甲与拒答重试 | base 组合恢复 `uncensored-armor`、`refusal-retry` 两行与 `tool-fs` 的 `applyPatch: false`；两个包恢复运行时出口并可发布 | 新增门禁 `verify:dshu-product-rows` 通过 |
| 引擎出口 | `packages/mcp/rea` 恢复 `main`、`./agent` 出口与运行时 `files`；`python/sdk-runtime` 补 `@deepseek-ai/dsh-rea` | `verify-runtime-closure` 6 预设 / 206 包闭合 |
| 手册资产 | `skill-playbooks` 的 `files` 补 `assets/security`、`assets/reverse`、`assets/shared` | 归档内含四套手册 |
| 桌面打包 | `rea-agents` 由 `workspace-only` 改回 `shared` 并恢复 ASAR 解包；烟测改判 `nativeAnalysis` 为真 | 桌面打包 26 阶段全成功，Sandbox 验收 pass |
| 产品缺口 | 目标保护 attest 通路、插件引用接入、`approvedBuilds`、`platforms`、`listing()` 裁剪、`workspaceDescent`、SSH 字节写、LiveShare poll、记忆工具撤回、沙箱字节写围栏 | 各包定向回归全绿 |
| 模型可见文本 | Office 技能的 `office_*` 统一改为实际的 `document_*`，97 份 expected 快照同步 | `skill-office` 26/27（余 1 项改动前同样失败） |

保留旧版源码的逐路径核对已完成，结论见[逐路径核对](2026-12-04-retained-source-audit.md)，逐项功能检查见[功能检查](2026-12-04-release-feature-check.md)。