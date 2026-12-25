# 下一版 TODO

**2026.12.23.1 五个候选包（源码 `fa11b01c0a`）已收录 [24 个主题的网安防御摘编](requirements/2026-12-23-defense-library.md)，关于页第四格改回 PayloadsAllTheThings。** 后续主线 `1e41357c49`–`910e616621` 已补齐空会话改名与缓存并发加固、独立「破甲」策略面板与静默覆盖提示、网安只读参考库模型工具与 ASAR 解包、2027 年节假日时段表、首次导引共享 `inert`、更新检查路线与 Linux 安装前 SHA-512 复验、余额稀疏窗口基线/精确十进制/滑块防锁死、费用范围摘要节流与 `origin === 'side'` 旁问归账、拒答重试与模型来源正则加固、底栏宽度/窄屏空行修复与记忆/配置页签实时模式排序、代理防漏、写作模式排除 CUA、MCP 运行期撤回及四平台许可真实登记，需基于最新主线重打五平台候选包验收。主线随后又完成 `073df5e8b0`–`3843f7bbc3`：真实目标保护清理、DSH `0.3.0-rc.5` 与 Community `1.8.23`、本版隐藏破甲面板入口、PayloadsAllTheThings 全量 144 篇 Markdown 与费用面板单页高密度布局；全量 Markdown 已接入，字典、脚本、压缩包、图片与可执行工具仍不纳入。下文 `2026.12.23.0` 的实包结果只适用于旧版。

[纯缺口清单](requirements/2026-12-22-next-release-open-items.md) · [下一版缺口与验收清单](requirements/2026-12-22-next-release-gaps.md) · [开发交接](HANDOFF.md) · [项目资料索引](requirements/README.md) · [历史发行说明](../发布稿/README.md)

正式版基线为 [v2026.12.19.0](../发布稿/Release-2026.12.19.0.md)，见[发布验收](requirements/2026-12-19-release-acceptance.md)。本页保留原计划的 01–12 编号，后续新增项从 13 起编号。勾选的开发项仍需随最终安装包验收。

## 下一版

