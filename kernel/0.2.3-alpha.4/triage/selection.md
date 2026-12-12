# alpha.4 功能选单

DSHU `2026.12.12.0` 候选 · 2026 年 12 月 12 日核对 · 原始分诊记录

分诊前已引入 33 个上游提交。下表保留选择时的依据。**01–32 选功能，K1–K5 选内核迁移。** 最终范围以[内核核查](../integration.md)为准。随包提供、默认启用、对外联网和自动发起模型请求分别决定。

- **优先建议**　03–09、19–20、22–23、26。保留 DSHU 的四模式、旁问与随问、写作资料、额度和现有安装包渠道。
- **建议单独决定**　01 可选“询问后续跑”或“自动续跑”。11 和 12 共用 10，可只要一个平台。14 需要 K2。18 可能影响已有模型配置。
- **默认不增加联网**　28–30 涉及远程配置、额外数据或更新渠道。未选择时沿用 DSHU 现有设置。
- 可按编号回复，例如“优先建议全选，另加 01 先问、02、11、14，内核 K1–K5，其他暂缓”。

## 会话与日常操作

| 编号 | 功能 | 用户能看到的变化或迁移内容 | 影响与依赖 | 建议 |
| --- | --- | --- | --- | --- |
| 01 | [中断会话续跑](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/experimental/session-auto-resume/README.zh.md) | 重启后列出被中断的普通会话，可点选继续或放弃，也可自动继续。 | 上游随包默认关闭，启用后自动继续可能扣费。建议恢复前询问。 | 可选 |
| 02 | [侧会话 /side 增强](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/experimental/client-ui-sidechat/README.zh.md) | 从当前进度分出独立对话，右侧标签可继续聊。主会话面板列出分支，重连后恢复分组。 | 已有实验插件。区别于旁问和 /btw，分支有自己的历史与费用。上游撤回了“更多”入口。 | 可选 |
| 03 | [一键归档工作区全部会话](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/client/ui-workspace/src/client/index.ts) | 从工作区菜单批量归档，归档后显示数量。有任务仍在运行时整批拒绝。 | 作用于整个工作区，包含筛选掉的会话。建议执行前显示数量并确认，复验工作树清理。 | 建议 |
| 04 | [会话面板显示进行中的工作](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/client/ui-session-panel/README.zh.md) | 面板开关汇总子智能体等活动的图标和数量，任务结束后更新状态。 | 替换旧角标接口，保留 DSHU 的旁问与面板顺序。 | 建议 |
| 05 | [点击目录链接直接定位](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/client/ui-sidebar-files/README.zh.md) | 点击对话或文档里的目录，文件浏览器定位到对应文件夹，切换标签后保留滚动位置。 | 需与文档预览、工作区和旁问共存，复验跨标签定位。 | 建议 |
| 06 | [数学公式与金额显示](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/client/ui-primitives/README.zh.md) | 改善行内公式、多行公式、列表和引用里的公式显示，减少把美元金额误当成公式的情况。 | 无法解析的公式保留原文，复查写作预览和长对话。 | 建议 |
| 07 | [工具调用与进度标题](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/docs/upgrade-guide/v0.2.3-alpha.3/chat-node-presentation-hook/guide.zh.md) | 详细视图默认展开程序调用，命令、技能等使用一致的折叠行，标题概括正在做的工作。 | 会改变默认展开方式，需保留 DSHU 的 Office 文件入口。 | 建议 |
| 08 | [窄窗布局、文字选择与动效](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/client/ui-layout/README.zh.md) | 空侧栏不留白，统计页不遮住活动标签。改进标签滚动、减少动画，复制答复时避开运行状态文字。 | 保留现有模式色、工作区搜索和写作分栏。 | 建议 |
| 09 | [插件页与升级提示](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/client/ui-plugin-manager/README.zh.md) | 展开详情后仍能找到启用按钮，缓存展示信息，为不兼容的配置插件提供升级提示。 | 上游还会隐藏内部桌面 Host 组合。可单独保留 DSHU 的诊断可见性，不依赖远程配置。 | 建议 |

## 协作、消息和远程工作

