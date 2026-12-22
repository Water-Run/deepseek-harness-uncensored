# 下一版 TODO

当前正式版为 [v2026.12.19.0](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.19.0)。查看[发行说明](../发布稿/Release-2026.12.19.0.md)和[发布验收](requirements/2026-12-19-release-acceptance.md)。

[开发交接](HANDOFF.md) · [项目资料索引](requirements/README.md) · [历史发行说明](../发布稿/README.md)

## 下一版

### 修复与上游跟进

- [x] 修复 Electron 44.11.5 下 `export-headless` 复制 `app.asar/dsh` 报 `ENOENT`，归档和外部运行时中的链接均导出为实体。[五平台实包回归](requirements/2026-12-22-headless-and-security-entry.md)已通过。
- [ ] 升级 dsh-purge Community 至 `v1.8.20`：2026-12-22 核对，上游在 `v1.8.16` 之后发布了 v1.8.17–v1.8.20，最新 `v1.8.20`（提交 `f2d3df3b`，2026-12-21）；当前基线 v1.8.16（提交 `bdc07b0f`）未变。按[版本跟进流程](requirements/dsh-purge-release-review.md)逐版核对发布说明、默认正文摘要与重试策略变化，升级 `product.json`、`packages/context/uncensored-armor/armor-core.lock.json`、夹具与验收记录。
- [ ] 跟进上游内核、REA 与社区反馈：2026-12-22 核对，DSH 内核最新标签仍为 `0.3.0-rc.4`，`master` 已超出 258 个未打标签的提交，等新标签发布后按[内核适配流程](../kernel/README.md)逐条取舍；REA 仍为 `7.2.0`（提交 `b945c9c8`），无新版本；继续收集三个上游的社区反馈。

### 网安模式

