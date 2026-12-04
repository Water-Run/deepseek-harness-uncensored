# DSHU 源码整合接盘（2026-12-03）

GitHub 与本地的唯一分支 `main` 已同步到 `defbc09364`。主线 `product.json` 记录 DSHU `2026.11.30.0` 和内核 `0.2.3-alpha.2`。主工作树另有 alpha.3 候选改动。[GitHub 主线](https://github.com/Water-Run/deepseek-harness-uncensored/tree/main) · [整合台账](2026-12-01-release-dashboard.md) · [原候选源码清单](2026-12-02-alpha3-source-inventory.md)

## 12 月 3 日下午的检查点

| 位置 | 内容与验证 |
| --- | --- |
| 主线 `0191bc2518` | 支持按持久化类型根登记和更新。同一记录中未选中的类型保留此前的模式和兼容性决定。V4 的动作卡片与工作目录记录已登记。四个测试文件共 148 项通过，主线完整构建通过。完整兼容检查仍列出另外 9 个待确认的根。 |
| 主线 `db093cf078` | 按用户选择，在主列表、“更多”、包详情和行详情中隐藏持久终端。Host 继续列出已安装的组合包。主线 5 项定向组件测试、1 项独立的真实浏览器验收、完整构建和推送前类型检查通过。 |
| 主线 `96931d8adb` | 缺失插件包使用独立测试配置。Windows 上分别单独执行清除缺失包和完整插件列表的浏览器验收，两项只读快照回放均通过。 |
| 主线 `defbc09364` | V4 会话类型保留旧准入审计事件中缺失的目标及对端字段。42 项编解码与审计测试通过，v2026.11.24.3 与主线之间的普通、zstd 两种会话均完成写入、续写、重开和旧版回读。完整构建及推送前类型检查通过。主线完整持久化检查列出另外 8 个未确认根。 |
| 本地 alpha.3 | Host 和 Client TypeScript 均通过。会话保留、状态插件生命周期和界面定向回归 153 项通过，插件管理组件 175 项通过。SQLite 与 V4 回归 527 项通过、11 项跳过。压缩锁等待、并发写入与工作线程失败各自有独立夹具。 |

标题请求已经单独核对。`session-title-after-turn` 含 1 条 V4 标题请求，`session-title-stability` 含 4 条。将快照的工作目录、序号和时间补为物理日志字段后，主线与候选读取端都完整保留了这 5 条请求的数据。两份源码各通过 17 项标题提供方测试。Windows 上两条完整 SDK 只读回放均报告差异，包括 `clientTimeZone`、系统消息段和 Windows 专用技能，日志见 `.artifacts/handoff-1203/title-sdk-recorded.log`。这 5 条历史请求都来自 `dsh-session-title-llm`；声明中的 `Message[]` 还涵盖其他来源，相关类型根仍待兼容性评审。

候选持久化历史已能独立校验。`2026-12-02-dshu-alpha3-integration` 是未提交的草稿，其中会话头与既有确认重复。已对照 Git 对象保全该草稿、与内部声明相同的第二份旁问文档和导致重复声明的未跟踪编译产物，存放在 `.artifacts/handoff-1203/unpublished-history-5d5c1224831e4b4ea9e652cbf7f16125`。已发布的记录及旁问模式快照均保留。

候选与 v2026.11.24.3 读取端分别回读四份已保存的 V4 会话，覆盖系统消息来源元数据的四种已存组合。6 条系统事件的数据逐项保留，两端对每份会话推导出的消息角色和正文一致。另有 3 项旧数据回归通过。该类型已在候选中[单独登记](../persistence/changes/2026-12-03-system-message-source.md)。全量检查仍报告 7 个待确认根、62 处差异，结果见 `.artifacts/handoff-1203/alpha3-after-system-source.json`。

候选树含有上游 alpha.3 全部 419 个工作区包路径。会话面板已对齐上游包版本、React 19、依赖声明，以及空分区的显示和拖拽规则。105 项组件测试全部通过。按同一工作树重建面板、聊天区和会话区后，`apps/web/tests/session-panel-layout.e2e.ts` 的 Chromium 只读回放通过，包括工作目录显示、桌面停靠与调整宽度、390 像素窄屏覆盖层和关闭后的焦点恢复。运行日志见 `.artifacts/handoff-1203/alpha3-panel-browser-updated.log`。

索引最初的本地恢复引用为 `refs/local-backup/dshu-20261203-integration`。本轮候选工作副本保存在 `refs/local-backup/dshu-20261203-verified-source`。可以用 `git show <引用>:<路径>` 读取备份中的文件。定向检查日志位于 `.artifacts/handoff-1203`。完整 alpha.3 源码、安装包和更新元数据仍待验收。

## 已推送的成果

| 范围 | 主线证据 |
| --- | --- |
| 阅读状态 | `469d7e8bd4` 在永久删除会话时清理 Host 和浏览器阅读记录，并拒绝删除期间迟到的冷会话查询。53 项单测、2 项 Web 验收、完整构建和推送前类型检查通过。 |
| 文件、消息与推荐 | `54928f08d3` 统一文件菜单和侧栏预览的目录解析。`5ac819f97b` 接通动作卡片与插件推荐接口。`b2c32aa0df` 补齐两条推荐回放。`19bb299778` 恢复跨会话消息的收发日志比对。 |
| 工作目录 | `7c4424d37e` 用 Windows Headless 回放核对切换目录、文件读写、PowerShell 读取及最终工作区。全仓快照目录的 3 项检查均通过。 |
| 交互和恢复 | `6aafa3c0c8` 保留待发附件。`08b7e9ccfa` 接入定时任务推荐。`7288c23469` 补齐输入栏扩展类型。`095d2a29c3` 接入插件设置分区。`c4acff7a0a` 按需读取旧压缩摘要。`4cae332b72` 和 `f3da001ca5` 覆盖 V4 和 V3 旁问日志兼容。 |
| Windows 误删防护 | `afbf61c30f`、`9e5891be0f`、`4ae61a8b88`、`462843cd4d` 覆盖 PowerShell 内置只读变量赋值、受保护根、通配符以及本地 junction 和符号链接。历史事故报告位于 `D:/Coding/incidents/2026-12-02-用户目录误删事故说明.md`。 |

## 上午暂停时的本地改动

主工作树和从 `469d7e8bd4` 分离检出的验证副本 `.artifacts/main-baseline-4da527d-eca1ede4`，各有以下 5 个文件的未提交改动。主工作树还保有原 alpha.3 候选的大量已暂存内容，接手时按文件核对索引、工作树和 `HEAD`。

- [持久化确认工具](../../scripts/persistence-changes.ts) 为 `--record` 和 `--update` 增加可重复的 `--only-root ROOT`。完整检查依旧核对全部根，会话格式升版须一次覆盖所有变更。
- [确认工具测试](../../scripts/persistence-changes.spec.ts) 验证分批登记和更新、未登记根仍使完整检查失败、无效范围在写入前被拒绝。
- [V4 编解码测试](../../packages/session/session-format-v3-to-v4/tests/codec.spec.ts) 验证当前 Reader 接受 `action-cards/decision` 和 `workspace-root/change`，缺少对应词表的 Reader 拒绝这些必读事件。
- [英文操作说明](../../docs/cookbook/reviewing-persistence-type-changes.md) 和[中文操作说明](../../docs/cookbook/reviewing-persistence-type-changes.zh.md) 已补参数说明。双语配对记录、构建检查和提交检查待做。

以下定向测试在验证副本上通过，4 个文件共 148 项。动作卡片和工作目录的正式兼容确认尚未生成，这 5 个文件的改动待提交。

```powershell
pnpm exec vitest run scripts/persistence-changes.spec.ts packages/session/session-format-v3-to-v4/tests/codec.spec.ts packages/session/working-directory/tests/stored-changes.spec.ts packages/interaction/action-cards/tests/projection.spec.ts
```

## 待接续的缺口

| 项目 | 当前证据和接续验收 |
| --- | --- |
| 会话持久化确认 | `pnpm --silent run verify-persistence-changes --json` 在干净的 `469d7e8bd4` 上以 `stale-artifacts` 退出，列出 11 个事件根、34 处差异，其中 13 处需要兼容评审。先完成两个已覆盖事件的双向兼容说明与生成记录，再核对其余差异。候选索引已有 `2026-12-02-dshu-alpha3-integration` 的双语草稿，须按选定源码的摘要和实际证据重新核对。冻结的 V4 检查点及旧会话原件按[持久化规则](../persistence/README.md)保留。 |
| 定时任务外部输入 | 候选的源投递验收报告 `test.service.submit is not a function`。复验入口是 `packages/schedule/schedule/tests/source-delivery.spec.ts`。恢复 API 时核对投递、拒绝、重复投递及持久化恢复。 |
| Windows 误删防护 | 运行时计算路径、预检后链接变化、网络或不可读重解析点、删除规模及其他删除入口仍待核对。事故会话日志已丢失，审批与沙箱状态仍无法确认。复验遵循[仓库破坏性操作规则](../../AGENTS.md#destructive-operations)，使用独立临时夹具。 |
| 可选 SQLite | 最新推送的主线树缺少 `packages/session/session-persistence-sqlite`。台账中的 486 项通过、11 项跳过及 21 项分叉测试是本地候选证据。候选设置 `supportsDeletion = false`，所选部署收到 `session/delete-unsupported`。接手时检查实际启用方式、历史日志迁移和分叉，并确认删除限制。 |
| 全仓静态与回归 | 全仓 lint 上次仍因生成声明格式及类型诊断失败。持久终端插件可见性和 DeepSeek 显示名的预期差异在主线与候选均有复现。候选全量回归还缺通过记录，现有证据的范围见[整合台账](2026-12-01-release-dashboard.md)。 |
| 原分支吸收与交付 | 源码清单的对照点是历史提交，接手时重新计算差异。按 `product.json`、候选差异、逐项回归及唯一的远端 `main` 核对。候选的网安自动化范围缺口已在整合台账登记。 |

## 接手入口

从 `D:/Coding/deepseek-harness-uncensored` 读取[仓库规则](../../AGENTS.md)，先确认提交、分支和待处理文件。

```powershell
git rev-parse HEAD
git branch --list
git ls-remote --heads origin
git status --short
git diff -- scripts/persistence-changes.ts scripts/persistence-changes.spec.ts packages/session/session-format-v3-to-v4/tests/codec.spec.ts docs/cookbook/reviewing-persistence-type-changes.md docs/cookbook/reviewing-persistence-type-changes.zh.md
```

恢复后仍直接在唯一的 `main` 上按功能提交。提交前核对明确列出的文件及其检查证据，保留候选暂存区里的其他工作。
