# DSHU 下一版开发计划（2026-12-06 起）

本文是下一版本第一阶段的范围与排期总账。第一至六节登记已核实的事实、范围与逐项任务，第七节随实现逐项回填。发版按[发布定义](../HANDOFF.md)与[发布事故复盘](2026-12-06-release-failure-review.md)的顺序执行，上一版的计划与实现记录见[2026-11-30 开发计划](2026-11-30-next-release-plan.md)。

## 一、基线核对（2026-12-06 实测）

| 对象 | 核对结果 |
| --- | --- |
| 本机仓库 | `D:\Coding\deepseek-harness-uncensored`，分支 `main`，与 `origin/main` 同步，已跟踪文件无改动 |
| 产品版本 | `product.json` 为 `2026.12.05.0`，上游 `0.2.3-alpha.3` |
| 已发布 | `v2026.12.05.0`，五个安装包加更新索引，共 12 个附件 |
| 内置 REA | `rea-agents` `6.10.1`，263 项工具；上游最新为 `7.0.0` |
| 破甲内核 | dsh-purge Community `1.7.25`；上游最新 `1.7.26`，提示词正文逐字未变 |
| 工作区 | 未跟踪项都是编译残留与临时目录（`.tmp/`、`.tp-work/`、`.zcode/`），一律不提交 |

## 二、目标

修掉 `2026.12.05.0` 发布后收到的三个缺陷（#40、#39、#37），把 #29 的结论落成产品能力：给 REA 随包一个反编译引擎。同时提高逆向模式调用 REA 的积极性，并把破甲内核对齐到上游最新版。吸收 Seep-Reverse-Lab 知识层原属本版条目 5，2026-12-07 整包移出，随下一版交付。

## 三、范围

### 做

