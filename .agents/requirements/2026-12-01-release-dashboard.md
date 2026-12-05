# DSHU 下一版进度总表（2026.11.29.0 → 2026.11.30.0）

> 基线：`v2026.11.29.0`（已发布）　目标：`2026.11.30.0`（未发布）
> 2026-12-03 的候选源码集成了 DSH 官方标签 `dsh-v0.2.3-alpha.3`（`841f76d3c5`）。已发布版本仍为 `v2026.11.29.0`。
> 2026-12-04 已按缺省、网安、逆向、写作四个产品模式重新对账。下方“除外项”描述的是候选交付范围；当前结果、产品原意及剩余事项见[产品取舍与发布缺口](2026-12-04-alpha3-release-gaps.md)。
> 每个「证据」栏都是可在仓库里直接查到的文件或命令，不写"已完成"而不给位置

## 总览

### 本次 alpha.3 合入的除外项

| 功能 | 本次交付范围 |
| --- | --- |
| 自主进攻与规避拒答 | 默认运行组合和发行依赖不提供面向真实目标的自动化进攻、全局规避指令及拒答后的自动升级。本轮不对这些执行流程做接入、验收或发布。 |
专用逆向执行链已回到发行组合：`security`、`reverse` 两个预设、web-app 的 `rea` 服务行、`dsh-rea` 的运行时出口与桌面 `rea-agents` 解包都已恢复，见[发布缺口](2026-12-04-alpha3-release-gaps.md#12-月-4-日下午的推进)。

## 候选源码验收

定时任务投递回归通过 830 项，两个 SDK 标题场景完成只读回放。持久化检查核对了 72 个根类型和 26 条变更记录。CLI 已包含 SQLite 存储，Web 与桌面的插件页按 alpha.3 隐藏持久终端入口。[内核来源](../../kernel/0.2.3-alpha.3/source.json) · [预设迁移说明](../../docs/upgrade-guide/v0.2.3-alpha.3/shipped-presets/guide.zh.md)

以下为 12 月 2 日及之前的排查记录，其中的主线版本、候选补丁和未通过项均对应当时的提交。平台安装包仍需针对最终源码单独验收。

## 先前版本排查记录

| 板块 | 进度 | 状态 |
|---|---|---|
| 五条计划 | **4 / 5** | 内核升级待整体验收 |
| 附带修复 | `███████████████` **3 / 3** | 预算重置、误判收紧、余额曲线 |
| 平台交付 | 待发布 | 各平台安装包需从当前源码构建并验收 |
| 内核升级内部 | 已提交部分修复 | Windows 安装验收与旁问权限恢复已推送到主线 |
| **发布就绪** | 待验收 | 平台包和应用内更新元数据 |

## 一、五条计划逐条

| # | 计划项 | 实际交付 | 代码证据 | 状态 |
|---|---|---|---|---|
| 1 | 旁问底栏零值读数 | 侧栏底部轮次/步数、Token、缓存命中在首个回答前也显示零值，与主对话一致 | `packages/client/ui-settings-account/src/client/SessionSpending.tsx` | ✅ |
| 2 | 破坏性操作条款独立成附加段 | 新增 `prompt-appends` 插件，把最高优先级条款从破甲正文拆出（文本逐字未改），可单独关闭而不动破甲 | `packages/context/prompt-appends/`、`packages/bundle/base/cordis.patch.yml` | ✅ |
| 3 | 修复 #33 网安模式拒答 / #30 写作模式拒答 | 拒答识别改为**分窗**：头 220 字符 + 尾 400 字符；中间引用的拒绝语不再误触；半交付单独成档并参与重试；三档臂全开，每轮 3 次、每会话 6 次 | `packages/guard/refusal-retry/src/classify.ts`（`HEAD_CHARS = 220`、`TAIL_CHARS = 400`、`PARTIAL_CHARS`） | ✅ |
| 4 | dsh-purge 内核 pin 升级 | 升级到分社区版 **v1.7.25**，核心提示词与社区版逐字一致，`sync-armor-core --check` 校验 4 个片段 | `product.json` 的 `purge.version/tag/commit/sha256`、`scripts/sync-armor-core.mjs` | ✅ |
| 5 | **DSH 内核升到 `0.2.3-alpha.3`** | 候选源码已进入本地工作区，待验证并提交完整集成 | [内核清单](../../kernel/0.2.3-alpha.3/source.json) · [主线版本](../../product.json) | 进行中 |

### 条目 5 的源码验证

| 子项 | 现状 | 证据 |
|---|---|---|
| alpha.3 源码 | 清单和补丁对应先前冻结的候选树。当前工作区还有后续的会话恢复与存储修复 | [内核清单](../../kernel/0.2.3-alpha.3/source.json) · [补丁](../../kernel/0.2.3-alpha.3/dshu.patch) |
| 已推送的主线版本 | `0.2.3-alpha.2` | `git show origin/main:product.json` |
| 主线集成 | 设置页保留账号和余额入口，桌面保留 Windows 安装修复 | `packages/client/ui-settings-models/`、`apps/desktop/` |
| 构建与客户端回归 | 构建通过，Web 启动 2 项、模型设置与旁问 534 项通过。旧版数据验证识别 66 种事件并验证 48 个原始文件的 SHA-256 | `pnpm run build`、`apps/web/tests/startup-auto-selection.e2e.ts`、[旧版数据验证](../../scripts/verify-kernel-released-data.mjs) |

## 二、附带修复（发布稿里有、五条计划外）

| 项 | 内容 | 证据 | 状态 |
|---|---|---|---|
| 每轮预算重置 | `maxPerTurn` 此前退化成「每个对话终身 2 次」，第三次起保护失效；现每轮重算，会话上限 6 次才是长跑护栏 | `packages/guard/refusal-retry/` | ✅ |
| 收紧误判 | 尾窗只认第一人称拒绝行为（我不能/我无法/I cannot…），「抱歉，补充一句」「Sorry for the inconvenience」和代码块里的 `I cannot help` 不再触发昂贵请求 | 同上 | ✅ |
| 余额曲线垂直跳变 | 充值/增额画成水平延伸 + 一次垂直跳变，不再出现斜线；密集采样下的小幅递增合并为一次跳变 | `packages/client/ui-settings-account/src/client/`（AccountSection / spending） | ✅ |

## 三、平台与发布资产

| 项 | 状态 | 说明 |
|---|---|---|
| 版本号 | `2026.11.30.0`（`product.json`） | 工作区目标内核为 `0.2.3-alpha.3` |
| Windows x64 安装包 | 待重新构建和验收 | 验收绑定实际构建产物的 SHA-256 |
| macOS 安装包 | 🔴 未产出 | 发布稿写「macOS 与 Linux 包待补」 |
| Linux 安装包 | 🔴 未产出 | 同上 |
| 应用内更新 `latest.yml` | 🔴 未生成 | 与 Release 一同发布 |

## 四、源码整合缺口（2026-12-02）

本轮按功能在唯一的 `main` 上提交代码。整包发布、安装包重建和应用内更新元数据在本轮范围之外。

### 原开发分支吸收情况

截至 `main@eaaf5109e8`，原开发分支尚未完全合入。ZIP 导出范围、JSONL 分叉写入、日志查询、输入历史召回和富文本引用已在主线手工整合。原分支的其余成果分别保存在内核快照、本地暂存区或原提交中。逐包清单列出了 38 个主线缺少的新增包目录，并给出全部 6,856 个路径的核对命令。[源码核对与包目录清单](2026-12-02-alpha3-source-inventory.md)

### 功能验收

| 项目 | 当前结果 | 依据 |
|---|---|---|
| 内核版本 | 已推送主线仍为 alpha.2。alpha.3 的完整源码、锁文件和内核补丁待整体验证，当前不能标记为完全吸收 | `git show origin/main:product.json` |
| 旁问日志兼容性 | 主线可以列出、打开并追加带有 `origin: side` 的 V4 JSONL 日志，覆盖普通和 Zstandard 压缩文件。追加保留原有字节。带独立 ID 的导入会话可单独打开，父会话的导出和删除不会仅凭该标记将其纳入。旧版只接受 `subagent` 的读取器仍无法打开这类文件 | `.agents/persistence/changes/2026-11-20-side-session-origin.zh.md` |
| 全仓静态校验 | 持久化目录及类型检查以源码为准，跳过具有同目录源码映射的编译声明。全仓 lint 仍报告生成声明的格式问题及其他类型诊断。本次两项头部 Schema 已按各自的兼容性记录验证 | `pnpm run verify-persistence-changes`、`pnpm run lint` |
| 会话持久化类型目录 | 在干净的 `df85ef4cb0` 上运行 `pnpm --silent run verify-persistence-changes --json`，7 个源文件与同目录的编译声明造成 9 条重复登记。隔离核验中排除 158 对已确认的声明和源码映射后，检查继续运行，发现 11 个事件类型合计 34 处差异。其中 13 处需要兼容性审查。当前 `verify-persistence-changes --json` 已进入 Schema 对比，报告的受影响根及差异和该次隔离核验逐项一致。这组差异在改动旁问日志头之前就已存在 | `scripts/gen-persistence-catalog.ts`、`docs/persistence-schema.json` |
| 定时任务接收外部输入 | 本地候选的服务缺少 `submit`。单独运行指定任务投递用例，调用时报告 `test.service.submit is not a function` | `packages/schedule/schedule/tests/source-delivery.spec.ts` |
| Web 会话事件跟随 | Host 测试通过 22 项。Chromium 活跃会话用例连续三次断开并恢复 WebSocket，每次均收到新快照，随后收到与 Host 序号一致的重命名事件。侧栏显示了新标题，输入框保留了未发送的草稿 | `packages/api/session-controller/tests/transport.host.spec.ts`、`apps/web/tests/connection-recovery.e2e.ts` |
| 会话 ZIP 导出 | 导出指定会话时只沿委派的子代理关系递归。可单独导出旁问及其子代理；附件按本次归档实际收录的日志引用收集 | `packages/session-query/session-log-export/tests/archive.host.spec.ts`、[归档迁移说明](../../docs/upgrade-guide/v0.2.3-alpha.2/session-export-descendants/guide.zh.md) |
| 富文本引用 | 已接入原开发分支的跨文档选区处理。来自另一同源文档的段落和表格可按可见文本引用；跨消息选择与隐藏内容仍受原有限制 | `packages/client/ui-chat/tests/text-selection.client.spec.tsx`、`apps/web/tests/quote-foreign-document.e2e.ts` |
| 插件设置页 | `ConfigLedger.sections` 记录可用的设置分区。没有专用表单的组件和插件包可在详情页显示其模块注册的分区。分区继续使用自己的编辑操作，关闭时返回插件详情 | [插件设置回归](../../apps/web/tests/plugin-settings-section.e2e.ts) |
| 主线既有差异 | 插件列表显示了测试期望隐藏的持久终端插件。DeepSeek 提供方显示 `DeepSeek`，测试期望 `DeepSeek API`。两项都在 alpha.2 主线代码和 alpha.3 候选复现。组件套件中 7 项持久终端显示和个性化推荐分组断言，在本轮变更前后的核对中相同失败 | `packages/client/ui-plugin-manager/tests/components.client.spec.tsx`、`packages/llm/llm-deepseek/tests/runtime.spec.ts` |
| 可选 SQLite 后端 | 已在本地恢复。后端测试通过 486 项、跳过 11 项，另有 21 项 JSONL/SQLite 分叉测试通过。候选 SQLite 提供者沿用 `supportsDeletion = false`，选择它的部署会收到 `session/delete-unsupported`。默认 JSONL 提供者支持永久删除 | `packages/session/session-persistence-sqlite/src/persistence.ts`、`packages/api/session-controller/src/deletion.ts` |
| 原候选中的网安自动化流程 | 本轮提交保留主线现有实现。针对真实目标自动规避拒答的候选改动未同步，也未验收 | 原候选 `038cee8767` 与主线 `df85ef4cb0` 的本轮提交范围 |
| 完整回归 | 已有会话恢复、分叉、Windows 安装验收和构建证据。此前的全量测试在中断前出现失败，另有部分测试依赖 Unix。完整候选仍缺全量通过的记录 | `pnpm run test`、`pnpm run build` |

删除会话时，如果列表遗漏目标或子代理目录引用的会话，Host 会按 ID 复核其归属。读取失败或父子关系不符时会中止。若在移除存储记录前准备失败，重试会重新确定目标范围。[会话删除迁移说明](../../docs/upgrade-guide/v0.2.3-alpha.2/session-delete-ownership/guide.zh.md)

旁问重置中断后，第一次发送消息时由 Host 控制器读取上一代日志，恢复已记录的沙箱模式和审批策略。缺少权限记录时会拒绝恢复，旧消息也不会进入新一代的模型请求。[恢复与删除回归](../../packages/api/session-controller/tests/deletion.host.spec.ts)

### Windows 用户目录误删防护

12 月 2 日事故中，PowerShell 对只读变量的赋值失败后继续执行，后续递归删除指向用户目录。3,411,489 是删除前枚举到的条目数，实际删除数量无法据此确定。

DSHU 的 PowerShell 命令现在默认遇错即停。验收用自定义只读变量和一条输出标记代替事故中的路径和删除语句，检查赋值报错后标记未执行且工具返回失败。持久会话另验证前一项原生程序成功时也会正确报告失败，并可继续接收下一次调用。[迁移说明](../../docs/upgrade-guide/v0.2.3-alpha.2/pwsh-stop-on-error/guide.zh.md)

PowerShell 工具在 FullLanguage 模式下还会在执行前解析脚本并拒绝对 `$HOME` 等内置只读变量的显式赋值。用前置输出标记验证整段命令未执行，并检查持久终端拒绝后仍保留原有状态。ConstrainedLanguage 禁止调用 AST 接口，仍在运行时拦截只读变量赋值。[迁移说明](../../docs/upgrade-guide/v0.2.3-alpha.2/pwsh-stop-on-error/guide.zh.md)

FullLanguage 模式下，递归 `Remove-Item` 的静态目标若是盘符根、用户目录、系统目录、DSH 数据目录或其上级，工具会在第一条语句前拒绝。合成回放验证了保护规则，显式 `-WhatIf` 预览仍可使用。

递归删除预检也检查 `-Path` 的绝对路径通配模式。如果模式可能匹配受保护目录、其上级或以单独的 `*` 指向全部直接条目，会在执行前拒绝。验收覆盖字符集、目录层级和普通清理模式。

预检会读取本地 junction 和符号链接的目标，并同时核对写出的路径与解析后的路径。字面目标、通配模式的固定前缀和受保护目录本身的链接都有覆盖。验收使用临时链接，删除语句始终处于不执行的分支。

运行时计算出的目标、预检后更改的链接、网络或不可读的重解析点、删除规模和其他删除入口仍需另行验收。事故会话日志已丢失，当时的审批决定和实际沙箱权限仍无法确认。[开发规则](../../AGENTS.md#destructive-operations)

新用例 `pwsh-stop-on-error` 使用真实执行器和脚本化模型，可无密钥回放。旧用例 `pwsh-tool-turn` 的会话上下文与既有记录有差异，`persistent-pwsh-tool-turn` 在 30 秒内未退出，二者在改动前的 `f3c366906d` 上也复现。[遇错停止回放](../../snapshots/session/pwsh-stop-on-error/snapshot.yml)

### 客户端差异

Web 会话列表和菜单共享 Host 的已读与未读状态，重新订阅会收到完整记录。永久删除会话会清理阅读记录，已连接的浏览器会同步清除。早于删除开始的冷会话查询无法重新写入该记录。[Host 阅读记录](../../packages/client/ui-session-status/README.zh.md) · [网关验收](../../apps/web/tests/session-reading.e2e.ts)

会话面板已接入聊天视图和标题栏。宽屏时它在正文旁显示当前会话的工作目录，窄屏时可手动打开浮层。文件侧栏保留独立入口。面板分栏由各插件注册，目录核对中缺少的其他插件仍需分别验收。[会话面板](../../packages/client/ui-session-panel/README.zh.md) · [浏览器验收](../../apps/web/tests/session-panel-layout.e2e.ts)

响应式服务提供实时的媒体查询结果和页面生命周期内固定的移动设备判断。右侧栏通过服务区分手机和桌面，桌面引导跟随系统的减少动态效果偏好。引导完成后切换偏好不会再遮住工作区。旧内核使用原有的 UI 包入口加载这项服务。[响应式服务](../../packages/client/ui-responsive/README.zh.md) · [桌面引导回归](../../packages/client/ui-settings-account/tests/desktop-onboarding-entry.client.spec.tsx)

Web 客户端已挂载动作卡片和插件推荐的 Remote 接口。右侧栏的桌面、390 px 和 767 px 用例通过，启动时三个插件均完成激活。[右侧栏浏览器用例](../../apps/web/tests/sidebar-right.e2e.ts)

插件设置、插件清单、实验性 macOS CUA 和 Python PTC 运行时这四个既有包已按清单名称映射到各自的源码入口。重新生成配置会保留这些映射，可用 `pnpm run verify-tsconfig-paths` 复验。[别名配置](../../tsconfig.base.json) · [别名检查](../../scripts/gen-tsconfig-paths.ts)

以下对照使用上游 `dsh-v0.2.3-alpha.3`（`841f76d3c5`）和本地候选。定时任务页保留原面板和手动创建流程，并接入上游推荐。草稿历史召回已单独合入 `main@a113838b0c`。

| 项目 | 当前用户能做什么，还缺什么 | 代码或复验入口 |
|---|---|---|
| 压缩摘要 | 点击时可读取当前历史页之外、由检查点引用的摘要，并在原位置展开。浏览器验收确认请求到达 Host，较早消息保持在当前窗口之外。缺少摘要正文和序号的旧记录仍无法展开 | [浏览器回归](../../apps/web/tests/seeded-history.e2e.ts) |
| 草稿及引用 | 空输入框支持用上下方向键浏览当前会话已加载的用户提示词，逐步撤销；已输入文本和待发送附件会保留。引用文本会检查会话状态与输入框阻止条件。待发送附件通过独立的 `draft` 引用在同页切换会话时保留。最后一个带连接的引用释放后，历史事件流关闭。刷新页面会提示重新添加附件 | `packages/client/ui-conversation/src/client/input/facade.ts`、`packages/client/ui-conversation/tests/composer-history.client.spec.ts`、`apps/web/tests/composer-history.e2e.ts`、[附件保留回归](../../apps/web/tests/composer-draft-retention.e2e.ts) |
| 输入栏扩展类型 | `ComposerBarProps<keyof typeof children>` 按扩展声明约束可渲染的槽位，默认保留 DSHU 的九个旧槽位。内置输入栏的类型和运行时注册共用同一张声明表 | [编译与注册回归](../../packages/client/ui-conversation/tests/composer-bar-props.client.spec.ts) |
| 聊天文件预览 | 文件菜单和预览共用当前工作目录解析。Windows 浏览器回放的 4 项用例全部通过，覆盖同名文件、刷新恢复、行号跳转及文件缺失提示 | [文件预览回放](../../apps/web/tests/markdown-file-links.e2e.ts) |
| 动作卡片与插件推荐 | 两项 Windows 浏览器回放通过，包括打开插件详情、关闭卡片、刷新恢复、下一轮反馈与落盘比对。个性化页面回放还验证未注册的示例卡片只有「暂不处理」，原卡片的操作不受示例卡片影响 | [插件推荐回放](../../apps/web/tests/plugin-recommendations.e2e.ts) · [个性化页面回放](../../apps/web/tests/creation-recommendations.e2e.ts) |
| 跨会话消息 | 已恢复 Web 回放，覆盖跨目录冷启动、发送者归属、归档会话与子会话拒收。Windows 回放通过，分别比对发送与接收会话的落盘输出 | [跨会话回放](../../apps/web/tests/session-send-message.snapshot.ts) |
| 工作目录联动 | Windows 的 Headless 回放验证了两次目录切换及返回根目录。文件读取与 PowerShell 读到对应目录的同名文件，写入只落在指定目录。回放比对最终工作区及落盘事件 | [工作目录回放](../../snapshots/session/working-directory-tool-consumers/snapshot.yml) |
| 全仓会话快照 | 目录归属、提示词与工具定义归档、历史格式覆盖三项检查通过。已清理退役 Python PTC 和原工作目录场景遗留的孤立输出 | [快照目录检查](../../scripts/session-snapshot-corpus.corpus.ts) |
| 重试行与额度提示 | 重试行可展开查看延迟和错误信息，对应用例通过。额度提示的实时发布、保持、关闭和卸载等 7 项测试全部通过。与上游各状态的视觉一致性仍待核对 | `packages/client/ui-chat/tests/chat-branch-tails.client.spec.tsx`、`tests/quota-notice.client.spec.tsx` |
| 连接器账号 | Host 注册服务和客户端页面均已存在，6 项 Host 用例及 16 项组件用例通过。本轮使用测试账号服务，真实连接器登录链路仍待验收 | `packages/client/ui-connector-account/tests/registry.host.spec.ts`、`tests/components.client.spec.tsx` |
| 定时任务推荐 | 已接入八项推荐、原有插图和八种界面语言。空的启用及全部视图显示推荐。选中会把本地化请求追加到会话草稿，用户可继续编辑。分支和工作树模板只汇总状态 | [推荐回归](../../apps/web/tests/schedule-recommendations.e2e.ts) |

## 五、已知限制（要写进发布说明）

- 服务商侧直接以 `CONTENT_REFUSED` 结算的轮次不会重试——该事件在产生回答前就结束该轮，本版没有接缝能重开它。

## 六、复现方式

```powershell
# 版本与 pin
Get-Content product.json
Get-ChildItem kernel

# 重建内核源码和构建主线
node scripts/prepare-kernel-candidate.mjs
pnpm run build

# 运行时基线
npx vitest run packages/client/ui-chat
npx vitest run packages/client/ui-conversation

# 条目 3 的分窗常量
Select-String -Path packages/guard/refusal-retry/src/classify.ts -Pattern 'HEAD_CHARS|TAIL_CHARS|PARTIAL'
```

## 本地 Windows 安装包

本地 `2026.12.02.0` Windows x64 未签名安装包通过 Windows 沙盒试装和启动。试装包的 SHA-256 为 `7db79e23e80936347c3bfcbd82d90c9062a1f0c7d2b1fb31f548610e1a86120c`。发行资产随当前源码构建和验收。GitHub 最新正式发行版仍为 [`v2026.11.29.0`](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.11.29.0)。

## 2026-12-06 发布状态

`v2026.12.05.0` 已作为 Latest 发布，四个平台齐备：Windows x64、macOS arm64（DMG + 更新 ZIP）、Linux x64（DEB + RPM）、Linux arm64（DEB）。资产名统一为 `DSHU-<版本>-<平台>-<架构>`，说明正文带 `dshu-installers-v1` 校验表，四个 `latest*.yml` 指向同名资产。

发布后修掉一个随包缺陷：`dsh-session-query-sqlite`、`dsh-uncensored-armor`、`dsh-refusal-retry` 在干净构建下不产出 `lib/`，宿主启动后 `sessionController` 不可用（issue #41）。修复提交 `8fafde2486`，macOS 与 Linux 三个包已重建并同名替换资产，版本号未变。打包流程新增 `runtime:declared-entries` 校验。真机自动验收清单见 [2026-12-06-real-usage-acceptance.md](2026-12-06-real-usage-acceptance.md)。