| 编号 | 功能 | 用户能看到的变化或迁移内容 | 影响与依赖 | 建议 |
| --- | --- | --- | --- | --- |
| 10 | [IM 机器人管理页](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/experimental/client-ui-im-connector/README.zh.md) | 在侧栏增删、启停多个机器人，检查连接状态，设置允许访问的人、模式、模型和工作目录。 | 飞书和 QQ 的共用部分。上游按包安装，默认不随安装包提供。需要凭据存储，收到消息可能触发模型费用。 | 可选 |
| 11 | [飞书 / Lark 机器人](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/experimental/im-connector-lark/README.zh.md) | 扫码创建应用或填写已有凭据，查看待审批和就绪状态，让指定机器人接收消息与回复。 | 依赖 10。需要平台授权和持续联网。可仅选飞书。 | 可选 |
| 12 | [QQ 官方机器人](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/experimental/im-connector-qq/README.zh.md) | 扫码绑定机器人、读取头像、检查就绪状态，改善合并转发和媒体消息。 | 依赖 10。使用 QQ 官方机器人身份，可独立于飞书接入。 | 可选 |
| 13 | [Telegram 适配器与登录态](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/experimental/im-telegram-store/README.zh.md) | 提供 Telegram 通信适配器和本地授权、游标与缓存存储，重启后复用登录态。 | 上游没有配套的 Telegram 扫码管理页。要做成与飞书、QQ 相同的设置体验需另行开发。 | 暂缓 |
| 14 | [新建会话时选择执行环境](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/experimental/client-ui-environment/README.zh.md) | 可选本机或已登记的 SSH 主机及目录，支持的文件、命令和搜索工具在所选机器上运行。 | 普通文件树、终端和 diff 仍在本机。需迁移执行环境协议并确认权限与取消行为。 | 可选 |
| 15 | [Forge 代码评审增强](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/experimental/client-ui-forge/README.zh.md) | 显示变更行数、评审状态和标签，改善窄窗口布局。旧讨论可尝试定位到对应提交。 | 已有可选插件。适合在 DSHU 内看代码评审的用户，不影响普通对话。 | 可选 |
| 16 | [LiveShare 查看本地图片](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/experimental/liveshare/README.zh.md) | 分享会话时，查看者能看到 Markdown 引用的本地图片。 | 扩大了可分享的文件范围。应单独确认授权、撤销及缓存隔离，读者访问修复归 K4。 | 暂缓 |

## 模型与任务执行

| 编号 | 功能 | 用户能看到的变化或迁移内容 | 影响与依赖 | 建议 |
| --- | --- | --- | --- | --- |
| 17 | [模型推理档位调整](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/client/ui-settings-models/README.zh.md) | 按提供商能力显示推理选项，包括支持的 Gemini 路由增加 xhigh，DeepSeek 选择器隐藏关闭档。 | 影响现有推理偏好与未指定档位时的请求。可单独决定是否保留 DSHU 的关闭入口。 | 可选 |
| 18 | [pi-ai 1.8.0 与请求错误处理](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/docs/upgrade-guide/v0.2.3-alpha.3/pi-ai-model-catalog/guide.zh.md) | 从 1.3.0 升至 1.8.0，更新供应商模型目录，修正空结果、流式失败与网关错误的分类。 | 上游目录新增 362 个、移除 310 个模型 ID。部分容量、请求默认值和 Qwen 端点变化。需核对旧配置和 OpenCode Go。 | 需迁移 |
| 19 | [程序执行状态丢失提醒](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/docs/upgrade-guide/v0.2.3-alpha.3/ptc-state-loss/guide.zh.md) | 持久执行环境重置后提醒模型旧变量已失效，报告异步错误，切换工作区时释放旧进程。 | 针对已有 PTC 运行时。不会新增 Python 运行时或把 PTC 放进主模式菜单。 | 建议 |
| 20 | [长对话压缩与交接](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/compaction/README.zh.md) | 调整压缩后给模型的任务交接说明，保留关键约束，核对工具指引的适用范围。 | 涉及模型可见内容。需用长对话、写作资料、父子会话及 SDK 期望复验。 | 建议 |
| 21 | [仅对已加载会话提交反馈](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/docs/upgrade-guide/v0.2.3-alpha.3/message-feedback-live-sessions/guide.zh.md) | 发送消息反馈前检查对应会话仍在运行时中，停止从未加载的历史记录直接读取和写入反馈。 | 会收窄历史会话的反馈入口。这里的“已加载”不要求模型正在回答。 | 可选 |

## 电脑操作与桌面

