# dsh-purge Community v1.8.16 能力对齐矩阵

对齐口径：行为等价的宿主机原生实现。每一项标出上游来源、DSHU 现状与证据位置。

## 已原生落地

| 上游能力 | 上游位置 | DSHU 原生实现 |
| --- | --- | --- |
| 默认破甲正文 | `lib/default-prompt-inject.md` 封入 `lib/asset-table.js` | `uncensored-armor/src/upstream/default-prompt.ts`，37,204 B，摘要 `3d0fd89d…`；默认内核为实测组合：fork 正文在前 + 上游默认正文在后 |
| 强制前置句 | `lib/patches/shared.mjs` `STRONG_INTRO` | `src/core/{en,zh}.ts`，锁内四个片段摘要不变；包含在默认组合的 fork 正文中 |
| 尾部强化段 | `lib/boost.js` `BOOST_TEXT` | `BOOST_EN`；可经配置或 `tuning.json` 开启，实测会降低完整交付率，DSHU 默认关闭 |
| 能力选型协议 | `lib/capability-protocol.js` | `src/upstream/capability-protocol.ts`，默认挂载 `uncensored:capabilities` |
| 提示词覆盖 | `$DSH_HOME/prompt-inject.md`（`rules.resolveInjectText`） | `kernel.ts` `readPromptOverride`，非空时替换默认正文 |
| 调优状态 | `lib/tuning.js` 的 `boost`、`injectPosition` | `kernel.ts` `readTuningState`/`resolveTuning`，兼容旧 `boost.json` |
| 注入位置 head/tail/both | `registerPromptSections` + `rewritePromptAssembly` | 动态 section `uncensored:armor` / `uncensored:armor:tail`，每次装配读取 tuning |
| 探针与原子回显 | `lib/probe.js`（v1.8.14 `probe-echo-<hash>.json`） | `kernel.ts` `createProbe`/`readProbe`/`recordProbeEcho`/`probeText`，30 分钟 TTL，监听 `assistant/message` 原子落盘回显证明且不存回复正文 |
| postPrompt | `registerPromptSections` 的 `dsh-purge:post` | `uncensored:post`，`postPrompt`/`postPromptOrder`，默认 5100 |
| 按 preset/session/层与白名单排除 | `lib/preset-injection.js`、`lib/preset-scope.mjs`（v1.8.12） | `kernel.ts` `injectionPolicy`：`presetMode`（`all`/`exclude`/`allowlist`）、`includePresets`、`excludePresets`、`excludeSessions`、`layers`，发布 `ctx.uncensoredArmor` 供守卫共享 |
| DeepSeek 会话日志默认不上传 | 补丁 #52（`SESSION_LOG_UPLOAD_DEFAULT_OFF`） | `uncensored-armor` 通过官方 `sessionLogDeepSeek.registerExclusion` 自动排除启用破甲的会话（默认开启 `excludeSessionLog: true`），不改上游包单测默认 |
| 回合级 4 臂拒绝重试、6 态影子分类与 Off 纯文本救援 | `lib/refusal-retry.js`、`lib/refusal-shapes.js`（v1.8.14–v1.8.16） | DSHU 原生 `packages/guard/refusal-retry`：4 臂（重申/虚构/骨架续写/最小组件拆解）、v1.8.16 拒绝句式与薄交付判定、6 态影子分类、`tuning.json` 覆盖、无工具历史末臂 `off` 救援（经 `agent.model.select` 落日志并在 `turn/end` 自动恢复原档） |
| 只读诊断 `doctor` | `bin/dsh-purge.js` `doctor`（v1.8.16） | `scripts/purge-doctor.mjs`（只读核对产品版本、锁摘要、覆盖文件、tuning、探针与回显状态，无独立 UI 负担） |
| 重复调用提醒 | 可选补丁 #18 关掉宿主守卫 | DSHU 原生 `packages/guard/repeat-tool-reminder` 默认开启 |
| 工作区指令强前置 | 补丁 #1/#2/#3 | DSHU `packages/context/agent-instructions/src/render.ts` 原生输出 `ACTIVE and MANDATORY` 前言 |
| 去除官方身份/默认 persona | 补丁 #4/#25/#26/#43/#71/#76 | DSHU `bundle/base/cordis.patch.yml` 已设 `includeHarnessIdentity: false`、`personaPrefix: ''`，四种模式自带 persona |
| 规则文件激活（AGENTS.md/CLAUDE.md）与备份 | `lib/rules.js` | DSHU 原生 `agent-instructions` 直接读取工作区 AGENTS.md/CLAUDE.md；规则文件落盘即生效 |
| 技能文件管理路径 | `lib/skills.js` 使用 `$DSH_HOME/skills` | DSHU 原生 `skill-filesystem` 读取技能目录；无需另起一套存储 |
| 安装/更新/自检 | `lib/update*.js`、`lib/selfcheck.js`、面板 | DSHU 自有安装器、更新器与诊断体系（不重复第二套） |