- [x] 网安首次确认、设置、使用说明不再引用目标保护。保留独立代理和已有受控配置，按需加载所有者设置。见[回归记录](requirements/2026-12-22-headless-and-security-entry.md)和[升级说明](../docs/upgrade-guide/v0.3.0-rc.4/security-entry/guide.zh.md)。
- [ ] **网安模式引入 [PayloadsAllTheThings](https://github.com/swisskyrepo/PayloadsAllTheThings)**：作为随包参考知识层接入网安预设，沿用 `packages/skill/seep-knowledge` 的版本锁定、摘要校验、检索与分段阅读及入口技能方式，新增同步脚本与 `packages/bundle/web-app/presets/security.patch.yml` 挂载，强化网安模式主动检索 payload／绕过技巧的引导。当前核对到上游 `master` 提交 `22a2a5f0a3016efd5ecf83d77512d5db2d01ce0a`（2026-12-18，MIT），实施时固定提交并纳入来源/许可/About 元数据、篇数统计、随包完整性与实包验收；只收入文本与载荷参考，不内嵌上游脚本或外部工具链。

### 自动更新

- [ ] **自动更新鲁棒性优化（含 [#66](https://github.com/Water-Run/deepseek-harness-uncensored/issues/66)）**：复盘 `apps/desktop/src/updates/github-release.ts` 的 GitHub REST `releases/latest` 优先路径及静态 feed 回退、`apps/desktop/src/update-coordinator.ts`／`update-schedule.ts` 的检查与下载状态机；降低对 GitHub API 配额的依赖（优先静态更新索引，必要时采用可配置镜像／CDN、条件请求与缓存），为 403/429 限流、超时、断流及重定向异常提供有界重试、退避与清晰可恢复的状态，避免重复并发检查、下载卡死或误报无更新。针对 #66 中国内直连 GitHub 下载 487MB 全量包极慢且无法取消、无法切换线路的问题：下载支持取消／暂停／重新开始，取消后重新下载遵循当前系统代理或新选线路，显示实时速度与剩余时间，评估差分更新（blockmap）与自定义镜像／代理；逐项核对 Windows、macOS 与 Linux x64 DEB／RPM、Linux arm64 DEB 的索引、校验、下载和从旧版实装升级。
- [ ] **独立更新弹窗与提示体验**：新增独立的更新弹窗／窗口，清晰展示新版本号、更新内容与发行说明、安装包大小、下载进度、实时速度与剩余时间、校验／就绪／失败状态及取消、暂停、重试、安装重启等操作；配套更新状态的 SVG 图标动画（检查、下载、校验、完成、失败，尊重减少动态效果设置），保证弹窗可关闭且不阻塞主窗口、后台下载状态可恢复，并覆盖 Windows、macOS、Linux、深浅主题、八种语言和窄屏布局。实现前先核对与 `apps/desktop/src/` 现有 `update-window.ts`、`update-dialog.ts`、`update-overlay.ts`、`update-presentation.ts` 的关系，确定改造还是替换。

### 破甲与模型提示

- [ ] **新增「破甲」面板**：新增独立的「破甲」面板入口；面板内容、配置项与展示方式待用户整理后补充。
- [ ] **优化破甲效果并复验 [#65](https://github.com/Water-Run/deepseek-harness-uncensored/issues/65)**：复测第三方 `commandcode` provider（`deepseek/deepseek-v4.1-flash-fast`、`protocol: cli`、高推理强度）在破甲提示词与拒答重试均已注入后仍拒答的案例，核对破甲正文注入与顺序、模型可见性、拒答分类及四臂重试／末臂救援在该路由是否实际生效。在 2026.12.19.0 对齐 dsh-purge 1.8.16 的基础上继续增强破甲正文与重试策略，补跨 provider 的探针、真实会话回归和抽样报告；模型侧拒绝与 DSHU 未生效要分开记录。
- [ ] **模型检查与非官方／非 DeepSeek 模型提示（含 [#67](https://github.com/Water-Run/deepseek-harness-uncensored/issues/67)）**：在会话开始、切换模型或切换 provider 时检查模型与来源：对非官方渠道给出「非官方」提示，对非 DeepSeek 模型给出明确提示，并在识别到 Claude、GPT 等模型时直接说明破甲提示词与拒答重试面向 DeepSeek，不要期待能对 Claude、GPT 等破甲（结合联网搜索核对模型归属、官方安全策略与公开事实，避免错误承诺）；同时在设置中提供独立的提示开关，允许用户关闭这类提示，并补模型识别、文案与开关持久化测试。

### 界面、余额与费用

- [x] 首次导引在标语下显示 DSHU 版本号。未登录且缺少模型凭据时显示「登录」，可选择账号或 API Key。已登录或已有可用模型时保留「开始」。
- [ ] **余额侧栏曲线范围增加「半天」「半个月」**：将一天／一周／一月扩展为半天、一天、一周、半个月、一个月，即 12 小时、1、7、15、30 天；同步 `packages/credentials/balance` 的 `BalanceSidebarRange` 类型、配置 schema、按天过滤逻辑（支持 0.5／15 天）、`ui-settings-account` 的 `BalanceView` 下拉与本地化，并补范围截断、采样展示与切换回归。
- [ ] **关于页新布局**：`ui-settings-account` 的 `AboutDialog` 已堆叠产品身份、版本、更新检查、构建提交、dsh-purge、REA、Seep 与许可证内容，需重做信息架构与视觉层级，可采用分区／卡片或标签式布局，突出产品版本与更新状态，将构建和依赖元数据分组或折叠；同步处理长哈希与窄屏换行、间距对齐、深浅主题、键盘与读屏可访问性及本地化。
- [ ] **新增「费用」布局并提升额度采样与对话消耗精度**：提供两个界面。会话内的「费用」页签与「对话」「轨迹」并列，沿用 `ui-trajectory` 的 `conversation.view` 注册，实时展示本对话的消耗；账户级「费用」页面提供跨会话汇总与历史回看。计费规则沿用现有做法：旁问对话（含已清理的旁问历史）计入其父会话的账单，独立分叉不计继承自父会话的前缀，未定价请求与未知费率明确标注。
  - **核心指标**：本对话累计费用（有未定价请求时带「≥」）、请求数与未定价请求数、本对话占总消耗的比例、当前额度窗口占用；流式输出中随 `session-cost` 资源与 `sessionSpendRevision` 实时刷新，并保留上一次读数，避免回到占位。
  - **总消耗占比环图**：中心显示本对话在所选时间范围内总消耗中的占比，扇区为本对话、其他对话和未定价部分；时间范围可选今天、近 7 天、近 30 天和全部；环图下方是对账条，展示余额采样推算的消费与各对话费用合计，差额标为采样误差或非本产品消耗。
  - **累计费用曲线**：`points` 的阶梯面积图，实时追加最新请求，可拖动选择时间范围，可叠加其他对话做对比。
  - **分时费用柱状图**：按小时或按天分桶，随会话跨度自适应，按请求类别堆叠：回答、重试、标题生成、上下文压缩、输入预测、记忆提炼。
  - **费用构成**：按输入、缓存读取、缓存写入、输出、联网搜索拆分的堆叠柱或环图，并按 provider／模型分组。
  - **逐轮费用**：按轮次的柱状图，对齐每轮的 token、缓存命中率和耗时。
  - **Token 与缓存命中**：每请求 token 的堆叠柱（输入／缓存读取／输出）叠加缓存命中率折线的双轴图。
  - **上下文压力与单价**：上下文 token 与每请求费用的双线图，标出压缩发生点，反映上下文增长对费用的影响。
  - **实时速率**：流式输出中的 tok/s 与每分钟费用。
  - **跨会话汇总**（账户级页面）：各对话费用排行（点击进入对话）、按天堆叠的跨会话费用时间线（可叠加余额曲线，范围复用余额侧栏的 12 小时／1／7／15／30 天）、按 provider／模型的费用分布、六个滚动限额窗口的占用与历史。
  - **逐请求明细表**：每次模型调用一行，含时间、轮次／步数、请求类别、provider／模型、输入／缓存读取／缓存写入／输出 token、费用及分项、首 token 延迟与耗时；支持排序、筛选、分页和 CSV 导出。
  - **数据层**：`sessionSpendUsage` 内部已按请求逐条结算，但 RPC 只返回总额、请求数和最多 240 个点的累计曲线，需增加带轮次／步数、类别、路由、token 与费用分项的逐请求明细，总额仍覆盖全部请求；逐轮／逐步归因可参考实验包 `client-ui-stats` 的折叠逻辑，默认产品未挂载它。`usageCost` 只返回合计，需补分项。`SpendLedger` 条目只有 `id`、`owner`、`pid`、`time`、`reserved`、`cost`、`state`，没有会话归属，跨会话分母需要新增按会话持久化的费用汇总，并按[类型确认流程](../docs/cookbook/reviewing-persistence-type-changes.md)登记。标题生成（`session/title-llm-request`）与上下文压缩摘要（`compaction/summary`）目前不在结算之列，需补结算。`DEFAULT_RATES` 只覆盖官方 Flash 模型，其他路由保持未定价标注。同步改进余额与消费采样及持久化。
  - **图表实现**：客户端没有通用图表库，现有 `BalanceHistory` 是手写 SVG 的小尺寸曲线（`balance-chart.ts` 负责几何与降采样）；环图、堆叠柱、双轴图等是引入维护中的图表库还是扩展现有 SVG 组件，按依赖方针评估后定。
  - **回归**：历史刷新、费率变更、旁问归属、分叉统计、流式输出下的页面稳定，以及深浅主题、八种语言、窄屏、键盘与读屏；补录制会话快照与浏览器渲染回归。
- [ ] **全局样式细节打磨，优先消除底部统计条闪烁与跳动**：审查对话底部状态条（轮次／步数、tok/s、总 token 与缓存命中、本对话费用、额度限制、上下文占比等，对应 `ui-chat` 的 `StatsPills` 与 `ui-settings-account` 的 `SessionSpending`）在流式输出、刷新、切换会话／模式与重连时的重挂载、占位和宽度变化；保持各指标槽位与布局稳定，避免图标和指标来去、闪烁、抖动，并统一各页面间距、对齐、截断、悬浮／聚焦态、深浅主题、八种语言和窄屏细节，补 GUI 与浏览器渲染回归。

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

- [ ] 核对上游 GitHub 审批和 Issue 策略测试在本仓的适用范围。15 项失败涉及缺失的 `issue-policy.yml`、`issue-lifecycle.yml` 及旧发布机器人接口。调整前先核实工作流触发条件和权限。
- [ ] 跟进 5 项在上版和本版均失败的 SDK 快照。

## 2026.12.15.4 已交付

[候选版清单](requirements/2026-12-15-release-gaps.md)及[交互版](requirements/2026-12-15-release-gaps.html)记录 `2026.12.15.3` 的验收进度。

- Windows 安装器、卸载器和首次导引已完成沙盒验证，包含开始菜单卸载、保留会话重装、同版本修复和跨版本升级。
- **摘掉所有剩余「实验性」标记**：**独立代理**与**目标保护**已转正，保持默认关闭。[验收与范围](requirements/2026-12-13-next-release-todo.md)记录覆盖限制。
- **`dsh-purge` 核心升级至 `v1.7.33`**：已完成，正文未变，只同步版本 pin、锁文件、来源注释、README 与夹具；审计与验证见[差异审计](requirements/2026-12-15-purge-v1.7.33.md)。
- DeepSeek Harness `0.3.0-rc.2` 已按项适配。619 条非合并提交中采用 238 条，跳过 381 条。详见[核查清单](../kernel/0.3.0-rc.2/review.md)和[验收记录](../kernel/0.3.0-rc.2/integration.md)。

## 发布后跟进

- 跟进 macOS 与 Linux 旧客户端通过公开通道升级到当前正式版，核对用户资料保留。回复 `#29` 的 Seep 下半交付，跟进 `#48`、`#50` 的验证结果。
- 评估 Windows 自定义长安装路径下 Git 的目录长度限制。默认安装路径已通过实际快照和文件差异检查。其他暂缓项见[下一版台账第六节](requirements/2026-12-13-next-release-todo.md#六范围外本版不承诺)与[上版台账第十三节](requirements/2026-12-08-next-release-todo.md#十三范围外本版不做防止被当成已交付)。

## 长期项

长期项不随单版关闭，也不阻塞本版发布；状态以实际执行与验收记录为准。

### 进行中（8 项）

- [ ] **真实目标保护**（09.01–09.11、05.06、10.05）：默认关闭。`web-app` 常驻所有者设置入口，确认后切换受控服务。Inspector 可选入口随包，Cua Driver 独立归档准入已验收，桌面包不分发该提供方。Windows 本地文件与 SQLite 规则、审计、文件监听与规则撤销已通过独立 Host 冷重启与实包验证；SSH 映射、PostgreSQL/MySQL 中央关联与未知路径拒绝已交付。远端执行、远端数据库重启、入站、部署、其他协议、物理身份与实体服务器验收继续保留。[本地冷重启](requirements/2026-11-18-protection-cold-restart.md) · [数据库关联](requirements/2026-11-17-database-resource-bindings.md) · [执行层](requirements/2026-11-02-native-execution.md)
- [ ] **网安特化与独立代理**（10.01–10.08）：正式 npm 四包的安装与注册、Codex 移除回装与不兼容恢复已验收；流量筛选、详情、清理与连接重置竞态已修复，详情与 JSON 导出保留留存记录原文及截断标记，正式插件更高版本升级通过。侧栏代理和目标保护开关已验收，其他协议与外部插件仍按实际覆盖范围跟进。[流量查看与导出](requirements/2026-11-18-proxy-traffic-requests.md) · [原始记录](requirements/2026-11-03-browser-proxy.md)
- [ ] **官方版并存与桌面交付**（02.02、02.04、02.06、02.09、02.12、17.07）：保留资料更新、安装目录回退、双实装 Host 资料隔离、两版 Cookie 与 `localStorage`、Platform 存储清理与长路径偏好已用原生 Electron 验证；配置损坏后的诊断、备份与自动重启已通过。Linux x64 与 macOS arm64 已随 `v2026.12.05.0`／`v2026.12.07.0` 发布安装包。剩余是真实登录态、系统重启、签名与正式在线升级。[并存验收](requirements/2026-11-06-stability.md#windows-并存与重启2026-11-18) · [启动恢复](requirements/2026-11-18.9-delivery.md#启动时的配置恢复)
- [ ] **构建产物清理**（17.09）。WSL 专用缓存已归档清理，VHDX 缩小约 153.3 GiB。历史重复安装器与失败解包目录的保留路径、审批回执见[清理与工作约束](HANDOFF.md#清理与工作约束)。当前工作区待核对的文件见[2026.12.12.2 台账第十二节](requirements/2026-12-08-next-release-todo.md#十二发版)。[设备与回收](requirements/2026-11-18-linux-test-host.md)
- [ ] **稳定性与完整需求总验收**（00.08、05.08、05.10、17.01、17.03–17.08）：完整 Web、桌面单元与 Windows 数据保全已验收；Frida 关闭修复、SSH 清理与审计已交付；工作区文件密集变更的 Host 与预览客户端合并已随包实装；PostgreSQL 16.15／MySQL 8.0.46 共 14 项真实引擎场景通过，含数据独立回读与存储重开。剩余原生/关机、任意已有进程、远程设备与商业引擎等场景。[稳定性](requirements/2026-11-06-stability.md) · [真实数据库](requirements/2026-11-17-native-database-engines.md) · [SSH 关闭](requirements/2026-11-17-ssh-shutdown.md)
- [ ] **更新下载与发布路径**（15.06）：日期版原生比较、限流反馈、直接安装、更新渠道与重定向修复、差分索引校验、发布者配置、缓存签名与 SHA-512 复验、失败重试与清单重定向取消均已验收；换目录失败保留旧安装。新包与 DSHU 发布证书的在线升级待验收。[记录](requirements/2026-11-16-release-check.md)
- [ ] **依赖许可证审计**（16.07）：Windows 实包含 920 个 npm 包与 23 份补充声明，931 个声明文件摘要一致；已补入 Frida 及其内嵌组件、Fontkit 解码器与 Unicode 数据、dfa 内嵌解析器与代理认证原始实现的许可，按实包复算为 35 份声明，仍有 6 项待核查。新包分发、剩余署名及对应源码范围待验收。[明细](requirements/2026-11-03-dependency-notices.md)
- [ ] **保护审计与各功能联动**（05.06、09.09–09.11、10.05）：默认关闭，普通调试入口不隐式受保护。SSH 匹配 UUID 与原生 PostgreSQL/MySQL 资源关联已交付，双平台回归、Session 重放与实包检查通过。剩余独立 Worker 部署、数据库物理身份、入站、其他协议与最终装配。[文件回执](requirements/2026-11-17-ssh-resource-receipts.md) · [数据库关联](requirements/2026-11-17-database-resource-bindings.md)

### 后续版本（3 项）

- [ ] **全新独立安装器**；当前继续维护现有 DSHU NSIS 安装器。[计划](requirements/desktop-installer-plan.md)
- [ ] **PTC Python 运行时**（[交接记录](HANDOFF.md#202612154-正式版)列为仍未交付）。
- [ ] **个性化推荐**（[交接记录](HANDOFF.md#202612154-正式版)列为仍未交付）。
