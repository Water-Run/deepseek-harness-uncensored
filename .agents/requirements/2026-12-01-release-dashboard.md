# DSHU 下一版进度总表（2026.11.29.0 → 2026.11.30.0）

> 基线：`v2026.11.29.0`（已发布）　目标：`2026.11.30.0`（未发布）
> 更新于 2026-12-02。`main` 使用 `0.2.3-alpha.2`。仓库已保存可复验的 `0.2.3-alpha.3` 候选。
> 每个「证据」栏都是可在仓库里直接查到的文件或命令，不写"已完成"而不给位置

## 总览

| 板块 | 进度 | 状态 |
|---|---|---|
| 五条计划 | `████████████░░░` **4 / 5** | 条目 5（内核 alpha.3）未完成 |
| 附带修复 | `███████████████` **3 / 3** | 预算重置、误判收紧、余额曲线 |
| 平台交付 | `█████░░░░░░░░░` **1 / 3** | 仅 Windows |
| 内核升级内部 | 候选已固定 | 补丁可还原至清单记录的 Git 树。主线集成和发行验收待完成 |
| **发布就绪** | `███████░░░░░░░` | 卡在条目 5 + 平台包 |

## 一、五条计划逐条

| # | 计划项 | 实际交付 | 代码证据 | 状态 |
|---|---|---|---|---|
| 1 | 旁问底栏零值读数 | 侧栏底部轮次/步数、Token、缓存命中在首个回答前也显示零值，与主对话一致 | `packages/client/ui-settings-account/src/client/SessionSpending.tsx` | ✅ |
| 2 | 破坏性操作条款独立成附加段 | 新增 `prompt-appends` 插件，把最高优先级条款从破甲正文拆出（文本逐字未改），可单独关闭而不动破甲 | `packages/context/prompt-appends/`、`packages/bundle/base/cordis.patch.yml` | ✅ |
| 3 | 修复 #33 网安模式拒答 / #30 写作模式拒答 | 拒答识别改为**分窗**：头 220 字符 + 尾 400 字符；中间引用的拒绝语不再误触；半交付单独成档并参与重试；三档臂全开，每轮 3 次、每会话 6 次 | `packages/guard/refusal-retry/src/classify.ts`（`HEAD_CHARS = 220`、`TAIL_CHARS = 400`、`PARTIAL_CHARS`） | ✅ |
| 4 | dsh-purge 内核 pin 升级 | 升级到分社区版 **v1.7.25**，核心提示词与社区版逐字一致，`sync-armor-core --check` 校验 4 个片段 | `product.json` 的 `purge.version/tag/commit/sha256`、`scripts/sync-armor-core.mjs` | ✅ |
| 5 | **DSH 内核升到 `0.2.3-alpha.3`** | 已固定候选源码，待整合主线设置页更新并验证最终构建 | [候选清单](../../kernel/0.2.3-alpha.3/source.json) · [主线版本](../../product.json) | 待合入 |

### 条目 5 的内部进度（本会话的主要工作）

| 子项 | 现状 | 证据 |
|---|---|---|
| 合并冲突 | ✅ 999 个全部解决 | `.agents/TODO.md` 记录 |
| alpha.3 候选 | 已核对清单和补丁。补丁应用到清单指定的上游提交后，Git 树与清单一致 | [候选清单](../../kernel/0.2.3-alpha.3/source.json) · [补丁](../../kernel/0.2.3-alpha.3/dshu.patch) |
| 主线版本 | `0.2.3-alpha.2` | [产品版本](../../product.json) |
| 主线集成 | 待整合设置页更新并重新固定候选源码 | 最终候选的锁文件和 Git 树 |
| 构建与客户端回归 | 待对最终候选验证构建及 `ui-chat`、`ui-conversation` 和设置页行为 | `build:artifacts`、`build:check` 和对应测试 |

## 二、附带修复（发布稿里有、五条计划外）

