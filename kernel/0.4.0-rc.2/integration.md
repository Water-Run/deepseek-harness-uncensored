# 0.4.0-rc.2 集成验收

[选取范围](review.md)和[产品清单](../../product.json)对应当前 `2026.12.30.0` 开发候选。公开正式版仍为 `v2026.12.25.0`。

| 已验证范围 | 证据 |
| --- | --- |
| 版本与主模式 | `node scripts/verify-version-sync.ts` 核对 471 项内核版本声明均携带 `0.4.0-rc.2`，桌面与 CLI 产品版本匹配 `2026.12.30.0`。`pnpm run verify:dshu-primary-modes` 确认可见主模式为 `standard`、`security`、`reverse`、`writing`，隐藏 `ptc`、`minimal`。版本、构建环境、候选校验与运行时声明测试 63 项全部通过。 |
| 选入改动单测与覆盖 | `file-operations`、`fs-local`、`ui-chat`、`ui-sidebar`、`ui-conversation` 相关单测通过（含 `TurnTailNodeView.tsx`、`MessageIconActions.tsx`、`turn-tail.ts`、`SidebarRoot.tsx` 100% 语句/分支/函数/行覆盖，以及 `file-operations/src/index.ts` 修改路径覆盖）。`pnpm run doc-sync` 及 4 组双语文档配对校验通过。 |
| 全仓产物与类型检查 | `pnpm run build` 全部 12 项门禁通过（`native addon`、`Computer Use animator`、`Host Typert`、`host compiler`、`Host bundle`、`Desktop bundle`、`CLI product version`、`client compiler`、`Client bundle`、`Web build`、`host aggregate check`、`client aggregate check`），记录 451 项客户端构建产物。 |

以上专项检查覆盖本次选入的 8 个提交与版本同步，不替代全平台安装包签名、多平台升级与实体机验收。
