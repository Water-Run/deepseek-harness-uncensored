# 内核适配记录

当前内核由 [product.json](../product.json) 的 `upstreamVersion`、`upstreamCommit` 和对应版本的 `source.json` 共同确定。发布前按[产品基线](../.agents/requirements/2026-12-04-windows-product-baseline.md)核对 DSHU 自有功能。

**跟进策略**：后续只跟进上游 DeepSeek Harness 的 `rc` 版本（及后续正式版），不跟进 `alpha` 版本（如 `dsh-v0.4.0-alpha.1`）。

| 内核 | 来源 | 选取与验证 |
| --- | --- | --- |
| 0.4.0-rc.2 | [提交清单](0.4.0-rc.2/source.json) | [审查](0.4.0-rc.2/review.md) · [逐项取舍](0.4.0-rc.2/selection.tsv) · [集成验收](0.4.0-rc.2/integration.md) |
| 0.4.0-rc.1 | [提交清单](0.4.0-rc.1/source.json) | [审查](0.4.0-rc.1/review.md) · [逐项取舍](0.4.0-rc.1/selection.tsv) · [集成验收](0.4.0-rc.1/integration.md) |
| 0.3.0-rc.5 | [提交清单](0.3.0-rc.5/source.json) | [审查](0.3.0-rc.5/review.md) · [逐项取舍](0.3.0-rc.5/selection.tsv) · [集成验收](0.3.0-rc.5/integration.md) |
| 0.3.0-rc.4 | [提交清单](0.3.0-rc.4/source.json) | [审查](0.3.0-rc.4/review.md) · [逐项取舍](0.3.0-rc.4/selection.tsv) · [集成验收](0.3.0-rc.4/integration.md) |
| 0.3.0-rc.3 | [提交清单](0.3.0-rc.3/source.json) | [审查](0.3.0-rc.3/review.md) · [逐项取舍](0.3.0-rc.3/selection.tsv) · [集成验收](0.3.0-rc.3/integration.md) |
| 0.3.0-rc.2 | [提交清单](0.3.0-rc.2/source.json) | [审查](0.3.0-rc.2/review.md) · [逐项取舍](0.3.0-rc.2/selection.tsv) · [集成验收](0.3.0-rc.2/integration.md) |
| 0.2.3-alpha.4 | [提交清单](0.2.3-alpha.4/source.json) | [审查](0.2.3-alpha.4/review.md) · [分类依据](0.2.3-alpha.4/triage/README.md) · [集成验收](0.2.3-alpha.4/integration.md) |
| 0.2.3-alpha.3 | [合入记录](0.2.3-alpha.3/source.json) | [迁移时的错误统计](0.2.3-alpha.3/adaptation-report.md) · [当时的发布核查](../.agents/requirements/2026-12-04-alpha3-release-gaps.md) |
| 0.2.3-alpha.2 | [补丁基线](0.2.3-alpha.2/source.json) | [原始补丁](0.2.3-alpha.2/dshu.patch) · [验证资料](0.2.3-alpha.2/verification/) |

旧版本的补丁、错误统计和平台回执只用于复核当时的交付。alpha.2 的工具恢复回归仍由 `verify-kernel-tool-recovery` 引用。新版本的选择、生成和构建验证分别见[内核比较](../scripts/compare-kernel-trees.mjs)和[候选检查](../scripts/prepare-kernel-candidate.mjs)。
