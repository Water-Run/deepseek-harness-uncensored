# RC.4 适配验收

[本轮筛选结果](review.md)基于上游标签提交 `22a53e17f6b4c38096bfa655da76c46f2f9887b3`。`product.json` 与工作区 465 份内核包版本声明指向 `0.3.0-rc.4`。

## 源码与检查

| 检查 | 结果 |
| --- | --- |
| `pnpm exec vitest run packages/client/ui-tool/tests/terminal-card.client.spec.tsx` | 91 项通过，覆盖省略 `description` 的一次性 Bash 退出卡、后台任务确认与持久 shell 区分。 |
| `pnpm exec tsc -b packages/shell/tool-bash/tsconfig.json packages/client/ui-tool/tsconfig.json` | 编译与类型检查通过。 |
| `pnpm run verify-translation-pairing packages/client/ui-tool/README.md packages/shell/tool-bash/README.md` | 2 组双语配对一致。 |
| `node scripts/verify-version-sync.ts` | 465 份内核版本声明一致（`0.3.0-rc.4`）。 |
| `pnpm run verify:dshu-primary-modes` / `pnpm run verify:dshu-product-rows` | 随本轮版本构建与打包验收复核。 |
