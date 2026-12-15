# 内核跟进策略（2026-12-15 修订）

## 决定

跟进上游预发布版和正式版。在 DSHU 现有源码上逐项评估相邻标签之间的提交，记录采用或跳过的理由，并保留 DSHU 自己的发行号。

原先「只接受 RC 与正式版、alpha 一律跳过」的规定作废。理由是上一轮整树合并 alpha.3 的成本主要不在合并本身，而在产品侧适配：25 个新包、3 处删包改名（`tool-executor-native` → `tool-registry-native`、`tool-executor-ptc` → `tool-registry-ptc`、`tool-office` → `tool-document`）、Client 根入口约定变化，连锁出数百条编译错误与上千条冲突；而这些接口在 alpha 之间还会再变，跟得越勤重复劳动越多。逐项引入把范围收窄到 DSHU 真正要用的变更，代价可比、收益更高。

## 流程

1. **生成候选清单**：取上游两个 tag 之间的提交（`git log --no-merges <old>..<new>`），按 `type(scope)` 和改动包归类，落到 `kernel/<新版本>/` 下，作为分诊的输入。
2. **分诊**：逐条判定「引入／不引入／待定」。四模式、破甲正文、REA、桌面打包、会话格式、错误处理这些周边优先；纯上游 CI、实验性插件、与 DSHU 无关的重构不引入，并写理由。
3. **引入**：`git cherry-pick -n` 或文件级补丁，按包适配接口变化；不重放整棵树的冲突。牵扯公共接口、需要大面积改写的项单独立项，不混在本轮里。
4. **记录**：`kernel/<新版本>/source.json` 记上游 tag、base、`source: "introduced"`、`introduced` 与 `skipped` 两个清单（含理由）。`scripts/prepare-kernel-candidate.mjs` 已支持 `introduced` 分支：产物按 HEAD 树取，不再断言与上游树相等。
5. **验证**：被引入包的单测、四模式与破甲正文、`SESSION_FORMAT_VERSION` 与格式记录、TypeScript 与 Python SDK 的期望输出、`verify:dshu-primary-modes`、`pnpm run build`。会话格式或持久化字段有变动时按[会话格式说明](../../docs/session-format-status.md)补记录与迁移说明。
6. **复检**：每个版本检查一次「上游已发布的修复是否命中 DSHU 的已知缺陷」，结论写进当版台账，不等到事故再回头找。

## 例外

- 上游补丁指向 DSHU 已发布版本的安全问题、数据损坏或会话无法读取时，不受分诊排队限制，第一时间引入或逆移植，并单独记录。
- 某次升级的候选清单显示几乎全部都要引入，或上游对 Client 根入口这类基础约定再做破坏性调整时，允许一次性整树合并，理由与范围写进台账，不默认沿用。

## 当前基线

当前主线按项适配 `0.3.0-rc.2`。`product.json` 指向上游标签提交，实际引入范围见[筛选结论](../../kernel/0.3.0-rc.2/review.md)、[来源清单](../../kernel/0.3.0-rc.2/source.json)和[验收记录](../../kernel/0.3.0-rc.2/integration.md)。