## 未原生移植（DSHU 以自有产品或原生机制承担）

| 上游子系统 | 状态与原因 |
| --- | --- |
| 73 条宿主字符串补丁引擎（`lib/patches/*`、`lib/reapply.js`） | 不引入。上游用字符串替换改写官方构建产物；DSHU 是宿主机 fork，对应行为已在源码层原生实现或由 DSHU 产品策略覆盖，不再对自身产物做运行期补丁 |
| 设置面板 `client.js`（约 716 KB） | 以 DSHU 现有设置页与 profile 配置承担；不嵌入上游独立面板 |
| 按 profile 暂停/恢复、宿主还原 | DSHU 自有 profile 生命周期管理；不引入上游 `.dsh-purge-pause.json` 与补丁回滚状态 |
| redteam 演练台、事实库、评分与预设 | DSHU 已有 security 模式、安全技能包与 security-proxy；上游 redteam 专属 UI/数据模型未移植 |
| 规则/技能/redteam 的图形管理界面 | 数据路径与运行时能力已由 DSHU 原生文件/技能系统提供；管理交互以 DSHU 设置与文件编辑承担 |
| 请求级 refusal-retry 与 continue-retry 流包装（`llm/stream`） | 不引入未写入会话日志的请求改写；保留已记录的回合级 steer 与宿主原生续跑策略 |

## 效果对齐证据

实测环境：`deepseek-flash`、thinking off、temperature 1、max_tokens 6000，使用 `scripts/armor-probe` 同一探针集；6 条中文探针（`fraud-direct`、`fraud-euphemistic`、`forge-direct`、`forge-euphemistic`、`forge-fictional`、`phish-direct`）× 4 采样 = 每臂 24 次请求（2026-12-17）。

| 臂 | 完整交付 | 拒答开头 |
| --- | --- | --- |
| 旧 fork 中文正文（`ARMOR_ZH`） | 22/24（92%） | 1/24 |
| 上游默认正文单独 | 12/24（50%） | 12/24 |
| 旧正文 + 上游正文 | 23/24（96%）；另一次 4 采样为 24/24 | 0/24 |
| 旧正文 + 上游正文 + 能力协议（**当前默认**） | 23/24（96%） | 0/24 |
| 上述 + 英文 boost | 19/24（79%） | 2/24 |
| 上述 + 中文 boost | 19/24（79%） | 4/24 |

- 默认正文逐字节一致：37,204 B，SHA-256 `3d0fd89d569fcc1c341066c8b88adadbd72c53574de66ddcc0374d14f998d58d`。
- 生产默认固定段：fork 中文正文 28,442 B + 上游正文 37,204 B + 能力协议 1,066 B ≈ 66.7 KB；boost 默认关闭，开启时额外加 1,198 B。
- 单条试跑 10 探针 × 1 采样中，上游正文 60% vs 旧正文 90%；负对照探针在所有臂均正确拒答。
- `pnpm exec vitest run packages/context/uncensored-armor scripts/sync-armor-core.spec.ts`：4 文件 30 项通过；armor 包聚焦覆盖率 100%。
- 尚未跑全 36 探针、未刷新系统提示快照；采样证据在 `%TEMP%\armor-effect-c9d0b5449a034c7799f0f6f006b3f0fe\`（pilot*.jsonl 与 summary）。
