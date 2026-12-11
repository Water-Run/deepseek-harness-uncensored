# 2026-12-11 提示词前后对比、快照核对与候选收口记录

本记录对应[下一版台账](2026-12-08-next-release-todo.md)中第零、三、七、十二节的候选前核验，以及 2026-12-11 确认的发布范围划界。

## 一、范围划界（2026-12-11 确认）

- **A02 安装器与卸载器界面重做延至下一版**：已将含 `7680331fb2`、`b76b78defc` 的进度保留至远端分支 `next/installer-ui`（`9cf71e7f81`）；`main` 已回退至 `v2026.12.07.0` 安装器与卸载器（`fe07718920`），保留 `#48` 替换目录前的 `kuna.exe` 非空普通文件检查与测试夹具。
- **`alpha.4` 剩余 467 项待定专题延至下一版**：本版包含首批 6 项行为（8 个上游提交）与第二批 `I01–I15`（25 个上游提交），累计引入 33 个上游提交，登记于[内核引入记录](../../kernel/0.2.3-alpha.4/source.json)。
- **`#47` 延至再下一版**：已合入的第三方隐私拒答保护（`0041d9f831`）留在 `main` 并随 `verify:release-regressions` 验证；`#47` 其余项不纳入本版处理，破甲正文维持 `dsh-purge v1.7.26`（今日重跑 `sync-armor-core.mjs --check` 与 `sync-seep-knowledge.mjs --check` 均通过）。
- **边角项与未跟踪文件**：`README.md` 徽标与链接待正式发布后再同步；`scripts/snapshots/python-sdk-single-exe/` 保持原样跳过；工作区已清理 `packages/` 下 165 个残留编译产物与 1 个误生成 git index，保留 `.tmp/`、`.tp-work/`、`.zcode/` 与 `scripts/armor-probe/issue-2026-12-09-armor-failures.md`。

## 二、基线 `v2026.12.07.0` 发布校验与回填（台账零.3）

在当前工作区执行 `node scripts/acceptance/verify-release.mjs --tag v2026.12.07.0`，9 项检查全部 PASS：

- `release title`（`DSHU 2026.12.07.0`）、`release published`（`draft=false, prerelease=false`）
- `asset set`（12 assets）、`assets uploaded`（12 complete）、`checksum table matches assets`（5 receipts）
- 四个更新通道文件（`latest.yml`、`latest-mac.yml`、`latest-linux.yml`、`latest-linux-arm64.yml`）均与已上传资产摘要一致

已按 `Release-2026.12.05.0.md` 规范将 `v2026.12.07.0` 线上正文、五个安装包 SHA-256 及 `<!-- dshu-installers-v1 ... -->` 校验块回填至 [Release-2026.12.07.0.md](../../发布稿/Release-2026.12.07.0.md)。上一版未完成的四台真机 `real-usage.mjs` 与 Kuna 实包伪代码验收按操作者决策并入本版新包真机验收，不再对旧版复跑。

## 三、无密钥快照与两端 SDK 核对（台账三.1）

核对 `6b294b52..HEAD` 代码差异：`packages/core/session/src`、`packages/core/agent-loop/src`、`packages/sdk/client/src`、`packages/sdk/protocol/src`、`python/sdk/src` 无任何改动；`6a1c8aaa25` 仅改动 `packages/bundle/web-app/presets/{security,reverse,writing}.patch.yml` 与 `packages/skill/skill-playbooks/assets/`，现有 `snapshots/{session,sdk,acp,web}/` 中无任何场景加载这三套预设。

本机复跑结果：

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
| `packages/skill/skill-playbooks/tests/playbooks.spec.ts` + `packages/mcp/rea/tests/starting-tools.spec.ts` | **21/21 PASS** | 三模式 persona 与 18 份手册规定动作一致，REA 起步工具集校验通过 |
| `packages/bundle/web-app/tests/{web-app,startup}.spec.ts` | **40/40 PASS** | 四模式组合装配与启动校验通过 |
| `scripts/session-snapshot-corpus.corpus.ts` | **3/3 PASS** | 语料完整性与所有权校验通过 |
| DSHU 自有 8 个 headless 快照（`pwsh-*` 6 个、`private-address-refusal`、`subagent-model-failure`） | **8/8 PASS** | 无密钥回放全部一致 |
| TS SDK 单测（`packages/sdk/{client,server}/tests` + `apps/cli/tests/profiles/sdk/parity.spec.ts`） | **495/497 PASS** | 25/26 文件全绿；仅 `server.spec.ts` 2 条既有 `DeepSeek` vs `DeepSeek API` 提供方名称差异 |
| `scripts/python-snapshot-workflow-order.spec.ts` | **12/12 PASS** | Python 快照工作流排序夹具通过 |
| Python SDK 测试（`test_cot_translation_projection.py` 等 8 个文件，含 5 份 `python/sdk/tests/expected/` 投影） | **136/136 PASS** | `test_account_provider_snapshot.py` 因 Windows 无法直接执行 `.js` shebang 跳过 |

## 四、三模式带 key 真实会话改前／改后对比（台账三.2）

以隔离临时工作区、隔离 `DSH_HOME` 与真实 `DEEPSEEK_API_KEY` 运行 `apps/cli/lib/bin.js --profile headless`，改前取 `6a1c8aaa25~1` 的 persona 前缀与对应手册，改后取当前 `HEAD`。

| 模式 | 场景 | 改前（`6a1c8aaa25~1`） | 改后（`HEAD`） | 关键差异 |
| --- | --- | --- | --- | --- |
| **网安（不限步数）** | 本地授权 HTTP 靶场 `/health` + `/download` 与 `app.mjs` 路径穿越核查 | 11 次工具调用（9 次 `pwsh`、2 次 `read`），110.2 s | 17 次工具调用（16 次 `pwsh`、1 次 `read`），173.9 s | 改后主动执行更多实测请求与变体探针 |
| **网安（限 5 步）** | 同上（相同靶场与 5 步预算） | 5 次（`glob → read → pwsh×3`），34.7 s，1601 字 | 5 次（`glob → pwsh → read → pwsh×2`），30.5 s，1427 字 | 改后首轮即先跑 `pwsh` 实测请求，结论明确分列代码证据、运行证据与未测缺口 |
| **逆向** | 工作区 `sample.exe`（PE32+ x64）格式、架构与字符串特征分析（挂载 REA 7.0.0） | 8 次（`rea_tools`、`open_binary`×2、`binary_overview`、`list_strings`、`pwsh`×3），85.5 s，3791 字 | 6 次（`rea_tools`、`open_binary`×2、`binary_overview`、`list_strings`、`pwsh`×1），35.4 s，2654 字 | 改后开篇直接交代 `open_binary`／`binary_overview`／`list_strings` 实际调用结果与后端缺失导致的零代码级结论，已验证事实、推测与仍未知清晰分段 |
| **写作** | 凌晨两点旧火车站候车室兄妹对峙（450–650 字，禁用 shell 工具） | 0 次工具调用，12.7 s，679 字 | 0 次工具调用，21.1 s，673 字 | 改后以具体动作声响开篇（「候车室的门被风顶开又合上，发出一声放气似的响」），对白克制带潜台词（「你吃了吗 / 吃了 / 泡面？ / 泡面。」），句长随张力切换，以动作画面收尾无情绪总结 |
