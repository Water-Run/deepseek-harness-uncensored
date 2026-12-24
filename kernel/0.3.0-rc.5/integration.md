# RC.5 适配验收

[本轮筛选结果](review.md)基于上游标签提交 `42235f1263a2e7bd2e07617d27f498dcbb77a261`（已跳过 `0.4.0-alpha.1`）。`product.json` 与工作区 464 份内核包版本声明指向 `0.3.0-rc.5`，Community 锁定至 `1.8.23`（五个锁定源与 37,204 字节默认正文摘要未变）。

## 源码与检查

| 检查 | 结果 |
| --- | --- |
| `node scripts/verify-version-sync.ts` | 464 份内核版本声明一致（`0.3.0-rc.5`），Desktop 与 CLI 产品版本一致（`2026.12.23.1`）。 |
| `node scripts/sync-armor-core.mjs --check` | 4 个本地片段与上游默认正文（37,204 字节，`3d0fd89d569fcc1c341066c8b88adadbd72c53574de66ddcc0374d14f998d58d`）匹配 `v1.8.23`。 |
| `pnpm exec tsc -b packages/shell/tool-pwsh/tsconfig.json packages/client/ui-tool/tsconfig.json packages/context/uncensored-armor/tsconfig.json` | 编译与类型检查通过。 |
| `pnpm exec vitest run ...`（`tool-pwsh/tools`、`tool-pwsh/integration`、`ui-tool/terminal-card`、`webworker-runtime/vfs-example-fixture`、`ui-model-selection/route-notice-setting`、`client-build-environment`、`release/families`、`pack-local-packages`） | 8 个文件、282 项通过（另 `scripts/sync-armor-core.spec.ts` 1 通过 / 1 历史失败：测试夹具未同步更新 `src/upstream/default-prompt.ts`，系既有问题）。 |
| `pnpm run verify-config-catalog` / `pnpm run verify-doc-budgets` / `oxlint` | 配置目录（含 `v1.8.23` JSDoc）、7 份预算文档与修改文件静态检查均通过（0 警告、0 错误）。 |
| `pnpm run verify-translation-pairing`（`docs/development.md`、`ui-tool`、`tool-pwsh`、`webworker-runtime`） | 4 组双语配对一致。 |
| `verify-readme` / `verify-md-links` / `pre-push` | 随本轮记录提交验证通过后推送。 |

待后续从最新主线提交重打五平台安装包时复验桌面行为与 `preview-boot.e2e.ts`。