| 编号 | 功能 | 用户能看到的变化或迁移内容 | 影响与依赖 | 建议 |
| --- | --- | --- | --- | --- |
| 22 | [系统键鼠授权与高权限窗口限制](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/docs/upgrade-guide/v0.2.3-alpha.3/cua-system-input-default/guide.zh.md) | 系统鼠标、键盘请求默认关闭，仅所有者能修改开关。更新应用授权记录，限制 Windows 高权限窗口操作。 | 截图权限独立。启用 Windows 或 macOS 操作能力时建议同时引入。 | 建议 |
| 23 | [应用搜索、启动与状态刷新](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/experimental/cua/README.zh.md) | 统一应用选择和启动，显示应用图标、标出失效目标，切换应用时重新读取可用能力。 | 在已有电脑操作插件内升级。需分别检查两端的授权与同名应用识别。 | 建议 |
| 24 | [Windows 后台操作及 WSL 支持](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/experimental/cua-windows/README.zh.md) | 为支持的窗口增加后台键鼠操作，减少抢占用户焦点，完善 Windows x64 辅助程序随包与 WSL 启动。 | 部分应用支持后台操作。需配合 22、23 核对权限并分别验证原生 Windows 与 WSL。 | 可选 |
| 25 | [macOS 用户接管与多桌面](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/docs/upgrade-guide/v0.2.3-alpha.3/macos-cua-foreground-input/guide.zh.md) | 用户正在操作时等待或交还控制，报告窗口被遮挡、位于其他桌面等状态，改进权限设置引导。 | 需配合 22、23 和 macOS 原生辅助程序实测。 | 可选 |
| 26 | [电脑操作过程展示](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/experimental/cua/README.zh.md) | 对话里按应用和窗口展示操作、按键与滚动等记录，展开截图行可查看图片。 | 只调整记录显示，不自动开启新的操作权限。 | 建议 |
| 27 | [Mac 非活动窗口首击](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/apps/desktop/README.zh.md) | 窗口未获得焦点时，第一次点击也能操作支持的控件。 | 首击可能直接触发动作，需核对重命名等交互。可独立于 25 选择。 | 可选 |

## 联网与发布策略

| 编号 | 功能 | 用户能看到的变化或迁移内容 | 影响与依赖 | 建议 |
| --- | --- | --- | --- | --- |
| 28 | [桌面远程配置](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/boot/remote-config/README.zh.md) | 后台定期获取配置并缓存，失败时沿用上次可用配置。 | 上游桌面默认启用，会新增后台联网。需决定服务地址、缓存隔离与关闭方式。与更新渠道分开选。 | 暂缓 |
| 29 | [日志格式与额外数据上报](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/boot/remote-config/README.zh.md) | 可分开选 29a 日志按批记录、29b 遥测中记录会话头、29c 模型请求增加主机信息、29d 远程配置携带身份头。 | 四项分开决定。建议只评估 29a 的格式兼容性，保留当前数据范围。29d 依赖 28。 | 暂缓 |
| 30 | [正式、开发与每日构建渠道](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/docs/upgrade-guide/v0.2.3-alpha.3/desktop-three-channels/guide.zh.md) | 区分正式版、开发版和隐藏的每日构建渠道。 | 会影响更新来源和发布流程。建议维持 DSHU 自有 GitHub、日期版号和 12 件附件。 | 暂缓 |

## 非必需的界面和开发工具

| 编号 | 功能 | 用户能看到的变化或迁移内容 | 影响与依赖 | 建议 |
| --- | --- | --- | --- | --- |
| 31 | [MCP 设置页与预览空态](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/experimental/client-ui-connectors/src/client/CustomServers.module.css) | 调整 MCP 添加、删除按钮和页脚排版，文档预览空态居中。 | 纯外观改动，原计划保留 DSHU 现有设计。可以只选 MCP 部分。 | 可选 |
| 32 | [构建与 Python 分发工具](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/python/development.zh.md) | 可选 TypeScript 7 交叉检查、批量打包和 Python 独立程序的依赖与体积调整。 | 这些改动主要影响维护者，不等于产品增加 Python 执行模式。 | 可选 |

## 完整内核的配套迁移

| 编号 | 功能 | 用户能看到的变化或迁移内容 | 影响与依赖 | 建议 |
| --- | --- | --- | --- | --- |
| K1 | [会话存储与数据服务拆分](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/docs/upgrade-guide/v0.2.3-alpha.3/session-construction-data/guide.zh.md) | 把会话定义、存储、数据创建与持久化拆开。配套迁移历史导入、空会话、派生、Goal 及两端 SDK。 | 格式仍为 V4，构造 API 改变。需实测旧 JSONL、SQLite 和父子会话。 | 内核配套 |
| K2 | [本地和远端文件操作](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/docs/upgrade-guide/v0.2.3-alpha.3/environment-protocol-1/guide.zh.md) | 抽取共享文件规则与 Linux 沙箱组件，配套核对工具执行位置、环境协议和父工具调用信息。 | 执行环境协议从整数 3 变为 1.0，与现有 SSH helper 的独立版本分开核对。新建会话的环境选择入口另选 14。 | 内核配套 |
| K3 | [Web 和桌面接口迁移](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/docs/upgrade-guide/v0.2.3-alpha.3/directory-picker-composition/guide.zh.md) | 独立提供 React，改造目录选择器、消息操作槽位、模型目录及桌面文件接口，更新类型与生成目录。 | 与现有设置、权限、四模式、旁问和写作界面联合验收。 | 内核配套 |
| K4 | [稳定性与现有插件权限](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/docs/upgrade-guide/v0.2.3-alpha.3/liveshare-plugin-offer-waits-for-bundles/guide.zh.md) | 补齐 LiveShare 插件就绪前的访问限制，核对连接恢复、调度重启、异常提示、桌面共享纹理回收。 | 不自动启用分享和联网功能。 | 内核配套 |
| K5 | [Cordis 与工具历史](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/docs/upgrade-guide/v0.2.3-alpha.3/cordis-emit-error-isolation/guide.zh.md) | 更新事件分发、在途监听器移除和异常隔离，优化工具密集会话的历史读取。 | 涉及 vendored 依赖，需按仓库同步流程保留本地修改并验证插件卸载。 | 内核配套 |