| 项 | 内容 | 证据 | 状态 |
|---|---|---|---|
| 每轮预算重置 | `maxPerTurn` 此前退化成「每个对话终身 2 次」，第三次起保护失效；现每轮重算，会话上限 6 次才是长跑护栏 | `packages/guard/refusal-retry/` | ✅ |
| 收紧误判 | 尾窗只认第一人称拒绝行为（我不能/我无法/I cannot…），「抱歉，补充一句」「Sorry for the inconvenience」和代码块里的 `I cannot help` 不再触发昂贵请求 | 同上 | ✅ |
| 余额曲线垂直跳变 | 充值/增额画成水平延伸 + 一次垂直跳变，不再出现斜线；密集采样下的小幅递增合并为一次跳变 | `packages/client/ui-settings-account/src/client/`（AccountSection / spending） | ✅ |

## 三、平台与发布资产

| 项 | 状态 | 说明 |
|---|---|---|
| 版本号 | `2026.11.30.0`（`product.json`） | 与上游 `0.2.3-alpha.2` 声明不一致，待条目 5 |
| Windows x64 安装包 | ✅ | `DSHU-Installers/2026.11.30.0/…win-x64-unsigned.exe`，424 MB，SHA-256 `ae501f5f…d86f` |
| macOS 安装包 | 🔴 未产出 | 发布稿写「macOS 与 Linux 包待补」 |
| Linux 安装包 | 🔴 未产出 | 同上 |
| 应用内更新 `latest.yml` | 🔴 未生成 | 与 Release 一同发布 |

## 四、发布前必须做完的事

### P0 版本身份

- 在整合主线设置页更新后，重建 alpha.3 补丁并验证候选 Git 树。
- 候选合入时同步 `product.json` 的 `upstreamVersion` 与 `upstreamCommit`。

### P1 客户端移植收尾

- 在最终候选运行 `build:check`，按改动范围覆盖客户端相关回归。
- 已知功能缺口 9 处：压缩预览请求流程、重试行剩余形态、草稿召回、`quota-notice` 的 facet 三相缺失、`draft` 保留面、`CurrentVersionRow` 拆分、`ComposerBarProps` 泛型收窄、`SessionInputDeps` 两个缺失依赖、`ConfigLedger.sections`。

### P2 待拍板

- `ui-connector-account`（Host 远程不在本仓，8 项）：补齐还是排除。
- `ui-schedule` 33 键 × 8 语言等文案：本版补齐还是列入已知限制。
- 上述 9 处功能缺口哪些属于本版必交付。

### P3 质量门与交付

- `typecheck` → `build:artifacts`（九门）→ `build:check`。
- 全量 `test`、`test:coverage`、`test:expected`、`test:gui`。
- `test:snapshot`：164 条系统提示夹具需按 alpha.3 重录（`record` 需密钥；`refresh` 会写入未净化路径，禁用）。
- `lint` / `hygiene` / `duplication`。
- macOS 与 Linux 安装包、`latest.yml`。

## 五、已知限制（要写进发布说明）

- 服务商侧直接以 `CONTENT_REFUSED` 结算的轮次不会重试——该事件在产生回答前就结束该轮，本版没有接缝能重开它。
- 若条目 5 继续延后，本版仍是内核 `0.2.3-alpha.2`，需在发布说明中明确写「未包含」。

## 六、验证链（上次全绿时的口径）

`.agents/TODO.md` 记录条目 1–4 完成时的验证：**1,424 项单测通过 → `typecheck` 五门全绿 → `build:artifacts` 九门全绿（373 个客户端产物）**。条目 5 合入后需重跑同一套。

## 七、复现方式

```powershell
# 版本与 pin
Get-Content product.json
Get-ChildItem kernel

# 内核移植：类型与按包分布
cd D:\Coding\dshu-kernel-alpha3-20261130
npx tsc -b tsconfig.client.json --pretty false --force

# 运行时基线
npx vitest run packages/client/ui-chat
npx vitest run packages/client/ui-conversation

# 条目 3 的分窗常量
Select-String -Path packages/guard/refusal-retry/src/classify.ts -Pattern 'HEAD_CHARS|TAIL_CHARS|PARTIAL'
```

## 本地 Windows 安装包

本地已有 `2026.12.02.0` Windows x64 未签名安装包。文件的 SHA-256 为 `7db79e23e80936347c3bfcbd82d90c9062a1f0c7d2b1fb31f548610e1a86120c`。安装和启动验收待完成。GitHub 最新正式发行版仍为 [`v2026.11.29.0`](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.11.29.0)。
