# DeepSeek Harness 0.3.0-rc.4 筛选结果

上个基线为 [0.3.0-rc.3](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.3)。本轮按项引入 [0.3.0-rc.4](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.4)。DSHU 保留自己的主线历史、产品版本和发行渠道。

两个标签之间共有 4 条提交，其中 2 条合并提交（PR #10729、PR #10727）、2 条普通提交；按普通提交逐条核对后，引入 2 条、跳过 0 条。合并提交由所属普通提交带入，不单独计入。

| DSHU 节点 | 上游提交数 | 主要结果 |
| --- | ---: | --- |
| [64b8db800e](https://github.com/Water-Run/deepseek-harness-uncensored/commit/64b8db800ed6aaff2954ed3303115df97f261abc) | 1 | Bash 工具运行时允许省略 `description` 参数，模型 Schema 仍保留必填与顺序提示；`ui-tool` 通过结果绝对 `cwd` 区分一次性 Bash 与持久 shell。 |
| [c538024f19](https://github.com/Water-Run/deepseek-harness-uncensored/commit/c538024f1902745170f48ab50360037020e9fd6c) | 1 | 工作区 465 份内核包版本声明与 `product.json` 同步到 `0.3.0-rc.4`。 |

## 与 DSHU 的兼容处理

- 保留 DSHU 在 `tool-bash` 中的 `securityProxy` 代理环境注入，未改动 `tool-pwsh` 参数定义以与上游 `0.3.0-rc.4` 保持一致。
- 保留 DSHU 顶层包 `GPL-3.0-or-later`、`apps/desktop` 与 `apps/cli` 独立日历版本及既有四模式组合。
- `packages/client/ui-tool/README.i18n.yaml` 与 `packages/shell/tool-bash/README.i18n.yaml` 按本地双语正文重新记录配对摘要。

[逐项选择](selection.tsv)列出两条普通提交的落地节点与理由；[来源清单](source.json)供构建与核对工具读取；[验收记录](integration.md)记录本轮检查结果。