## 已经有的内容

本版已引入 33 个上游提交，包含 Web 重连、流式 GET/HEAD、工具取消与重试、子智能体停止诊断、日志目的地主机限制、会话与图片加载、推荐选项、终端中文输入、引用选区、窄窗抽屉及插件热重载等。[各项回执](../review.md) · [本版 30 项核查](../../../发布稿/更新核查-2026.12.12.0.md)

侧会话、电脑操作、Forge 和 LiveShare 在当前仓库已有相关实现。表中只列目标标签新增的部分。DSHU 安装器界面重做、PTC Python 和个性化推荐不属于这批上游功能。

## 核对范围和实际差异

按[上游 alpha.3 至 alpha.4 的标签差异](https://github.com/deepseek-ai/deepseek-harness/compare/dsh-v0.2.3-alpha.3...dsh-v0.2.3-alpha.4)核对 737 个提交，其中 125 个是合并提交。下表按主要归属逐项分配 612 个非合并提交。跨模块提交可能同时影响多个功能，选定后还要检查依赖。

| 原清单 | 可选功能 | 内核配套 | 其他 | 合计 |
| --- | ---: | ---: | ---: | ---: |
| [待定](defer.tsv) | 369 | 98 | 0 | 467 |
| [二轮跳过](skip.tsv)及[首轮跳过](../source.json) | 29 | 2 | 81 | 112 |
| 已引入 | 0 | 0 | 33 | 33 |
| 合计 | 398 | 100 | 114 | 612 |

原跳过项中有 31 个重新列入选择，涉及远程配置、身份头、桌面更新渠道、MCP 与预览样式、配置写入和依赖版本。其余 81 项按上游流程或内部规范 52、已撤回或被后续替代 21、按本仓配置重新生成 4、已有对应实现 3、本仓独立版本 1 处理。这里的数字是提交数，不能用来估算工时或功能完成率。

### 合并前的工作量

用上游 `841f76d3c5` 作显式基线，目标为 `da0d984253`。DSHU 对照点是 `253af2a19f` 加本轮发布准备的 25 个已跟踪文件改动及 5 个新文件。采用独立 Git 对象目录和索引执行 `git merge-tree`，未把试合并结果写入当前工作区。

| 范围 | 上游净变更路径 | 当前与目标相同 | 合并不再改变本地 | 仅上游修改 | 双方修改可文本合并 | 净变更内冲突 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 全部 | 4,034 | 292 | 90 | 2,486 | 638 | 528 |
| 其中 apps 与 packages 的 src | 830 | 22 | 9 | 596 | 103 | 100 |

Git 另外报告两条重命名相关的冲突路径，合计 **530 条冲突，其中 102 条在应用或包的 src 内**。只比较提交版和计入工作区改动时，冲突路径集合相同。当前发布准备改动中 8 个文件与上游冲突，涉及桌面和 CLI 版本清单、桌面文档及双语记录。全量试合并的冲突数不等于选定功能后仍须手改的文件数。文本合并也不代表能构建、能读取旧数据或通过真机验收。

上游新增 16 个产品工作区包，当前源码树尚无这些同名包。它们分布在会话数据与存储 3、文件系统与沙箱 3、Web React 运行时 1、执行环境与界面 2、IM 与平台适配 5、会话续跑 1、远程配置 1。另有 Telegram 的 vendor 适配器。完整引入需逐项核对配置、锁文件、四模式、两端 SDK、旧会话及五个安装包。

[612 个提交与功能编号](selection.tsv) · [530 条冲突路径](conflicts.tsv) · [原始候选表](../candidates.tsv)

`T` 编号沿用原分诊表，`C` 编号为首批提交在原始候选表中的数据行号。涉及冲突路径数按提交改动路径与实际试合并冲突的交集计算，同一文件会出现在多个提交中。清单中的“已引入”以 [source.json](../source.json) 登记为准。
