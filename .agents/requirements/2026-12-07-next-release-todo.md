# 下一版 TODO 与进度台账（2026-12-07）

这是下一版唯一勾选台账：发版前逐项打勾，任何未勾选项都使 Release 不能标为正式版。事实与证据见[下一版开发计划](2026-12-06-next-release-plan.md)第七节，发布门见[发布定义](../HANDOFF.md#发布定义强制)与[发布事故复盘](2026-12-06-release-failure-review.md#发布流程按顺序执行跳步即缺陷)，原始编号与验收口径见[完整编号清单](development-checklist.md)。

## 一、基线

| 对象 | 现状 |
| --- | --- |
| 已发布 | `v2026.12.05.0`，12 个附件（五个安装包 + macOS 更新 ZIP + 两个 blockmap + 四个 `latest*.yml`），资产已按 #41 的修复同名替换 |
| 本版范围 | 开发计划条目 1–4、6–8：修 #40/#39/#37，REA 7.0.0 并随包 Kuna（#29 上半），逆向提示词积极性，破甲内核 v1.7.26，headless 导出，发版。条目 5（Seep 知识层）2026-12-07 移出，见第五节 |
| 当前 main | `a50bf38607`，与 `origin/main` 一致；今天推送 3 条（`af848e174e`、`ed9b337688`、`a50bf38607`） |
| 版本与组件 | 产品 `2026.12.05.0`（未升），DSH `0.2.3-alpha.3`，REA `7.0.0`/274 工具，Kuna `1.1000`，dsh-purge `1.7.26` |
| 未关闭 issue | [#29](https://github.com/Water-Run/deepseek-harness-uncensored/issues/29)、[#30](https://github.com/Water-Run/deepseek-harness-uncensored/issues/30)、[#31](https://github.com/Water-Run/deepseek-harness-uncensored/issues/31)、[#37](https://github.com/Water-Run/deepseek-harness-uncensored/issues/37)、[#39](https://github.com/Water-Run/deepseek-harness-uncensored/issues/39)、[#40](https://github.com/Water-Run/deepseek-harness-uncensored/issues/40)、[#42](https://github.com/Water-Run/deepseek-harness-uncensored/issues/42) |

条目状态：**完成 6（1、2、3、4、6、7）／进行中 1（8）／移出 1（5）**；本版台账内动作 47 项，已完成 31 项、待做 16 项（另 7 项随条目 5 移出）。

## 二、条目状态总览

| 条目 | 内容 | 状态 | 台账内动作 |
| --- | --- | --- | --- |
| 1 | 插件列表页同步失败（#40、#42） | 代码完成，待随版关闭 | 4（3 完成） |
| 2 | 破甲内核 v1.7.26 | 完成 | 3（3 完成） |
| 3 | 团队模式不出子智能体（#39） | 代码完成，待随版关闭 | 6（5 完成） |
| 4 | REA 7.0.0 + 随包 Kuna（#29 上半） | 到 4.5 只剩实包两项，随条目 8 | 11（9 完成） |
| 5 | Seep 知识层随包（#29 下半） | **移出本版**，随下一版 | 7 |
| 6 | 逆向提示词积极性 | 完成（无密钥快照待补） | 5（4 完成） |
| 7 | 官方 headless 导出命令（#37、#31） | 完成（载荷冒烟已过，安装包验收随条目 8） | 7（6 完成） |
| 8 | 发版 | 进行中：正文草稿已写，打包与上传待做 | 11（1 完成） |

## 三、逐项 TODO

### 条目 1：插件列表页同步失败（#40）

- [x] `packages/api/remotes/src/client/index.ts` 补回 `connectorAccountsRemote` 的运行时挂载与 `$mount` 贡献（`9390c8e657`）。
- [x] `packages/client/modules/src/client/entries.ts` 的审计失败信息列出未激活的注入服务名。
- [x] 用例：`assembly.client.spec.ts` 断言挂载与卸载回收，`entries.client.spec.ts` 断言服务名；两包 53 项通过。
- [ ] 发版后回复并关闭 #40 与 #42：注明修复提交 `9390c8e657`、实际复验的版本号、公开安装包是否已包含。#42（2026-12-06 15:55Z）报在同一症状上，而 `9390c8e657`（12-06 10:50）不在 `v2026.12.05.0` 标签内，所以它命中的就是已发布包里的旧缺陷；本版出包后先复验再关闭，不要只凭提交关闭。

### 条目 2：破甲内核 v1.7.26

- [x] 锁文件与 `product.json` 七处 pin 更新，`sync-armor-core --check` 输出 `armor core matches v1.7.26 (4 fragments)`（`5c9c7e22f1`）。
- [x] 三处把 purge 记录当夹具的套件同步：`pack-local-packages` 11 项、`client-build-environment` 15 项、`uncensored-armor` 10 项通过。
- [x] 正文未变，`system-prompt*.expected.md` 未重录；`licensedContentCommit` 保持原位。

### 条目 3：团队模式创建任务后不出现子智能体（#39）

- [x] `TEAM_POLICY` 加「建任务不启动队友，委派要在同一轮内拉人并让队友认领」。
- [x] `team_task_create` 描述点明建任务不启动队友。
- [x] `agent-team` 新增可选配置 `delegationTools`，缺委派工具时以 `team/delegation-required` 拒绝，`web-app` 组合设为 `subagent`/`subagent_fork`。
- [x] `ui-agent-team` 显示拒绝原因（新增 `mode.noDelegation`，八种语言）；333 项测试通过，三个包源码 100% 覆盖。
- [x] 十五份快照侧车更新；浏览器实测缺省可开、写作保持关闭并显示原因。
- [ ] 发版后回复并关闭 #39：注明 `9330ed6341`、复验版本、安装包是否包含；同时写下已知限制（切到写作后开关仍显示为开，但没有团队工具）。

### 条目 4：REA 7.0.0 并随包 Kuna（#29 上半）

- [x] 4.1 选型验证：确认上游只接受 macOS/Linux，Kuna `1.1000` 有官方 Windows 构建，按补丁放行并实测（345 个函数、伪代码、冷热缓存、关闭无残留）。
- [x] 4.2 升到 `rea-agents@7.0.0`（274 工具，提交 `fc6867c5145d`），新补丁 `patches/rea-agents@7.0.0.patch` 覆盖源码模块、CLI 分块与 MCP 产物三份副本（`af848e174e`）。
- [x] 4.3 载荷加 Kuna：锁文件五目标摘要、`prepare.ts` 下载解包校验、`runtime.json` 记录 `kuna: 1.1000`、冒烟比对版本、通知清单独立组件（`ed9b337688`）。
- [x] 4.4 接到 REA：`resolveReaEngines` 让 `auto` 只暴露一个引擎，`kunaPath` 配置与载体默认值，桌面 Host/CLI 共用 `reaRuntimeEnvironment` 注入 `DSH_REA_KUNA_PATH`，连接检测按 `kind` 校验路径类型，设置面板新增覆盖项（`a50bf38607`）。
- [x] 4.4 验证：`pnpm run build` 11 道门全绿（246s），`packages/mcp/rea`＋`mode-dossiers`＋`ui-mode-materials`＋`desktop-cli.spec.ts` 68 项通过，`verify-config-catalog`／`verify-client-ui-i18n`／`verify-cordis-config`／`doc-sync` 通过。
- [x] 4.5 重新生成 `THIRD_PARTY_NOTICES.md`：`gen-third-party-notices` 补上「Bundled Kuna decompiler」一节（读 `primary-runtime/lock.json` 的 `kunaVersion`），同时把落后的 GPL 抬头与 REA 7.0.0 新依赖一并补齐；`verify-third-party-notices` 通过。
- [x] 4.5 Kuna 段由生成器输出，不手写：生成器只覆盖 npm 闭包，载荷组件必须在生成器里表达，否则下次重生成即丢失。
- [x] 4.5 `product.json` 增 `kuna` 块（上游 `Noelo-Lab/kuna`、版本、Apache-2.0），并由 `scripts/primary-runtime/prepare.spec.ts` 断言它与锁文件的 `kunaVersion` 一致，避免两处漂移。
- [x] 4.5 用户手册 `docs/user/guide/dshu.md` 写明随包 Kuna、自动选择规则与「配了 Ghidra/IDA 时 Kuna 不出现」。
- [ ] 4.5 安装包上复验：模型对 x86-64 PE 出伪代码（4.4 的端到端跑在源码消费端，不是安装包）。随条目 8 的打包与真机验收完成。
- [x] 4.5 签名覆盖：本轮四个平台一律 unsigned，与上一版对齐，不配证书也不公证；打包日志应显示 `no code signing certificate configured, signing is skipped`，实包里 `dependencies/kuna` 随载荷一起进入（已由 Windows 与 Linux x64 的打包日志确认）。

### 条目 5（移出本版）：Seep 知识层随包（#29 下半）

2026-12-07 决定：整包推到下一版，本版不做。下面七项保留原文作为下一版的起点，本版不把它们算进进度。连带影响：条目 6 的「写脚本前先 `kb_search`」同样删掉，逆向人设只围绕 REA 与本仓工具写；#29 的下一半随本条目一起推迟，回复 issue 时须说明这一点。

- [ ] 新包 `packages/skill/seep-knowledge`：`seep-knowledge.lock.json` 记上游提交与逐文件 sha256。
- [ ] `scripts/sync-seep-knowledge.mjs` 提供 `--check` 与 `--ref`，做法同 `scripts/sync-armor-core.mjs`。
- [ ] 收入纯文本：知识库 294 篇、`re_pattern`、softseep 方法论 10 篇、exe-reverse 参考 39 篇（MIT）；不收脚本、MCP 服务、jadx/apktool/radare2/JRE。
- [ ] 本仓自写入口技能：不执行上游的 G-Auth 授权确认，把 `seep_*` 与 Pi 路径映射到 REA 与本仓工具。
- [ ] 工具 `kb_search`／`kb_read`：Node 实现，首次调用建索引，上限进 Config。
- [ ] 登记齐全：`tsconfig.base.json`、`tsconfig.host.json`、`web-app/package.json` 依赖、`scripts/release/families.ts`、`PRODUCT_ROWS`、README 中英、locale、`THIRD_PARTY_NOTICES.md`、`product.json`；逆向预设的 `customSkillDirs` 挂载。
- [ ] 验收：锁与检索排序单测、`verify:dshu-product-rows`、打包步骤 `runtime:declared-entries`。

### 条目 6：逆向提示词积极性

- [x] 逆向预设人设改成规定动作：分析任何样本先调一次 `rea_tools` 启用起步集（`open_binary` 打头），并明确禁止「先搜目录」和「手读字节/自己调反汇编器」。
- [x] 人设写明 REA 是有状态工作台：`open_binary` 载入样本、reset 丢弃、换样本要重开；调用因缺引擎或能力失败时说明缺什么并继续，不重复同一调用。
- [x] `rea_tools` 描述改成动作导向，并把起步工具集写进描述；工具集只在 `packages/mcp/rea/src/starting-tools.ts` 定义一次。
- [x] 用例：`tests/starting-tools.spec.ts` 断言描述按顺序列出整套、人设要求第一步启用；`tests/rea.e2e.ts` 用真实目录一次启用整套，任一名不对即失败（需 `DSH_REA_TEST_NODE` 等环境）。
- [ ] 快照与实测：REA README 中英与手册已写；逆向预设提示词的无密钥快照和「第一步真的调 `rea_tools`」需要 `DEEPSEEK_API_KEY` 录制，登记为待补，SKIP 不算通过。

### 条目 7：官方 headless 导出命令（#37、#31）

- [x] 新增 `apps/desktop/src/headless-export-entry.ts`，打包方式同 `command-manager-entry.ts`（tsdown 入口 + `prepare-runtime.ts` 复制成 `runtime/cli/export-headless.js`）。
- [x] 启动器 `apps/desktop/cli/export-headless` 与 `.cmd`，由 `prepare-cli.ts` 拷进 `resources/runtime/cli/bin`。
- [x] 导出逻辑：`app.asar/dsh` → `<out>/dsh`，`resources/runtime` → `<out>/runtime`，写 `<out>/bin/dsh` 与 `.cmd`；先写 `<out>.partial` 再改名，目标非空或残留暂存目录时拒绝，失败清掉暂存。
- [x] 用例：`apps/desktop/tests/headless-export.spec.ts` 覆盖发布、空目录校验、残留暂存、缺 `app.asar/dsh`，并在 POSIX 上真跑一次导出后的 `bin/dsh`。
- [x] 手册小节（`docs/user/guide/dshu.md` 的「无界面运行」）与常见问题入口改写；根 README 的逆向模式条目补上随包 Kuna 与起步工具集，「其它小改进」加一行无界面导出；回复 #37 与 #31 随发版做。
- [x] 载荷冒烟：用 12-05 打包留下的 `targets/win-x64` 搭出 `app.asar/dsh` 与 `runtime`，跑真实导出；`bin/dsh.cmd --version` 输出 `2026.12.05.0`，`web --no-open` 带 token 取首页返回 200。
- [ ] 安装包验收：Windows 上导出后跑 `--version` 与 `web --no-open`，`agentPresets/list` 四个模式都不带 `broken`；DGX Spark 与 yynicepc 可达时各验一次（要安装包，随条目 8）。

### 条目 8：发版

- [ ] 版本号取发版当天 `YYYY.MM.DD.N`，改 `product.json`，提交信息写 UTF-8 文件用 `git commit -F`。
- [x] 发行正文草稿 `发布稿/Release-下一版.md`：只写人写的部分，安装包表、SHA-256 清单与 `dshu-installers-v1` 区块由 `deliver:github` 生成，不手写。
- [ ] `pnpm run clean` 之后在干净树上跑 `pnpm run build`：11 道门全绿；`verify:dshu-primary-modes`、`verify:dshu-product-rows` 通过。
- [ ] 四平台打包（Windows x64、macOS arm64、Linux x64、Linux arm64），出五个安装包，打包内部跑 `runtime:declared-entries`；#41 的教训是旧 `lib/` 会掩盖缺入口，必须从干净树打包。2026-12-07 在本机试跑 `package:win:x64:unsigned`，卡在 MSVC 前置：本机 VS 18 没有 Spectre 缓解库，`error MSB8040`，未产出任何安装包——改到打包机上跑。macOS 与 arm64 的通道是跳板 `ssh -p 22222 waterrun@evader84.picp.io`，再 `ssh yymacstudio`（macOS arm64）或 `ssh dgxspark`（Linux arm64）；不要在跳板上找 `mint`。
- [x] Windows x64 未签名测试包：在 `blue`（192.168.10.104）上出包成功，`2026.12.07.0`，458.3 MB，sha256 `384953d8…c8a08`；打包自带的四预设、版本匹配、Host 启动、Office 往返、ConPTY 长路径检查全过，包内 `export-headless` worker 与启动器都在。步骤与前置见[远端打包手册](2026-12-07-remote-packaging-runbook.md)。
- [x] 五个安装包按固定归属打，全部 unsigned：Windows x64 在 `blue`（`384953d8…`，458.3 MB）；Linux x64 的 DEB 在 `red`（`d97d3721…`，450.5 MB）；Linux x64 的 RPM 在 waterrun 跳板机（Rocky Linux，`390fa75f…`，374.2 MB）；Linux arm64 的 DEB 在 `dgxspark`（`5b62a13c…`，412.5 MB）；macOS arm64 的 DMG 在 `yymacstudio`（`8485e60f…`，393.2 MB），另出更新 ZIP（`46c9ff0b…`）与 blockmap。五处打包自带的检查都过：四预设可见无缺项、CLI 与主载荷版本 `2026.12.07.0` 一致、Host 启动、Office 往返。产物在本机 `%USERPROFILE%\DSHU-Deliveries\20261207\`。
- [x] 发布 `v2026.12.07.0`（2026-12-07）：12 个资产——五个安装包、macOS 更新 ZIP 与两个 blockmap、四个 `latest*.yml`；正文用操作者定稿的五行说明，安装表与 SHA-256 由 `deliver:github` 生成。tag 指向 `6b294b52`。两处偏差记在这里：Windows 包出自 `723b3cee`，其余四个出自 `6b294b52`，代码相同只差文档，没有重打；Linux x64 的 DEB 与 RPM 取同一台 Rocky 打包机的同一次运行，因为 `latest-linux.yml` 里的两个摘要必须与实际上传文件一致，red 上那份 Debian DEB 没有采用。
- [ ] Issue 收口：`#40`、`#42`、`#43`、`#39`、`#37` 已回复「已修」并关闭；`#29` 回复「下一个版本」保留；`#30`、`#31`、`#32` 此前已是关闭状态。
- [ ] 每台真机（Windows 本机、Mac Studio、yynicepc、DGX Spark）各跑 `node scripts/acceptance/real-usage.mjs --app "<安装路径>"`（带 `DEEPSEEK_API_KEY`）：安装、启动、四模式、新建会话、发消息有回复、破甲请求不被拒、重启接续、检查更新命中本版；FAIL 或本该跑的 SKIP 即停。
- [ ] 收集与暂存：`deliver` 改名并改写 `latest*.yml`，`deliver:github --notes-file 发布稿/Release-<版本>.md` 生成校验表正文。
- [ ] 只上传 `upload-files.txt` 列出的 12 个附件；不手工改名、不手工加文件。
- [ ] 发布后 `node scripts/acceptance/verify-release.mjs --tag v<版本>` 全 PASS。
- [ ] 回填哈希到 `发布稿/Release-<版本>.md` 与发布记录；标题固定 `DSHU <版本>`。
- [ ] 逐条回复 #40、#42、#39、#37、#31、#29（注明修复提交、复验版本、公开包是否包含）；#29 只交付上半（REA 7.0.0 与 Kuna），知识层明确写入下一次。
- [ ] 4.5 剩余两项在此收口：实包里 Kuna 被签名/公证覆盖，且模型对 x86-64 PE 出伪代码（真机，带 key）。

## 四、原始需求映射

本版只覆盖原始编号中的一部分；未勾选编号的归属如下，避免把「源码里有」当成「已交付」。

最原始的需求是[32 条原始消息](original-dsh-requests.md)（O01–O32），它们已归并成[完整编号清单](development-checklist.md)的 00–17 组，品牌、会话、余额、额度、写作、记忆那些组早已勾满。本版不重开这些已完成项，只推进其中被新缺陷或新能力带出来的三条：17.05（新能力的录制场景）、17.08（总验收）、16.07（依赖许可）。原始需求里对 REA 主动性的要求曾落成 #22（已关闭，遗留「完整发行配置下的报告场景」），本版由条目 6 接着做；09、10 两组的真实目标保护与网安代理，以及 Linux/macOS 平台矩阵，仍按后续版本推进，本版不宣称完成。

| 编号 | 剩余内容 | 与本版的关系 |
| --- | --- | --- |
| 00.08 | 对照最初截图、32 条原始消息与全部后续消息的总验收 | 发版前至少覆盖本版四项新增能力，长期项继续挂在 17.08 |
| 02.04 | 官方版并存的真实登录态 | 本版发版验收可并入 Windows 实装演练 |
| 02.09 | 正式候选的全新安装、签名在线更新、系统重启、跨格式回退 | **本版阻断**（条目 8 的真机验收与 verify-release） |
| 05.06 | 真实可选保护接通规则库与地区数据的其余执行路径 | 后续版本（默认关闭） |
| 05.08 | 旧自定义红队模式与 dsh-purge 下拉残留清理 | 后续版本 |
| 05.10 | 破甲变更前后对照，不能把模式名或提示词当能力验证 | 与条目 6 同源，本版至少给出逆向一侧的实测 |
| 09.01–09.11 | 真实目标保护的远端、协议、入站与审计联动 | 后续版本（`target-protection` 仍只有源码、无 bundle 挂载行） |
| 10.05 | 网安独立代理的其余协议与网关归属 | 后续版本 |
| 15.06 | 正式 DSHU 证书的在线更新验收 | **本版阻断**（条目 8 的 verify-release） |
| 16.07 | 依赖许可的 6 项待核查与新包声明 | **本版阻断**，与条目 4.5 的 `THIRD_PARTY_NOTICES.md` 同一件事 |
| 17.01、17.03、17.06 | 逐项差异、Remote 装配、Slot 与产物检查的余项 | 随本版新增能力增量补 |
| 17.05 | 新能力的 keyless recorded-session 场景与 TS/Python SDK 输出 | 随条目 6、7 一起补；缺的场景不能只写在计划里 |
| 17.07、17.08 | 桌面与平台的最终交付、首发验收单 | **本版阻断**（条目 8） |
| 17.09 | 构建产物与重复安装器清理 | 顺带处理 `src/` 下 98 个编译残渣（12-03 起、未跟踪） |

## 五、范围外（本版不做，防止被当成已交付）

- Seep 知识层整包（`packages/skill/seep-knowledge`、`kb_search`／`kb_read`），2026-12-07 移出本版。
- Seep-Reverse-Lab 的 MCP 工具、PE 引擎脚本、jadx/apktool/radare2/JRE。
- Ghidra 随包（超过 600 MB）。
- 把 DSHU 自有包发布到 registry。
- 把 dsh 运行时移出 asar。
- 团队模式「建任务即派发」的新工具参数（要改 schema、会话事件与两端 SDK 期望）。
- 上游 `continue-retry` 并入 `guard/refusal-retry`（#30 的拒答分类扩项另议）。

## 六、风险与决策点

1. Kuna 在 Windows 上由补丁放行，不是上游验证过的路径；每次升级 REA 都要重打补丁并复验三份副本。
2. `auto` 的语义依赖「只让 REA 看到一个引擎」，随包 Kuna 之后若再加引擎要同步改 `resolveReaEngines`，否则会撞上 `ambiguous`。
3. 新增一个自有包（条目 5）与一个运行时组件（Kuna），五个安装包都要重新验收。
4. #41 的同类缺陷（包内只有 `src/`）靠 `runtime:declared-entries` 拦，但只在打包步骤内运行；必须从干净树打包，否则旧 `lib/` 会继续掩盖。
5. 发布资产替换是同名覆盖（`v2026.12.05.0` 已发生一次）；本版不允许再出现同名替换，出问题就发新版本号。
