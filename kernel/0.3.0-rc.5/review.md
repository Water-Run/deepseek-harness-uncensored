# DeepSeek Harness 0.3.0-rc.5 筛选结果

上个基线为 [0.3.0-rc.4](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.4)。本轮按项引入 [0.3.0-rc.5](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.5)，并同步跳过 [0.4.0-alpha.1](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.4.0-alpha.1)（按[上游跟进策略](../../docs/development.md#commit-and-push-cadence)，后续只跟进 `rc` 与正式版，不跟进 `alpha` 版本）。DSHU 保留自己的主线历史、产品版本和发行渠道。

两个标签之间共有 7 条提交，其中 2 条合并提交、5 条普通提交；按普通提交逐条核对后，引入 5 条、跳过 0 条。合并提交由所属普通提交带入，不单独计入。5 条普通提交合并落入单父提交 [c3394fa094](https://github.com/Water-Run/deepseek-harness-uncensored/commit/c3394fa0942e4b8ab0c2bfe3358a2e0bae2f628b)，同时将 Community 基线从 `1.8.20` 推进至 `1.8.23`（`e32fecb7dc496031530b05731cbeafa45040b0e2`）。

## 与 DSHU 的兼容处理

- 保留 DSHU 在 `tool-pwsh` 中的 `securityProxy` 代理环境注入以及 `$ErrorActionPreference` / 嵌套赋值 / `-EncodedCommand` 描述与预检规则。
- 保留 `ui-tool/README.{md,zh.md}` 中既有 `2026-10-10-background-shell-command-display` 决定链接与本仓支持的内置工具范围，未引入当前内核不含的 `run_code`/`cua_run_code` 描述。
- 保留 DSHU 顶层包 `GPL-3.0-or-later`、`apps/desktop` 与 `apps/cli` 独立日历版本（`2026.12.23.1`）及既有四模式组合；因真实目标保护模块已清理，工作区内核版本声明数为 464 份。
- `packages/shell/tool-pwsh/README.i18n.yaml`、`packages/client/ui-tool/README.i18n.yaml` 与 `docs/development.i18n.yaml` 按本地双语正文重新记录配对摘要。

[逐项选择](selection.tsv)列出五条普通提交的落地节点与理由；[来源清单](source.json)供构建与核对工具读取；[验收记录](integration.md)记录本轮检查结果。