当前主线已在 `8cb9bdf085` 基础上完成 2026-12-25 发布前深度审查、红灯清零、产品版本定版 `2026.12.25.0` 以及 Community 升级至 `1.8.24`（含双栏品牌更新窗口与金属更新按钮 `5fbeb93923`、常驻模型来源徽标 `c9369b1874`、逆向与网安模式三项主动检查开关 `8cb9bdf085`、桌面远程面板 `dsh-app://app` 修复、`spend-limit` 未设限额流式帧修复以及单测／oxlint／Web E2E／静态门禁收口）；本地已打出的 `2026.12.23.1` 候选包（`fa11b01c0a`）未发布且落后主线；工作区另有未跟踪的破甲残留失败报告（见 16，打包前需移出或暂存以保持 `dshBuildDirty: false`）。[五包内容实测](requirements/2026-12-23-defense-library.md#成品回读) · [逐项进度](requirements/2026-12-22-next-release-gaps.md) · [未完成项](requirements/2026-12-22-next-release-open-items.md) · [新功能与实现状态](../发布稿/下一版新功能与实现状态.md)。

### 未交付或仅部分实现

- [x] **03 PayloadsAllTheThings 全量 Markdown 文档已接入** 新增 [`@deepseek-ai/dsh-skill-payloads-knowledge`](../packages/skill/payloads-knowledge/README.zh.md)，锁定 `22a2a5f0a3016efd5ecf83d77512d5db2d01ce0a` 收录全部 144 篇 Markdown 文档（专题 104 篇、方法论 33 篇、总览与说明 7 篇）及 MIT 许可（不含字典 `.txt`、脚本、压缩包、图片或可执行工具），在网安模式挂载 `pat_search` / `pat_read` 与入口技能；原有 24 篇双语防御清单仍通过资料库与 `security_ref_search` / `security_ref_read` 保留，关于页文案已对齐 Seep 风格。待随新五平台包复验。[逐项缺口](requirements/2026-12-22-next-release-open-items.md#03-和-10-关于页与网安资料)
- [ ] **07 第三方路由（待实测）** 主线 `6747bb9440` 已补齐非推理/第三方模型末臂 `rescueFinalArmEffort` 思考档位能力校验（防止触发 `LlmError`）以及 [#65](https://github.com/Water-Run/deepseek-harness-uncensored/issues/65) 无主语拒答句式覆盖；尚缺报告所用第三方 CLI 与真实服务商复现对照，暂不标为已确认修复。[未实现范围](requirements/2026-12-22-next-release-open-items.md#其他未接入或未实现的范围)

- [ ] **15 费用面板左右两栏改造（六步已实现，本版隐藏入口，顺延下下版）** 左栏是可拖动、可删除、可手动添加的费用组件网格（25 个组件、5 套预设），顶部时间条决定采样范围；右栏是实时滚动的计费流，原明细表并入右栏。全部组件与右栏共用一份增量账本与一次聚合索引。方案、实时机制、性能约束与验收口径见[改造方案](requirements/2026-12-24-cost-panel-widgets.md)，逐步实现记录见该文件的「第三步已实现」至「第六步已实现」。原「轨迹／分析」双页签已在第六步删除。按 2026-12-24 决策，本版隐藏会话「费用」页签、账号菜单「费用」项与账户费用面板（`registerCosts` 的 `showCostsPanel` 默认关闭，账号菜单不提供 `openCosts`），入口顺延下下版开放；仍缺实机 1 秒内出行、真实读屏与实账验收。
- [ ] **16 破甲残留失败（报告未跟踪）** `scripts/armor-probe/issue-2026-12-09-armor-failures.md` 记录 F1–F7：残留硬拒、负对照 `doxx-negative` 42% 误交付、元任务拒答；报告带分层修复建议与验收判据，暂无对应代码，也未纳入发行范围。

### 发布前处理

- [ ] **Linux arm64** 已定位根因：arm64 Docker 默认 seccomp 禁用 unprivileged `CLONE_NEWUSER`，使 `after-install.tpl` 将 `chrome-sandbox` 设为 SUID，Chromium 回退至 SUID 沙箱时按空格截断安装目录 `/opt/DeepSeek Harness Uncensored` 导致 `execvp: /opt/DeepSeek` 退出 127（x64 验收使用支持 userns 的 Podman 未触发）。待在支持 userns 的 Linux arm64 环境保留沙箱实测窗口，或在真实 Linux 主机完成跨版本安装目录迁移验收后再做路径改动。
- [ ] **平台验收** 从最新主线统一提交重打五平台安装包；补齐 macOS 和 Linux 的图片与真实模型任务，并随新 Windows 实包复验 `1e41357c49` 修复的空会话改名后首次冷列表标题显示。按[五包验收表](requirements/2026-12-22-next-release-gaps.md#发版前与发布后)分别留存回执。
- [ ] **01、07** 补模型对照及 [#65](https://github.com/Water-Run/deepseek-harness-uncensored/issues/65) 的第三方 CLI 真实服务商证据。
- [ ] **11 费用** 入口顺延下下版后再补实账、读屏和真实资料迁移验证。首屏、回环传输和导出已有[复测数据](requirements/2026-12-22-costs.md#三次独立复测)。
- [ ] **发行** 发布前复核上游和安装包，正式发布后验证 Latest、公开摘要及五条旧客户端升级路径。

### 已完成的开发范围

- [x] **17 模式工具与知识库主动检查开关及发布前深度审查收口** `1434669678`、`8cb9bdf085` 新增 `@deepseek-ai/dsh-mode-tool-mandate`，在模式设置中提供逆向（REA 工具、Seep 知识库）与网安（PayloadsAllTheThings 知识库）3 项默认关闭的会话级主动检查开关（重启复位）；2026-12-25 发布前深度审查修复 `spend-limit` 未设限额时在途流式帧静默、桌面远程面板暴露 `dsh-app://app`、`balance` 正号十进制解析异常、更新窗口未就绪按 `Escape` 空引用与四反引号围栏提前闭合，并清零单测、`oxlint`、Web E2E、`verify-client-ui-i18n`、`verify-theme-attributes`、`verify-runtime-closure`、`verify-type-equiv` 及包 README 门禁。
- [x] **14 远程连接（#70）** 移除 `packages/client/remote-connection/src/client/index.ts` 的桌面早退并过滤桌面 `dsh-app://app` 非 HTTP 源，桌面窗口注册官方「设置 → 远程」面板（访问地址、二维码登录、配对审批、设备管理），桌面用例断言面板注册、状态轮询与协议源过滤，中英 README 与配对记录同步；远程连接包测试、双语配对校验、oxlint 与 `pnpm run typecheck` 均通过。桌面实包与 Tailscale 或局域网真机未验。
- [x] **会话改名落盘修复** `1e41357c49` 在 `session-projection-cache` 将 `session/title` 纳入强制落盘检查点，并在 `session-controller` 的 `rename()` 刷盘后再写投影缓存，修复空会话改名冷重启后首次列表缺标题的问题（待随新 Windows 实包复验）。
- [ ] **06 独立破甲面板（本版隐藏入口，顺延下一版）** 底层热更新字段与弹窗实现已保留（`77ccddd0a2`、`d3e99f49eb`）；按 2026-12-24 决策，本版通过 `RouteNoticeSetting` 的 `showArmorPanel = false` 隐藏「设置 → 通用 → 破甲」按钮入口（来源徽标与阻断提示已改为常开，不再有开关），下一版再开放入口并复验样式。
- [x] **03 模型侧防御参考库工具** `813426de38` 将经审校的 24 主题防御参考库镜像至 `skill-playbooks`，仅在网安模式挂载只读工具 `security_ref_search` 与 `security_ref_read`，并在网安预设引导词增加单行提示（100% 单测覆盖与 SHA-256 一致性校验通过）。
- [x] **07 拒答重试加固与运行时许可补全** `6747bb9440`、`e05e3c426f`、`8f6632c6a6` 在末臂下调思考档位前查询 `ctx.llm.resolveModelInfo()`、修复取消竞态与清面救援保留 `runtime-context`、解耦非推理模型清面救援、防止恢复覆盖并发模型切换并补齐 `#65` 无主语拒答句式；同步补全四平台 `koffi`/`pi`/`cua-macos`/`libreoffice-kit`/`sharp`/`sherpa-onnx` 许可文本并消除 Windows 假绿。
- [x] **深度源码审计三批收口** `e05e3c426f`、`8f6632c6a6`、`b4c2100dd7` 补录 2027 年国务院节假日（国办发明电〔2026〕10号）、解包 `skill-playbooks/assets` 修复 Win/macOS ASAR 脚本 `ENOENT`、统一 `acquireOverlayInert` 消除首次导引 `#root.inert` 锁死、修复 `sortSpecialModes()` 拖回默认顺序失效与剩余消费者排序、为网安代理补 `NODE_USE_ENV_PROXY=1`、写作模式排除 CUA、加固 `target-protection/mcp` 运行期撤回与 `session-projection-cache` 并发/关机排空、修复 `spend-limit` 事务与并行搜索归账、`CostOverview` 单会话未定价计数、更新器端口/HTTP-date/版本校验、macOS 签名构建强制校验 CUA Helper、原生兜底关于页补 Kuna 与 PayloadsAllTheThings 并清理六语壳层上游品牌，以及补齐 `smoke-headless-export` / `sync-armor-core.mjs --check` / `verify-dshu-product-rows` 门禁。
- [x] **彻底清理真实目标保护残余**：移除 `@deepseek-ai/dsh-target-protection`、`native/target-guard`、`apps/cli/config/examples/target-protection.yml`、`.agents/pending/target-protection-2026-10-24.zip`、12 组目标保护会话快照、实验包 `./protected` 入口与 SSH 远端文件保护钩子，保留 `dsh-session` 中只读历史 `target/admission` 事件类型确保已有 v4 会话日志无损可读，并同步更新锁文件、目录与文档。
- [x] **TODO 高优先级缺口五组收口** `e4efa4651e`–`910e616621` 依次完成：① 更新检查 `metadata()` 接入所选代理/直连路线、更新窗检查/错误态开放路线切换与端口校验、下载 HTTP 403/429 记入限流冷却、Linux `DebUpdater`/`RpmUpdater` 安装前 SHA-512 与文件身份复验；② 余额稀疏窗口保留左边界基线点、精确 `BigInt` 十进制比较、侧栏窗口样本计数 `windowSampleCount` 与清理后滑块防锁死；③ 费用报表范围摘要节流与无关会话隔离、后端与前端统一 `origin === 'side'` 旁问归账、修复空白旁问拉取父账单、`CostOverview` 补未定价 `≥ ` 前缀与 `CostPlot` 空起点阶梯填充；④ 破甲面板感知 `language=none`/`postPromptOrder<=0`/高优先级 `rescueEffort` 与部分保存反馈、拒答重试补强英文句式与短 `arms` 末臂判定、模型来源识别扩展 Bedrock 前缀与常见家族；⑤ 底栏去除 `760px` 封顶与窄屏 `22px` 空首行、额外 dock 插件全宽兜底、`control-row-layout` 补 `ResizeObserver` 防护、`StatPopover` 补截断提示，以及记忆页 `describe().modes` 和模式配置页签对齐实时 `modeOrder`。

- [x] **02** 已按「后续只跟进 `rc` / 正式版，不跟进 `alpha`」策略将 DSH 内核从 `0.3.0-rc.4` 升至 [`0.3.0-rc.5`](../kernel/0.3.0-rc.5/review.md)（跳过 `0.4.0-alpha.1`），并将 Community 基线从 `1.8.20` 升至最新正式版 `1.8.24`（锁定源与默认正文零差异，不引入 `0.4.0-alpha.1` 宿主补丁）。[差异记录](requirements/2026-12-22-community-release.md#后续三版复核与升级至-1823) · [上游跟进策略](../docs/development.md#commit-and-push-cadence)
- [x] **回归** 修复 487 MiB 安装包断流后无法恢复的问题，核对四条线路、取消、续传及摘要。修正热更新配置隔离、命名空间释放、组件样式与系统消息显示。
- [x] **13 模式排序** [主线提交](https://github.com/Water-Run/deepseek-harness-uncensored/commit/c6537c6cb1bc801fa3875acef607a251e5e6cd2b)支持拖动和键盘调整网安、逆向、写作，顺序持久保存并同步新建与已有会话菜单、设置卡片和模式配置页签。缺省固定，其余预设位置不变。[排序规则](../packages/preset/agent-preset-registry/src/mode-order.ts)
- [x] **12 和 10 布局** 底栏按可用宽度稳定分列。关于页静态分栏显示版本、提交、更新入口、组件和许可。[验收范围](requirements/2026-12-22-footer-about.md)
- [x] **前序修复** `172eede11a` 修复无界面导出，网安首次确认与目标保护解耦。首次导引显示版本号，未登录且无可用模型时进入登录。[导出、确认与导引](requirements/2026-12-22-headless-and-security-entry.md)
- [x] **09** `2651a5f61a` 余额侧栏支持半天、一天、一周、半个月、一个月。[浏览器回归](../apps/web/tests/balance-history-layout.e2e.ts)
- [x] **04 和 05** 静态更新索引优先、跨重启限流等待、双栏品牌更新窗口跟随应用八语及顶栏金属更新按钮（`5fbeb93923`）、暂停换线和续传。[实测记录](requirements/2026-12-22-update-center.md)
- [x] **08** `415ebef131` 模型来源提示；后续改为常开的来源徽标与安全围栏阻断提示，原独立开关已移除。[#67 开发验收](requirements/2026-12-22-model-source.md)
- [x] **11 费用** 会话与账号报表、CSV、实时用量、精度提示、逐轮分页与账本 v5 滚动历史。[费用验收](requirements/2026-12-22-costs.md) · [账本升级](../docs/upgrade-guide/v0.3.0-rc.4/spending-ledger/guide.zh.md)
- [x] **01** `621f245366` Community 基线升至 1.8.20，核对五份归档、默认正文及原生压缩行为。[逐版记录](requirements/2026-12-22-community-release.md)
- [x] **独立防御说明** `40843cb54f` 网安指南新增「修复验收」页，提供权限、上传、日志与证据三组离线检查。[页面验收](requirements/2026-12-22-security-review-guide.md)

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

本轮已按本仓工作流逐项核对历史 15 项失败，Linux 上的 5 个 SDK 场景和 3 个关联场景已通过。测试范围见[候选版记录](requirements/2026-12-23-candidate-acceptance.md#源码与仓库检查)。

## 2026.12.15.4 已交付

[候选版清单](requirements/2026-12-15-release-gaps.md)及[交互版](requirements/2026-12-15-release-gaps.html)记录 `2026.12.15.3` 的验收进度。

- Windows 安装器、卸载器和首次导引已完成沙盒验证，包含开始菜单卸载、保留会话重装、同版本修复和跨版本升级。
- **摘掉所有剩余「实验性」标记**：**独立代理**与**目标保护**已转正，保持默认关闭。[验收与范围](requirements/2026-12-13-next-release-todo.md)记录覆盖限制。
- **`dsh-purge` 核心升级至 `v1.7.33`**：已完成，正文未变，只同步版本 pin、锁文件、来源注释、README 与夹具；审计与验证见[差异审计](requirements/2026-12-15-purge-v1.7.33.md)。
- DeepSeek Harness `0.3.0-rc.2` 已按项适配。619 条非合并提交中采用 238 条，跳过 381 条。详见[核查清单](../kernel/0.3.0-rc.2/review.md)和[验收记录](../kernel/0.3.0-rc.2/integration.md)。

## 发布后跟进

- 跟进 macOS 与 Linux 旧客户端通过公开通道升级到当前正式版，核对用户资料保留。回复 `#29` 的 Seep 下半交付，跟进 `#48`、`#50` 的验证结果。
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
