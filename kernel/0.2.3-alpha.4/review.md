# DSHU 引入上游 alpha.4 的审阅清单

上游比较区间为 `dsh-v0.2.3-alpha.3`（`841f76d3c5`）至 `dsh-v0.2.3-alpha.4`（`da0d984253`），初筛时的 DSHU 基线为 `be9c4f86b2`。当前主线标为 alpha.4，已分两轮按项引入全部 33 个选定上游提交（首轮 8 个 + 二轮 I01–I15 共 25 个），另有 12 个基础跳过项与 100 个分诊跳过项、467 个待定专题项。[分诊台账与待定专题](triage/README.md)。已发布的 DSHU `2026.12.07.0` 使用 alpha.3。[引入与跳过的提交](source.json) · [上游发行说明](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.3-alpha.4)

## 本轮引入

| 行为 | DSHU 提交 | 验收 |
| --- | --- | --- |
| 流式 GET／HEAD | `375abfeed3` | HTTP 桥 8 项通过，覆盖空请求体、流式 POST 与取消。 |
| DeepSeek 工具参数错误归类 | `aec63fc115` | 52 项流及重试测试、1 项真实 API 工具调用通过。错误后恢复只执行一次工具，连续两次错误按一次重试上限结束。 |
| 本地子智能体停止诊断 | `e55bcfeff5` | 父子会话无密钥回放通过。子会话模型错误只向父会话报告错误码及 HTTP 状态。 |
| 工具取消原因 | `45abf2704b` | 工具管线及子智能体等待共 190 项通过，覆盖派发前后、带消息及无消息取消。 |
| Web 断线恢复 | `75061edd63` | 连接、Gateway 与会话客户端共 500 项通过。实页连续断线三次后收到会话更新，另一项双页面测试验证插件列表在离线后恢复。 |
| 复制链接和文件路径 | `fd040f9095` | 沿用 DSHU 已有的实现。真实 Chromium 在普通 HTTP 页面使用原生复制回退，安全来源的页面回读剪贴板，两个菜单操作均将焦点还给触发元素。 |
| I01 会话日志目的地主机限制 | `69174a7445` | 191 项扩展/组合/主机校验测试与 158 项回放测试通过，默认仅放行 deepseek.com 及子域，非法自定义主机名启动即拒。 |
| I02 重试密集 V4 读取索引 | `bdc64c8fe8` | 409 项 V3→V4 测试通过，`relationships.ts` 覆盖率 100%，30,123 事件／20,000 重试合成读取实测 6.2–6.7 ms（热读）。 |
| I03 推荐选项提交值修正 | `958971b13c` | 178 项提问组件测试通过，覆盖单选、多选、自填、同名推荐保留后缀与记录回显。 |
| I04 轨迹面板轮次顺序 | `958971b13c` | 159 项轨迹布局、视图与表格测试通过，导入/无请求早期轮次保持原序。 |
| I05 侧栏终端 IME 丢字补送 | `c559214a08` | 83 项侧栏终端测试通过（含 10 条 IME 补送/去重/卸载用例），保留本仓主题配色监听。 |
| I06 JSONL 首次列举减扫 | `9b40e91696` | 789 项 JSONL 持久化测试通过，冷列举仅扫描根目录、项目与会话目录各一次。 |
| I07 含图历史 base64 解码 | `9b40e91696` | `dsh-util-crypto` 100% 覆盖率，历史图片缓存零二次复制通过；Node 24.22.3 实测 1 MiB 3.84 ms、4 MiB 16.6 ms。 |
| I08 工作区首次建索引去重 | `9b40e91696` | 87 项工作区注册表测试通过，覆盖重复 cwd 去重、并发上限、无 cwd 与缺失目录，配置目录已同步。 |
| I09 HMR 半初始化模块处理 | `02b86d2bb7` | 89 项包重载测试通过，覆盖依赖求值失败遗留的未求值模块替换与无模块比较时驱逐。 |
| I10 引用旁用户换行保留 | `cf72077dd2` | 引用序列化、历史渲染与 WebWorker 预览夹具（含新引用样例）全部通过。 |
| I11 跨消息边缘选区裁剪 | `cf72077dd2` | 34 项文本选区与交互测试通过，保留 `composedPath` 与关闭后不反复弹出语义。 |
| I12 启动失败嵌套栈与尾部摘要 | `02b86d2bb7` | 103 项 app-boot 测试通过，覆盖嵌套 cause、AggregateError、50 项／16 KiB UTF-8 截断与尾部标签摘要。 |
| I13 代码高亮空闲预热 | `670020a9bf` | 空闲预热单测通过，缺少 `requestIdleCallback` 时保留延迟定时器回退。 |
| I14 子智能体停止诊断文档 | `670020a9bf` | 类型注释、子系统与包双语文档同步，`verify-type-equiv` 核对子智能体声明无漂移。 |
| I15 窄窗抽屉固定弹出层防裁切 | `670020a9bf` | 144 项布局测试通过（打开态抽屉保持 `transform: none`），已引入底部弹出层 e2e 夹具。 |