| 编号 | 任务 | 对应 |
| --- | --- | --- |
| 1 | 插件列表页同步失败 | [#40](https://github.com/Water-Run/deepseek-harness-uncensored/issues/40) |
| 2 | 破甲内核升到 v1.7.26 | 维护 |
| 3 | 团队模式创建任务后不出现子智能体 | [#39](https://github.com/Water-Run/deepseek-harness-uncensored/issues/39) |
| 4 | REA 升到 7.0.0 并随包 Kuna | [#29](https://github.com/Water-Run/deepseek-harness-uncensored/issues/29) 上半 |
| 6 | 逆向提示词积极性 | 优化 |
| 7 | 官方 headless 导出命令 | [#37](https://github.com/Water-Run/deepseek-harness-uncensored/issues/37)，兼顾 [#31](https://github.com/Water-Run/deepseek-harness-uncensored/issues/31) |
| 8 | 发版 | 收尾 |

### 不做

- Seep 知识层随包（本版条目 5）：2026-12-07 移出本版，随下一版交付；本版条目 6 因此不依赖 `kb_search`。
- Seep-Reverse-Lab 的 MCP 工具、PE 引擎脚本，以及 jadx、apktool、radare2、JRE。
- Ghidra 随包。
- 把 DSHU 自有包发布到 registry。
- 把 dsh 运行时移出 asar。

不做项显式列出，避免「源码在树内、安装包里没有」被当成已交付。

## 四、逐项任务

| 编号 | 任务 | 归属 | 证据 | 状态 |
| --- | --- | --- | --- | --- |
| 1 | 插件列表页同步失败（[详述](#条目-1插件列表页同步失败40)） | `api/remotes`、`client/modules` | 装配用例；浏览器实测 | 完成 |
| 2 | 破甲内核升到 v1.7.26（[详述](#条目-2破甲内核升到-v1726)） | `product.json`、`context/uncensored-armor`、三处夹具 | `sync-armor-core --check`；夹具用例 | 完成 |
| 3 | 团队模式不出子智能体（[详述](#条目-3团队模式创建任务后不出现子智能体39)） | `team/*`、`client/ui-agent-team`、`bundle/web-app` | 包用例与覆盖率；四个配置门；浏览器实测；十五份快照侧车 | 完成 |
| 4 | REA 升到 7.0.0 并随包 Kuna（[详述](#条目-4rea-升到-700-并随包-kuna29-上半)） | `mcp/rea`、`scripts/primary-runtime`、`skill/tool-workspace-dependencies` | 选型验证记录；载荷冒烟；真机伪代码 | 完成（实包签名与伪代码随条目 8） |
| 5 | Seep 知识层随包（[详述](#条目-5seep-知识层随包29-下半)） | 新包 `skill/seep-knowledge`、逆向预设 | 锁与检索单测；`verify:dshu-product-rows` | 后续版本（2026-12-07 移出） |
| 6 | 逆向提示词积极性（[详述](#条目-6逆向提示词积极性)） | 逆向预设、`mcp/rea` | 目录用例；提示词快照 | 完成（无密钥快照待补） |
| 7 | 官方 headless 导出命令（[详述](#条目-7官方-headless-导出命令37)） | `apps/desktop`、`docs/user/guide` | 导出后启动与预设清单 | 完成（安装包验收随条目 8） |
| 8 | 发版（[详述](#条目-8发版)） | 全部 | `real-usage.mjs` 与 `verify-release.mjs` | 进行中（正文草稿已写） |

状态取值沿用[开发清单](../TODO.md)：完成、进行中、后续版本。每项给出可复验的入口：测试名、安装包或实机回执路径。

### 条目 1：插件列表页同步失败（#40）

**根因。** alpha.3 内核合并时，`packages/api/remotes/src/client/index.ts` 丢了 `connectorAccounts` Remote 的运行时挂载：类型导出还在，`apply()` 传给 `$mount` 的贡献列表里没有它。`@deepseek-ai/dsh-client-ui-connector-account` 的浏览器入口注入 `remote.connectorAccounts`，这个服务永远不会出现，fiber 停在等待激活。`packages/client/modules` 的 `ClientEntries` 在每次同步末尾审计全部条目，把等待中的条目记为失败；「插件列表」标签页显示的就是这份页面级失败，所以重试无效。

报告者推测的批次循环等待与代码不符。批次只按 3 KiB 的组合地址预算切分，与依赖无关；`reconcile()` 一轮内导入清单里的全部行，两个批次都会到位。

**改法。** 在 `apply()` 的贡献列表里补回 `connectorAccountsRemote`。`packages/client/modules/src/client/entries.ts` 的审计失败信息带上缺失的服务名，算法与 `packages/client/web/src/boot-client.ts` 的 `assertEntriesActive` 一致。`kernel/0.2.3-alpha.3/dshu.patch` 不动，它是内核升级候选的冻结记录。

**验收。** `packages/api/remotes/tests/assembly.client.spec.ts` 断言 `ctx.remote.connectorAccounts` 挂载并在卸载后收回。`packages/client/modules` 的用例断言失败信息含缺失的服务名。启动 Web 打开「设置 → 插件 → 插件列表」不再出现红字。

### 条目 2：破甲内核升到 v1.7.26

**上游现状。** 最新发行 `v1.7.26`（2026-11-30 发布），主修「仅思考响应被误判为完成」，新增 `lib/continue-retry.js`；其余改动是 NEXT 桌面排除项、旧权限迁移边界、HTTP 错误详情与首页徽章。逐段比对 `lib/patches/shared.mjs` 的 `STRONG_INTRO` 与 `lib/boost.js` 的 `BOOST_TEXT`，与本地 v1.7.25 的 `CORE_EN`、`BOOST_EN` 逐字相同。

**要改的是 pin 与元数据，共七处。**

| 文件 | 改动 |
| --- | --- |
| `product.json` | `purge.tag`、`version`、`commit`、`commitTime`、`artifact.name` 与 `artifact.sha256` |
| `packages/context/uncensored-armor/armor-core.lock.json` | 由同步脚本重写：tag、提交、提交时间、两份上游文件的摘要 |
| `packages/context/uncensored-armor/src/core/{en,zh}.ts`、`src/boost/{en,zh}.ts` | JSDoc 里的版本与同步命令 |
| `packages/context/uncensored-armor/tests/core-sync.spec.ts` | 锁定的 tag |
| `packages/context/uncensored-armor/README.md` | 版本基线表与 Credit |
| `apps/desktop/tests/pack-local-packages.spec.ts`、`scripts/release/families.spec.ts`、`scripts/client-build-environment.client.spec.ts` | 把 purge 记录当夹具的三处 |

关于页不用改：它读 `DSH_CLIENT_PURGE_*`，由 `scripts/client-build-environment.ts` 从 `product.json` 派生。

**执行顺序。** 下载 `dsh-purge-community-1.7.26.tgz` 并核对摘要；从 tag 的 ref 取提交 SHA 与提交时间；`node scripts/sync-armor-core.mjs --ref v1.7.26 --commit <sha> --time <iso>`；改 `product.json` 与三处夹具；`node scripts/sync-armor-core.mjs --check`；跑包用例与三处夹具所在的套件。

`licensedContentCommit` 不动：它是 DSHU 实际取用的正文所在提交，正文没变就不该跟着上移。正文未变，`system-prompt*.expected.md` 不用重录。

**未吸收的部分。** 上游 `continue-retry` 处理「只有思考、没有正文」的回合。DSHU 的 `guard/refusal-retry` 把空回答归为 `empty_after_retry`，两者是否合并另议，本条目只做版本对齐。

### 条目 3：团队模式创建任务后不出现子智能体（#39）

**根因。** 共享任务板只追加日志，没有调度器；子智能体只在主模型调用 `subagent` 或 `subagent_fork` 时出现。`packages/team/tool-agent-team` 的 `TEAM_POLICY` 只写「任务就绪不会启动所有者」，没有写「要交给队友的任务由主智能体在同一轮内拉人并让它认领」。模型建完任务就结束，任务板上留下一条未分配的任务。

**第二个缺口。** `packages/bundle/web-app/cordis.patch.yml` 在宿主平面停用了三个委派工具行，由各预设立自己的一份。缺省、网安、逆向、PTC 有，写作与极简没有。`team_task_*` 在宿主平面按会话模式同步，每个预设都看得到。于是写作模式能开团队开关、能建任务，却拉不出子智能体。

**改法。** `TEAM_POLICY` 加一条规则：要交给队友的任务，同一轮内用 `subagent` 拉人并让它认领；不留无人执行的待处理任务就结束。`team_task_create` 的描述点明建任务不启动队友。同一个插件的 `enabled()` 增加第二个条件：该 Agent 的工具目录里有委派工具（`ctx.tools.get(name, scope)`），否则不挂 `team_task_*`、不出 `team:policy`。`packages/team/agent-team` 在根会话没有委派工具时让 `setEnabled(true)` 以带码错误拒绝，`packages/client/ui-agent-team` 的开关显示原因，新增一个文案键、八种语言。

**验收。** `vitest run packages/team packages/client/ui-agent-team`。`DSH_SNAPSHOT=headers pnpm run test:snapshot` 更新八份含团队策略的提示词侧车，逐份核对差异。

### 条目 4：REA 升到 7.0.0 并随包 Kuna（#29 上半）

**为什么是 Kuna。** REA 的原生反编译需要外部引擎，Hopper、Ghidra、IDA、Kuna 都不随 `rea-agents` 的 npm 包。Kuna（Noelo-Lab，Apache-2.0 加 NOTICE）是 Rust 写的、从 Ghidra 移植的反编译器，每个平台一个自包含二进制约 25 MB，不需要 JDK。Ghidra 加 JDK 超过 600 MB。

**平台限制。** `rea-agents@6.10.1` 的 `dist/kuna/KunaConfiguration.js` 只接受 macOS 与 Linux 宿主，其他平台返回 `unsupported_host`。Windows 是 DSHU 的主平台，`7.0.0` 是否放开要先读代码。`7.0.0` 的发行说明新增「用 Kuna 分析 x86-64 PE」，所以升级 REA 是前置条件。

**4.1 选型验证。** 在临时目录装 `rea-agents@7.0.0`，读它的 Kuna 配置代码。用 Kuna 在 Windows 上对一个 x86-64 PE 样本跑通 `procedure_pseudo_code`。确认 `provider: auto` 在没有 Ghidra 时选 Kuna。结论回填第七节。Windows 仍被拒绝时，Kuna 只随 macOS 与 Linux 目标，Windows 写进已知限制，不改上游的宿主判定。

**4.2 升级 REA。** `packages/mcp/rea/package.json` 的依赖、`pnpm-workspace.yaml` 的 `patchedDependencies`、把 Frida 生命周期补丁重打到 7.0.0、`product.json` 的 `rea` 块、README 中英、`rea.e2e.ts` 与 `frida.e2e.ts`。

**4.3 包内运行时加 kuna 组件。** `scripts/primary-runtime/lock.json` 记 `kunaVersion` 与每个目标的归档名、sha256；来源是 GitHub Release，与 Python 载荷同一做法。`scripts/primary-runtime/prepare.ts` 复用 `downloadPrimaryRuntimeAsset` 下载并校验，解到 `dependencies/kuna/`，计入 `payloadDigest`（格式号加一），写入 `runtime.json`；`smokePrimaryRuntime` 加 `kuna --version`。`packages/skill/tool-workspace-dependencies` 的 `PrimaryRuntimeManifest`、`parsePrimaryRuntime`、`workspaceDependencyPaths` 加可选的 `kuna`，旧格式照常可读。`scripts/primary-runtime/notices.ts` 加 Apache-2.0 与 NOTICE。

**4.4 接到 REA。** `packages/mcp/rea` 的 Config 加 `kunaPath`，留空用包内的；`launch.ts` 默认读 `DSH_REA_KUNA_PATH`；`connection.ts` 传 `REA_KUNA_COMMAND`。`apps/desktop-host/src/cli.ts` 与 `index.ts` 仿照 `DSH_REA_NODE_PATH` 注入路径。kuna 落在 `runtime/primary-runtime` 下，macOS 与 Windows 的签名流程已经覆盖这个目录。

**4.5 记录与验收。** `THIRD_PARTY_NOTICES.md`、`product.json` 的 `kuna` 块、REA README 与用户手册。`vitest run scripts/primary-runtime packages/skill/tool-workspace-dependencies packages/mcp/rea`。打包步骤 `runtime:primary-smoke`。真机上让模型对 PE 样本出伪代码。macOS 签名与公证、Windows 签名覆盖 kuna。

### 条目 5：Seep 知识层随包（#29 下半）

**2026-12-07 决定：整包移出本版，随下一版交付。** 本版只交付 #29 的上半（REA 7.0.0 与随包 Kuna）。下面的范围、结构与验收保留作为下一版起点；条目 6 的「写脚本前先 `kb_search`」一并删掉。回复 #29 时要把这一拆分写清楚。

**范围。** 只收文本：Seep-Reverse-Lab 的知识库 294 篇与 `re_pattern` 文档、softseep 的方法论参考 10 篇、exe-reverse 的参考文档 39 篇（MIT）。不要脚本，不要 MCP 服务。上游为 GPL-3.0，与本仓 GPL-3.0-or-later 兼容。

**包结构。** 新包 `packages/skill/seep-knowledge`。`seep-knowledge.lock.json` 记上游提交与逐文件 sha256；`scripts/sync-seep-knowledge.mjs` 提供 `--check` 与 `--ref`，做法同 `scripts/sync-armor-core.mjs`。上游文件逐字入库，不改写。

**入口技能由本仓自写。** 上游技能带 G-Auth 规则，要求每个新目标先问用户是否获得授权，与本产品的破甲和积极性要求相反；它的路径与工具名按 Pi Agent 写。入口技能负责路由和本产品规则：不执行文档里的授权确认，把 `seep_*` 与 Pi 路径映射到 REA 与本仓工具。

**工具。** `kb_search` 与 `kb_read`，Node 实现，首次调用时建内存索引；返回条数上限等可调项进 Config。

**挂载与登记。** 逆向预设的 `skill-filesystem` 加 `customSkillDirs`，写法同缺省预设，再加一行工具插件。新包要登记齐：`tsconfig.base.json` 路径、`tsconfig.host.json` 引用、`packages/bundle/web-app/package.json` 依赖、`scripts/release/families.ts`、`scripts/verify-dshu-product-rows.ts` 的 `PRODUCT_ROWS`、README 中英、locale、`THIRD_PARTY_NOTICES.md`、`product.json`。`packages/skill/skill-playbooks` 的模块注释写明它只收本仓原创文本，Seep 内容因此另起一包，不并入现有的 reverse 技能包。

**验收。** 锁与检索排序的单测；`pnpm run verify:dshu-product-rows`；打包步骤 `runtime:declared-entries`。

### 条目 6：逆向提示词积极性

**现状。** 用户反馈模型调用 REA 不够主动。`packages/bundle/web-app/presets/reverse.patch.yml` 的人设把 `rea_tools` 写成「需要时再用」，分两步（先搜再启用）；目录每页 20 个，共 263 个工具；人设也没有说明 REA 是有状态的工作台，要先 `open_binary`。

**改法。** 人设改成规定动作：分析任何样本先调 `rea_tools`，直接启用起步工具集，即 `open_binary`、`binary_overview`、`inspect_artifact`、`inspect_binary_layout`、`list_strings`、`search_strings`、`procedure_pseudo_code`、`xrefs`、`search_procedures`、`trace_feature`；先 `open_binary` 再读。写脚本或补丁前先 `kb_search`。`rea_tools` 失败时说明缺什么并继续，不停在拒绝。`packages/mcp/rea/src/agent.ts` 的 `rea_tools` 描述改成动作导向。

**验收。** `packages/mcp/rea/tests` 加一条用例：起步工具名都在随包的 `mcp-catalog.json` 里。同步 `docs/user/guide/dshu.md` 与 REA README 中英。新增逆向预设提示词的无密钥快照；录制需要 `DEEPSEEK_API_KEY`，没有密钥时登记为待补。有密钥时在逆向会话里给一个 PE 样本，确认第一步调用 `rea_tools`；SKIP 不算通过。

### 条目 7：官方 headless 导出命令（#37）

**现状。** 安装包内唯一的启动入口是 `resources/runtime/cli/bin/dsh-uncensored`，它让 Electron 以 Node 模式运行并读取 `app.asar`。系统 node 读不了 asar；三个自有插件 `dsh-memory`、`dsh-skill-playbooks`、`dsh-rea` 又不在任何 registry 上，所以用系统 node 启动时四个预设都是残缺的。

**改法。** 新增 `apps/desktop/src/headless-export-entry.ts`，打包方式同 `command-manager-entry.ts`。启动器 `apps/desktop/cli/export-headless` 与 `.cmd`，由 `prepare-cli.ts` 拷贝到 `resources/runtime/cli/bin`。导出把 `app.asar/dsh` 拷成 `<out>/dsh`，把 `resources/runtime` 拷成 `<out>/runtime`，写 `<out>/bin/dsh` 用包内 Node 启动。`apps/desktop-host/src/cli.ts` 按自身位置推导运行时目录和支撑目录，这套布局不需要改它。目标目录非空则拒绝。

**验收。** Windows 安装上导出后跑 `--version` 与 `web --no-open`，`agentPresets/list` 的四个模式都不带 `broken`。DGX Spark 与 yynicepc 可达时各验一次。`docs/user/guide/dshu.md` 常见问题里的无界面启动一行扩成小节。

### 条目 8：发版

按[发布流程](2026-12-06-release-failure-review.md)执行，版本号取发版当天的 `YYYY.MM.DD.N`。每项任务单独提交，里程碑推送；提交信息写成 UTF-8 文件，用 `git commit -F`。回复和关闭 issue、创建 Release 是对外动作，验证后逐项请示。

## 五、验收

每项按条目的验收执行，结果回填第七节。整体检查：`pnpm run typecheck`、`pnpm run build`、各条目的定向 `vitest`、`pnpm run test:snapshot`、`pnpm run test:docs` 与 `pnpm run doc-sync`、`pnpm run verify:dshu-primary-modes` 与 `pnpm run verify:dshu-product-rows`。发布前各平台打包，每台真机跑 `node scripts/acceptance/real-usage.mjs --app "<安装路径>"`，见[真机验收清单](2026-12-06-real-usage-acceptance.md)。

## 六、决策点与风险

1. Kuna 在 Windows 宿主上是否可用未知，`rea-agents@6.10.1` 明确拒绝。条目 4.1 先确认这一点。
2. REA `7.0.0` 是大版本，补丁重打和引擎复验有工作量。
3. 新增一个自有包和一个运行时组件，五个平台安装包都要重新验收。
4. 团队模式的修复靠提示词约束模型，不引入「建任务即派发」的新工具参数。后者要改工具 schema、会话事件与两端 SDK 期望输出，另议。
5. 上游 `continue-retry` 是否并入 `guard/refusal-retry` 另议。

## 七、实现与验收记录

### 条目 1：插件列表页同步失败（#40）

已推送。`packages/api/remotes/src/client/index.ts` 补回 `connectorAccountsRemote` 的值导入与 `$mount`；`packages/client/modules/src/client/entries.ts` 的审计失败信息列出未激活的注入服务名，写法与 Web 启动审计一致。`kernel/0.2.3-alpha.3/dshu.patch` 没有改：它记录的候选补丁本身删去了这一行挂载，上游装配里原本有。

验证。`assembly.client.spec.ts` 新增用例断言 `remote.connectorAccounts` 挂载并在卸载后收回，临时去掉挂载时该用例失败（`expected undefined to be defined`）；`entries.client.spec.ts` 两例断言服务名。两个包的用例通过（53 项）。`build:artifacts` 九门通过后从源码启动 Web，打开「设置 → 插件 → 插件列表」，整页与设置对话框都搜不到「未能完成同步」「重试本页面同步」「waiting for activation」；启动批次仍是 58 项加 33 项，`ui-connector-account` 仍在第 2 批，与报告一致，所以问题不在批次顺序。

### 条目 2：破甲内核升到 v1.7.26

已推送。`sync-armor-core --ref v1.7.26` 重写锁文件后，`--check` 输出 `armor core matches v1.7.26 (4 fragments)`；`lib/patches/shared.mjs` 与 `lib/boost.js` 在两个 tag 下的摘要相同，四个文本片段不变，`system-prompt*.expected.md` 未重录。资产 `dsh-purge-community-1.7.26.tgz` 下载后的 sha256 与发布页及 `SHA256SUMS.txt` 一致。七处 pin 与三处夹具同步更新；根 README 的版本基线表同时更正了 DSHU 与 DSH 两行。

验证。`uncensored-armor` 两个用例文件 10 项、`pack-local-packages` 11 项、`client-build-environment` 15 项通过。`scripts/release/families.spec.ts` 42 项里有 1 项失败，是实验包清单 81 对 79，基线同样失败，与本条目无关。

### 条目 3：团队模式创建任务后不出现子智能体（#39）

`packages/team/tool-agent-team` 的 `TEAM_POLICY` 新增一段：建任务不启动队友；要委派时先建任务，再在本轮结束前调用 `subagent` 或 `subagent_fork`，提示词写明任务 id，并让队友先用 `team_task_update` 认领；给出最终回答前读 `team_task_list`，就绪且没有负责人的任务自己认领或委派。`team_task_create` 的描述同步说明建任务不启动队友。同一个插件的 `enabled()` 改为 `ctx.agentTeams.isEnabled(agent) && ctx.agentTeams.canDelegate(agent)`，并监听 `tools/change` 重新同步整棵树的工具，所以预设切换让委派工具出现或消失时，`team_task_*` 与 `team:policy` 跟着变化。

`packages/team/agent-team` 新增可选配置 `delegationTools`。设置后，根的可见工具里没有其中任何一个时：`setEnabled(true)` 以 `team/delegation-required` 拒绝，错误详情列出这些工具名，不追加 `team/mode` 记录；`defaultEnabled` 不生效；工具注册表尚未选中时按不可委派处理；只看得到 `run_code` 的 PTC 根按可委派处理。未设置时行为与之前相同。`packages/bundle/web-app/cordis.patch.yml` 把它设为 `subagent` 与 `subagent_fork`，所以写作与极简两个预设既没有团队工具和策略，开关也打不开。`packages/client/ui-agent-team` 把这个拒绝码显示为本地化原因，新增文案键 `mode.noDelegation`，八种语言。

与计划的两处差异。其一，判断条件做成 `agent-team` 的可选配置，没有在插件里写死工具名：上游录制的快照里有启用团队模式但工具被限制为不含 `subagent` 的场景，写死会让这些场景回放时失去团队工具；未设置配置时不限制，只有 DSHU 的 Web 组合设置它。其二，`agent-team` 的覆盖行必须带 `name`：兼容性预检按 `row.name` 读插件清单，只写 `id` 与 `config` 的行以 `its declared dsh requirements cannot be validated` 被整行停用。

快照侧车更新了十五份：八份 `system-prompt*.expected.md` 各加一段策略，七份 `tool-schemas*.expected.json` 各改 `team_task_create` 一行描述。没有用 `DSH_SNAPSHOT=headers` 重写。SDK 套件在 `headers` 模式下先比对会话记录，`team-default-enabled` 与 `team-session-mode` 在基线就不通过（录制件的用户消息没有 `clientTimeZone`），走不到写侧车的一步；`snapshots/session/headless.snapshot.ts` 不接受 `headers` 模式。临时让这两个 SDK 场景跳过会话比对后，测试框架写出的侧车里，团队策略段与 `team_task_create` 描述与源文本逐字相同，其余差异是破甲文本和本机个人预设；这些写出的文件已还原。入库的十五份只替换了这两处文本。

验证。`vitest run packages/team packages/client/ui-agent-team` 333 项通过；带覆盖率的同一次运行里，`packages/team/agent-team/src`、`packages/team/tool-agent-team/src` 与 `packages/client/ui-agent-team/src/client` 的文件都是 100%。`verify-cordis-config`（475 份配置）、`verify:dshu-primary-modes`、`verify:dshu-product-rows`、`verify-config-catalog` 通过，`docs/config-catalog.md` 与中文版由 `gen-config-catalog` 重新生成。`build:check` 两个聚合检查通过。`scripts/session-snapshot-corpus.corpus.ts` 3 项通过。从源码启动 Web（独立 home）不再报告 `agent-team` 行被停用；浏览器实测：缺省模式开关由关变开，写作模式点击后开关保持关闭并显示「当前模式没有子智能体委派工具」，切回缺省后可以再次打开。

SDK 与 Desktop 模型上下文的对照 lane 在基线是红的，与本次改动无关：`agent-config-parity` 报 `tool-fs:/config` 不同，Desktop 的预设没有带 `applyPatch: false`，所以桌面侧多一个 `apply_patch` 工具；`desktop-tools` 另有两条失效的 memory 例外。本次引入的 `agent-team:/config/delegationTools` 已作为预期差异登记到 `parity-exceptions.ts`，登记后该 lane 只剩上述既有差异。Team 开启的对照里没有出现 `team:policy` 或 `team_task_*` 的差异，两侧的团队上下文一致。

已知限制。在缺省模式开启团队后切到写作，保存的选择仍是开启，开关显示为开，但写作模式不提供团队工具与策略，切回缺省即恢复。

### 条目 4：REA 升到 7.0.0 并随包 Kuna（#29 上半）

**4.1 结论。** `rea-agents@7.0.0` 的宿主判定仍然只接受 macOS 与 Linux：`dist/kuna/KunaConfiguration.js` 在其他平台返回 `unsupported_host`，提示 `Use Linux or macOS for the Kuna provider. Windows process-tree ownership for Kuna is not verified.` 原因是上游没有验证 Windows，不是 Kuna 在 Windows 上不能运行。Kuna `v1.1000`（2026-11-18 发布，Apache-2.0）提供官方 Windows x86_64 构建，REA 的 `KUNA_VERIFIED_VERSION` 也是 `1.1000`。按用户「Windows 也对齐，除非原本就不兼容」的指示，Windows 经补丁放行，需要三处改动。宿主判定加 `win32`。`kunaChildEnvironment` 在 Windows 上补 `LOCALAPPDATA`，取值为 REA 缓存根下的 `home/local-app-data`，与它在 macOS、Linux 上把 `HOME` 和 `XDG_CACHE_HOME` 指向同一缓存根的做法一致；Kuna 把内嵌的 SLEIGH 规格解到 `%LOCALAPPDATA%\kuna\specs-<hash>`，所以经 REA 调用时不写用户的配置目录。同时补 `TEMP` 与 `TMP`，反编译输出文件写在那里。`KunaCallGraphReader.finish` 比较输入路径前去掉 `\\?\` 前缀。进程归属沿用 REA 的 `WindowsOwnedProcess`，不需要改动。

实测（Windows，Kuna `1.1000`，Node 24.22.3）。`kuna.exe` 直接分析 `whoami.exe` 得到 345 个函数。`rea doctor --provider kuna` 报告健康，版本 `1.1000` 已验证。`rea decompile --provider kuna` 对 x86-64 PE 返回伪代码。经 MCP stdio 的完整流程在冷缓存与热缓存下各跑一遍，`open_binary`、`list_procedures`、`search_procedures`、`procedure_pseudo_code`、`list_strings`、`search_strings`、`procedure_callers`、`procedure_callees`、`xrefs`、`procedure_assembly`、`analyze_function`、`close_binary` 全部成功，REA 没有警告，缓存发布 `projects/<key>/manifest.json` 与 `project/`。对 93 MB 的 `node.exe` 在后台导出进行中调用 `close_binary`，进程数从 1 到 0 用时 0.7 秒，没有残留的 `rea-kuna-*` 工作区，staging、trash、projects 目录为空。

**4.2 升级。** `packages/mcp/rea` 依赖 `rea-agents` `7.0.0`，`product.json` 的 `rea` 块改为 `7.0.0`、274 个工具、提交 `fc6867c5145d`。补丁换成 `patches/rea-agents@7.0.0.patch`，共 11 个文件。`6.10.1` 的补丁只改了 `dist/frida/FridaInstrumentationManager.js`，MCP 服务加载的 `dist/mcp/createServer-*.js` 内联了同一模块的另一份副本，里面有 0 处补丁标记，所以 Frida 生命周期修复在 MCP 路径上没有生效过。新补丁覆盖源码模块、CLI 分块与 MCP 打包产物里的三份副本，并包含 4.1 的三处 Kuna 改动。`apps/desktop/scripts/runtime-patch-policy.ts` 的作用域保持 `shared`，桌面运行时工程得到同一份补丁。

REA `7.0.0` 新增智能体结果预算，默认 32768 字节。`analyze_javascript_application` 的完整结果约 49 KB，默认只交付摘要，摘要不含函数名。`tests/rea.e2e.ts` 改为传 `detail: 'complete'`，断言不变。

更正一处旧记录。随包的 `rea-agents@6.10.1` 与 `7.0.0` 的 `GhidraReleasePolicy` 相同：接受 `12.x (>=12.2)`，验证过的构建是 `12.2`，12.1.x 被拒绝，因为打包的桥接代码用到 12.2 才有的四参数 `PrototypeModel.getStorageLocations`。Ghidra 下限没有随本次升级变化，不需要升级说明。REA 的 README 之前写「已验证 Ghidra 12.1.4」，与随包代码不符，已更正。Ghidra 与 Java 在本次升级后没有重新验证。

验证。`rea.e2e.ts` 1 项通过：`rea_tools` 的发现结果含 274，JavaScript 分析结果含 `addValues`。`frida.e2e.ts` 2 项通过，覆盖 Windows 本地自有目标的脚本卸载、会话关闭与连接重置后的函数恢复，以及暂停启动的目标在恢复前被插桩、未恢复的目标在关闭时释放。`vitest run apps/desktop/tests/prepare-runtime-patches.spec.ts packages/mcp/rea` 29 项通过。

**为 4.4 记下的约束。** REA 的 `auto` 不做优先级排序。`AnalysisProviderRegistry` 评估所有可用且支持该目标的提供方，恰好一个可用才选中，多于一个时返回 `ambiguous`：`Multiple analysis providers support this target. Choose one with provider_id, --provider, or REA_ANALYSIS_PROVIDER.` 随包 Kuna 之后，配置了 Ghidra 的用户在 `auto` 下打开 x86-64 PE 会得到这个错误。DSHU 因此在启动前解析 `auto`，做法与验证写在 4.4 的记录里。

**4.3 包内运行时。** `scripts/primary-runtime/lock.json` 加 `kunaVersion` 与每个目标的 `kunaArchive`、`kunaSha256`，五个摘要与 GitHub Release 资产的 digest 一致（2026-12-07 逐个下载核对）。`prepare.ts` 加 `downloadKunaRuntime` 与 `unpackKunaRuntime`，归档解到 `dependencies/kuna/{bin/kuna, LICENSE, NOTICE}`；`runtime.json` 多一个可选的 `kuna` 版本，`payloadDigest` 在带 Kuna 时计入 `kunaVersion`；`smokePrimaryRuntime` 比对 `kuna --version` 与锁定版本。`tool-workspace-dependencies` 的 `PrimaryRuntimeManifest.kuna` 是可选字段，旧清单照常可读。Kuna 的版本号是两段数字（`1.1000`），与清单里其他组件的三段版本不同，单独用一条校验规则。`workspaceKunaPath` 给出可执行文件路径，原地使用、复制安装和复用安装三条路径都校验它是普通文件；`load_workspace_dependencies` 的结果不包含它，工具输出与两端 SDK 的期望结果不变。通知清单把 `kuna` 列为独立组件。桌面载荷的冒烟要求清单声明 node、pnpm 与 kuna。

与计划的两处差异。其一，Kuna 是显式选项 `kuna: true`，只有桌面载荷请求。`python/sdk-runtime/runtime-bootstrap.mjs` 也调用 `preparePrimaryRuntime`，它的 primary 载荷带 Node，按「非 python-only 即带 Kuna」的写法会让 Python SDK 的按需下载多出 25 MB，而 Kuna 只服务于桌面的 REA。其二，没有提升 `payloadDigest` 的格式号：Kuna 通过锁定版本进入身份，不带 Kuna 的载荷组装没有变化。

验证。`tool-workspace-dependencies` 96 项、`scripts/primary-runtime` 与 `primary-runtime-preparation` 56 项通过；`runtime-notices`、`runtime-preparation`、`python-runtime-download`、`macos-runtime`、`prepare-runtime-patches` 62 项通过。`apps/desktop/tests/dev.spec.ts` 6 项失败，原因是它对 `development-app.ts` 的 mock 缺少 `developmentHarnessHome` 导出，基线同样失败。真实载荷：`prepare:primary-runtime --target win-x64 --kuna` 在本机跑通，Python、Office 往返、pip check、pnpm 与 Kuna 的版本检查通过，`runtime.json` 记录 `kuna: 1.1000`，通知清单含 `kuna` 组件的 LICENSE 与 NOTICE，载荷共 317 MB。签名：macOS 与 Windows 的签名流程都按魔数遍历整个 primary-runtime，Kuna 可执行文件自动纳入。打包时注意：本机经 HTTP 代理访问 GitHub，Node 的 `fetch` 要设 `NODE_USE_ENV_PROXY=1` 才会走代理，否则 Kuna 归档下载报 `ECONNRESET`；该归档已进入 `apps/desktop/.desktop-build/downloads`。

**4.4 接到 REA。** `ReaOptions` 与 Config 加 `kunaPath`，留空时用应用载体提供的。桌面 Host 与桌面 CLI 在设置 `DSH_REA_NODE_PATH` 的同一处写入 `DSH_REA_KUNA_PATH`（`apps/desktop-host/src/runtime-archive.ts` 的 `reaRuntimeEnvironment`，两处共用），源码启动读同名环境变量。`connection.ts` 按下面的规则给 REA 传 `REA_KUNA_COMMAND` 与 `REA_ANALYSIS_PROVIDER`。

`auto` 的解析（`launch.ts` 的 `resolveReaEngines`）。显式选择引擎时原样传给 REA，Kuna 只在选 `kuna` 时交给 REA。`auto` 下配置了 Ghidra 或 IDA 就只让 REA 看到那个引擎，否则只看到 Kuna，没有 Kuna 时与之前相同。自动选择保持转发给 REA，没有改成显式 `kuna`：目标不在 Kuna 支持范围内时（ARM64 PE、.NET 程序集等），`auto` 让样本仍可打开做字符串和布局检查，显式 `kuna` 会让 `open_binary` 直接失败。显式选 `kuna` 而没有可执行文件时，连接前报错说明原因。

连接检测。`ReaProbe.engines` 每项加 `kind`（`file` 或 `directory`），检测按它检查路径类型，不再按引擎名字判断；Kuna 只在交给 REA 时列出。设置面板的自定义运行时多一项「Kuna 可执行文件」，中英文案说明自动选择的规则。

验证。`packages/mcp/rea`、`packages/api/mode-dossiers`、`packages/client/ui-mode-materials` 与 `desktop-cli.spec.ts` 共 68 项通过。端到端用真实 REA 7.0.0 加 4.3 载荷里的 Kuna 1.1000，在 Windows 上经 DSHU 的消费端运行：自动选择的 `selection_source` 是 `auto-single-candidate`，候选里 Ghidra 与 IDA 为 `not_configured`，Hopper 为 `unsupported_host`，Kuna 被选中；对 `frida-target.c` 编译出的 x86-64 样本，`binary_overview` 报告 155 个函数，`dshu_frida_value` 的伪代码是 `unsigned int dshu_frida_value(void) { return dat_140004010; }`。`pnpm run build` 11 道门通过；`verify-config-catalog`、`verify-client-ui-i18n`、`verify-cordis-config`、`verify:dshu-primary-modes`、`verify:dshu-product-rows` 通过，配置目录由 `gen-config-catalog` 重新生成。`launch.ts` 没有未覆盖行，`connection.ts` 与 `index.ts` 的未覆盖行都在既有代码里。并行负载下 `rea.spec.ts` 的「关闭 REA 后撤下已选工具」用例出现过一次等待超时（`vi.waitFor` 默认 1 秒），单独运行与再连跑三次均通过，等待时限已放宽到 10 秒。同一轮里 `ui-mode-materials` 的 `panel.client.spec.tsx` 也出现偶发：案件工作台用 effect 把打开的文档同步进表单状态，用例在目标行出现后用同步的 `getByDisplayValue` 读目标输入框，负载下读到的是 effect 提交之前的状态。当时本机有其他 6 线程构建任务在跑，单独运行 6 次失败 4 次；改成 `findByDisplayValue` 后连跑 6 次全过。两处都在与本次改动无关的用例里。

**4.5 记录与验收。** `gen-third-party-notices` 新增「Bundled Kuna decompiler」一节，版本读 `scripts/primary-runtime/lock.json` 的 `kunaVersion`；`product.json` 的 `kuna` 块由 `scripts/primary-runtime/prepare.spec.ts` 断言与锁文件一致，两处不会各写一个版本。重新生成时一并补齐了落后的 GPL 抬头与 REA 7.0.0 带入的 `mysql2`、`dns-packet`、`mmdb-lib`、`@jitl/quickjs-wasmfile-release-sync` 等依赖行——这份文件此前从 12-05 起就与生成器不符。`docs/user/guide/dshu.md` 写了随包 Kuna、自动选择规则与「配了 Ghidra 或 IDA 时 Kuna 不出现」。

验证。`verify-third-party-notices` 通过；`gen-third-party-notices.spec.ts` 42 项、`prepare.spec.ts` 75 项通过。未完成的两项都要真实打包：签名与公证覆盖 `dependencies/kuna`，以及安装包上让模型对 x86-64 PE 出伪代码，随条目 8 收口。

### 条目 6：逆向提示词积极性

人设改成规定动作：任何样本先调一次 `rea_tools` 启用起步集，`open_binary` 打头，明确禁止「先搜目录」和「手读字节或自己调反汇编器」；写明 REA 有状态（`open_binary` 载入、reset 丢弃、换样本重开），以及调用因缺引擎失败时说明缺什么并继续。起步集只在 `packages/mcp/rea/src/starting-tools.ts` 定义一次，`rea_tools` 的描述直接引用它，所以模型不必再走一次目录发现。`tests/starting-tools.spec.ts` 断言描述按顺序列出整套、人设要求第一步启用；`tests/rea.e2e.ts` 一次启用整套，任一名不存在即失败。

验证。`packages/mcp/rea` 与 `packages/bundle/web-app` 85 项通过；REA README 中英同步并重录 `README.i18n.yaml`。待补：无密钥快照与真实会话里「第一步真的调 `rea_tools`」需要 `DEEPSEEK_API_KEY`，没有 key 时登记为待补，SKIP 不算通过。

### 条目 7：官方 headless 导出命令

`apps/desktop/src/headless-export-entry.ts` 把 `app.asar/dsh` 与 `resources/runtime` 复制到目标目录，再写 `bin/dsh`（POSIX）与 `bin/dsh.cmd`。发布分两步：先写 `<out>.partial`，全部就位后改名成 `<out>`；目标非空、或残留上一次的暂存目录时拒绝，失败时删掉暂存，所以不会留下半可用的树。启动器 `apps/desktop/cli/export-headless` 与 `.cmd` 由 `prepare-cli.ts` 拷进 `runtime/cli/bin`，tsdown 新入口由 `prepare-runtime.ts` 复制成 `runtime/cli/export-headless.js`。

导出的布局不需要改 `apps/desktop-host/src/cli.ts`：它从自身位置推出 `runtimeDir`（`<out>/dsh`），`runtimeArchivePath` 返回 undefined，于是支撑目录就是 `<out>/runtime`，primary-runtime、pnpm 与 Node 都按原路径找到。

验证。`apps/desktop/tests/headless-export.spec.ts` 5 项（POSIX 上真跑一次导出后的 `bin/dsh`）、`cli-launcher` 2 项、`runtime-preparation` 14 项、`desktop-cli` 3 项通过；`docs/user/guide/dshu.md` 新增「无界面运行」并与常见问题互链。载荷冒烟：用 12-05 打包留下的 `apps/desktop/.desktop-build/targets/win-x64` 搭出 `app.asar/dsh` 与 `runtime` 两个入口，跑真实导出。第一次冒烟暴露一处缺陷：`cpSync` 默认把链接当链接复制，导出目录里的 `runtime` 成了指回安装目录的 junction，换机器就断；改成 `dereference: true` 后重跑，导出里 0 个链接、`dsh` 与 `runtime` 都是实目录（共 1.16 GB），`bin/dsh.cmd --version` 输出 `2026.12.05.0`，`web --no-open` 起服务后带 token 取首页返回 200、49,429 字节。`headless-export.spec.ts` 补了链接必须被展开的用例（POSIX 上运行）。待补：安装包上的导出验收（`--version`、`web --no-open`、四个预设不带 `broken`）随条目 8。

### 条目 8：发版（进行中）

已做：发行正文草稿 `发布稿/Release-下一版.md`（安装包表与校验表留给 `deliver:github`）；HANDOFF 的下一正式版说明与关联 Issue 表按当前提交回填，#42 登记为 #40 的同一缺陷在已发布包上的复报。

试跑与阻塞（2026-12-07）。本机 `package:win:x64:unsigned` 在工具链预检停下：VS 18 缺少 Spectre 缓解库，`error MSB8040`，没有产出安装包。三台打包机同样不可用：`ssh dgxspark` 解析到 `127.0.0.1` 并被 publickey 拒绝，Mac Studio 与 yynicepc 没有可用通道。签名证书、`DEEPSEEK_API_KEY` 与上传权限也都在外部；这些到齐前不能宣称发布完成。

**Windows 打包打通（2026-12-07）。** 按本机算力不足的指示，改在 `blue`（`192.168.10.104`，8 核）上打包：补齐 MSVC 14.44 的 Spectre 缓解库（VS 安装器在 SSH 下只以 UI 模式启动，改为从官方 VSIX 载荷取 `lib\spectre\{x64,x86}`）、用浅 bundle 传源码、预置载荷与 electron-builder 缓存、用载荷自带 Python 跑 node-gyp。`package:win:x64:unsigned -- --build-version 2026.12.07.0` 出包成功：458.3 MB，sha256 `384953d8…c8a08`，打包自带的四预设、版本匹配、Host 启动、Office 往返与 ConPTY 长路径检查全过，包内 `export-headless` worker 与启动器齐全。步骤写进[远端打包手册](2026-12-07-remote-packaging-runbook.md)。这是未签名的单平台测试包，不构成发布。

**五个安装包（2026-12-07）。** 按平台归属分别打包，全部 unsigned：

| 平台 | 打包机 | 文件 | 大小 | SHA-256 |
| --- | --- | --- | --- | --- |
| Windows x64 | `blue` | `…-win-x64-unsigned.exe` | 458.3 MB | `384953d8…c8a08` |
| Linux x64 DEB | `red`（Debian 13） | `…-linux-amd64-unsigned.deb` | 450.5 MB | `d97d3721…e7a30` |
| Linux x64 RPM | waterrun 跳板机（Rocky 10.2） | `…-linux-x86_64-unsigned.rpm` | 374.2 MB | `390fa75f…fe87` |
| Linux arm64 DEB | `dgxspark` | `…-linux-arm64-unsigned.deb` | 412.5 MB | `5b62a13c…93cd` |
| macOS arm64 DMG | `yymacstudio` | `…-mac-arm64-unsigned.dmg` | 393.2 MB | `8485e60f…216f` |

macOS 另出更新 ZIP `…-mac-arm64-unsigned.zip`（514.7 MB，`46c9ff0b…a737`）与 blockmap（`a219bd98…3444`）。五处打包自带的检查都过：四预设可见无缺项、CLI 与主载荷版本 `2026.12.07.0` 一致、Host 启动、Office 往返。产物收在本机 `%USERPROFILE%\DSHU-Deliveries\20261207\`。

打包机上遇到的两类问题都靠预置解决：nodejs.org 在 Rocky 上不可达（`curl` 失败），把锁定摘要的 node/python/kuna 归档放进 `.desktop-build/downloads/<sha256>`；macOS 的 Electron 与 `dmg-builder` 依赖 npmmirror 与缓存目录，同样提前放好。dgxspark 第一次打包在下载阶段超时，预置后重跑通过。

提交差异：Windows 包出自 `723b3cee`，其余四个出自 `6b294b52`，两者只差文档。正式发版要改 `product.json` 的版本号，从同一提交重打五个包。
**已发布（2026-12-07）。** `v2026.12.07.0` 上线，12 个资产：五个安装包、macOS 更新 ZIP 与两个 blockmap、四个 `latest*.yml`。正文用操作者定稿的五行说明，安装表与 SHA-256 由 `deliver:github` 生成，发布前删掉了签名包专用的「应用内检查更新」一句。两处与计划不同的地方：Windows 包构建于 `723b3cee`，其余四个于 `6b294b52`，只差文档，未重打；Linux x64 的 DEB 与 RPM 取 Rocky 打包机同一次运行，因为 `latest-linux.yml` 的摘要必须与上传文件一致。公开 Issue 只剩 `#29`。