根清单与 447 个内核工作区包共 448 份清单同步到 alpha.4。构建会比较桌面与 CLI 的 DSHU 产品版本，并核对内核版本清单。Session 格式仍为 4。

## 审阅范围

两个标签间有 737 个提交。排除 125 个合并提交，余下 612 项按拓扑顺序列出，可按类型、scope 或实际改动包筛选。每行含完整提交号、原标题、涉及目录、与 DSHU 改动重叠的路径数及初步建议。6 项列为优先评审，12 项建议跳过，594 项待审。合并时独有的调整通过两个标签的最终树差异核对。[完整候选清单](candidates.tsv) · [最终树差异](https://github.com/deepseek-ai/deepseek-harness/compare/dsh-v0.2.3-alpha.3...dsh-v0.2.3-alpha.4)

Git 默认重命名识别下，两个标签间有 4,005 个文件发生变化。把改名拆成删除和新增后是 4,034 个路径，其中 1,073 个相对共同基线在 DSHU 也发生了改动，且两侧终态不同。TSV 的「双方异改路径数」是该提交涉及的路径与这 1,073 个路径的交集，包含文档、测试与版本文件。是否需要手工适配要以补丁及其调用方为准。

## 六项补丁的初筛记录

以下整提交补丁均执行了 `git apply --check`。通过表示文本可应用；每项合入前仍需检查后续上游修订，并在 DSHU 运行表中的行为验收。

| 上游提交 | DSHU 用户会看到的变化 | 补丁检查 | 合入前验收 |
| --- | --- | --- | --- |
| [557e6d85a4](https://github.com/deepseek-ai/deepseek-harness/commit/557e6d85a4) | HTTP 桥发出的流式 GET、HEAD 请求省略正文，避免请求在客户端被拒绝 | 通过 | GET、HEAD 无请求体，POST 仍发送原正文，响应流和取消行为正常 |
| [7de67a6fad](https://github.com/deepseek-ai/deepseek-harness/commit/7de67a6fad) | DeepSeek 返回无效工具参数时给出可识别的错误码，现有重试插件可处理 | 通过 | 模拟一次错误后成功及持续失败两种响应，确认实际请求数、重试上限和最终错误 |
| [3dfc4d53e5](https://github.com/deepseek-ai/deepseek-harness/commit/3dfc4d53e5) | 本地子智能体因模型请求失败或被停止时，父会话收到具体原因 | 通过 | 比对父会话通知和录制回放，保留本地团队调度行为。工作目录错误另有独立复测 |
| [8eacb684a5](https://github.com/deepseek-ai/deepseek-harness/commit/8eacb684a5) | 工具取消原因缺少文本时，回执显示可读的取消说明 | 需适配 | 核对工具执行管线、子智能体等待与已有错误码，分别覆盖有原因和无文本两种取消 |
| [bd00924c79](https://github.com/deepseek-ai/deepseek-harness/commit/bd00924c79) | Web 断线重连时，新连接就绪后再恢复流订阅 | 需适配 | 验证断线、连续重连、旧订阅释放、插件列表及会话事件恢复 |
| [07136a1433](https://github.com/deepseek-ai/deepseek-harness/commit/07136a1433) | 局域网 HTTP 页面上的复制链接和文件路径菜单可用 | 需适配 | 分别走桌面、HTTPS 和局域网 HTTP 入口，核对剪贴板内容与焦点 |

## 需要产品取舍的变更

| 上游变更 | 对 DSHU 的影响 | 建议 |
| --- | --- | --- |
| Session 拆分为数据服务、存储和持久化提供方，调整创建、恢复、派生及空 seed 语义 | 当前两端格式号均为 4，但服务挂载、构造方法与 fork 行为有变。DSHU 的保护审计、Office 和子智能体测试仍调用 `Session.create`。漏挂数据服务会使 AgentLoop 无法加载 | 单独迁移。覆盖旧 JSONL 与 SQLite 会话、空 seed、父子分支、旁问、TS／Python SDK 和四模式冷启动。[上游迁移说明](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/docs/upgrade-guide/v0.2.3-alpha.3/session-data-package/guide.md) |
| 工具声明执行环境、父工具调用携带目标，远端环境采用新守护进程协议 | DSHU 有自己的 SSH 执行、工作区、代理和保护回执。环境守护进程的协议与 DSHU SSH helper 各有部署和兼容要求 | 单独审查本地与远端路由、安装目录、授权和取消归属。保留 pwsh-local 用户目录保护及沙箱、持久终端两条调用路径。[工具调用变更](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/docs/upgrade-guide/v0.2.3-alpha.3/tool-call-parent/guide.md) · [环境协议迁移](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/docs/upgrade-guide/v0.2.3-alpha.3/environment-protocol-1/guide.md) |
| PTC worker 异常处理和持久程序恢复 | 恢复、派生及取消后，程序变量与对象句柄的生命周期变化。错误的重放可能重复有副作用的操作 | 连同恢复、取消和回放用例审阅。上游 JS worker 修复与 DSHU 后续的 PTC Python 运行时分别评估。[上游说明](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/docs/upgrade-guide/v0.2.3-alpha.3/ptc-state-loss/guide.md) |
| Cordis 事件派发隔离监听器错误，调整派发时移除监听器的语义 | 同步监听器抛错后会继续派发，最后汇总错误；异步拒绝由监听器日志报告。依赖首个错误立即中止的插件需要复核 | 按 vendor 同步流程单独处理，检查注册撤销、并发卸载、错误归属和日志。[上游语义](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/docs/upgrade-guide/v0.2.3-alpha.3/cordis-emit-error-isolation/guide.md) |
| macOS／Windows 计算机操作的授权、系统输入与原生 helper 打包 | 当前 DSHU 同时登记 macOS 和 Windows 可选包，现有冷安装测试仍预期旧包名。上游另改 WSL 文件权限及 macOS 用户接管行为 | 分平台评审。验证各平台实际取包、权限拒绝和用户接管。单独修正本地冷安装测试的包名期望 |
| 桌面远程配置、可选身份请求头、Stable／Develop／Nightly 渠道和发布流程 | DSHU 使用自己的仓库、日期版本、组件清单及四平台五个安装包。采用上游默认值会改变联网端点或更新来源 | 保留当前 DSHU 发布渠道；新增联网服务、身份字段和启用默认值需独立决定。[上游更新渠道](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/docs/upgrade-guide/v0.2.3-alpha.3/desktop-three-channels/guide.md) |
| 账号／模型选择、pi-ai 1.8.0 和请求诊断 | 模型选择器的推理档位、默认请求参数、重试归类和请求携带的主机信息均有变化。DSHU 有独立的配置、用量估算与凭据处理 | 逐 provider 审核，核对真实请求、可选档位、诊断字段和凭据脱敏 |
| 会话列表首读、含图历史加载、插件页与 Office 预览性能 | DSHU 的会话索引、历史图片和桌面预览都涉及这些路径。上游附件解码优化与 Linux Host 原生库崩溃的原因不同 | 用已有大工作区及含图旧会话分别测量。Linux 仍需安装包粘贴、读取图片和附件往返 |
| 会话面板活动指示、侧栏、工作区批量归档、金额与公式渲染、引用和工具行展示 | 容易碰到 DSHU 的旁问按钮顺序、模式面板、工作区搜索、写作预览和窄窗布局。批量归档还会影响用户数据 | 显示修复可按项挑选；批量操作独立评审。验收输入、焦点、宽窄屏和实际归档范围 |
| 实验性自动续跑、IM 机器人、Telegram、Forge 与侧会话 | 新包会增加运行时装配、凭据、后台活动及插件 UI。自动续跑会在恢复时触发模型请求。Sidechat 曾在该区间加入后又有回退提交 | 按最终标签与 DSHU 的既定功能范围判断。新增可选功能保留为产品决定 |

## 本地问题对照

- 两个标签之间，`packages/shell/pwsh-local/src/` 无净变更。DSHU 的本地、沙箱和持久 PowerShell 入口继续使用本仓预检。挑入工具执行环境或持久 shell 变更时，复跑自动变量误赋值、独立正常操作及受限语言模式用例。
- 上游子智能体通知修复修改 `activation.ts`。DSHU 的两条失败发生在工作目录解析的错误类型，文件操作的三条失败发生在工具上下文，桌面 CUA 冷安装失败发生在可选包名断言。这三组问题保留独立验证。[本机复测](../../.agents/HANDOFF.md)
- Windows 候选包缺少运行时 peer 依赖、火绒删除 Kuna、Linux #49 真机粘贴图片仍有各自的实包验收。保留 DSHU 安装器、随包 Node、附件往返检查及四平台更新索引。[发布台账](../../.agents/requirements/2026-12-08-next-release-todo.md)

候选准备脚本按 `source: "introduced"` 解出当前 DSHU 提交，`--verify-build` 核对候选的树、内核标签、DSHU 版本和构建源码提交。此前的 Windows 缺包、Linux 图片、子智能体目录和 CUA 冷安装均已有独立的[成品与回归记录](../../.agents/requirements/2026-12-10-desktop-regressions.md)。
