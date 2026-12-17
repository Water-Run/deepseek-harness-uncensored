# DeepSeek Harness 0.3.0-rc.3 筛选结果

上个基线为 [0.3.0-rc.2](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.2)。本轮按项引入 [0.3.0-rc.3](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.3)。DSHU 保留自己的主线历史、产品版本和发行渠道。

两个标签之间共有 98 条提交，其中 14 条合并提交、84 条普通提交；按普通提交逐条核对后，引入 80 条、跳过 4 条。合并提交由所属普通提交带入，不单独计入。同一功能可以跨多条提交；引入包括局部适配，以及在 DSHU 已有实现上重新落地的合并结果。

| DSHU 节点 | 上游提交数 | 主要结果 |
| --- | ---: | --- |
| [f2e073a4c7](https://github.com/Water-Run/deepseek-harness-uncensored/commit/f2e073a4c7af46194d54615e0c77ba7ec3579552) | 28 | 电脑操作预览的虚拟指针、独立叠加层、后处理槽位与窗口捕获修复。 |
| [e2eb56290f](https://github.com/Water-Run/deepseek-harness-uncensored/commit/e2eb56290fb8f65f4065c6ff181f358bad57d15b) | 11 | 电脑操作默认开启、`computer-use` 技能默认提供、内置技能说明与测试脚手架调整。 |
| [861392f1f7](https://github.com/Water-Run/deepseek-harness-uncensored/commit/861392f1f7e115f7e1fe70f9b419f985c1faa850) | 10 | 用户问题阻塞超时、CUA 审批计时、审批卡片与提问组件更新。 |
| [b732f25129](https://github.com/Water-Run/deepseek-harness-uncensored/commit/b732f25129c9377d74111e98894dc5215fd2c728) | 18 | 预览拖拽与嵌页遮罩；Windows 持有输入按逆序释放、按接收方跟踪与断线清理。 |
| [6cbc6a1eac](https://github.com/Water-Run/deepseek-harness-uncensored/commit/6cbc6a1eaca32d1fb0629176e7c81960d8723c03) | 1 | 工作区内核包版本同步到 `0.3.0-rc.3`。 |
| [8d6cf591a4](https://github.com/Water-Run/deepseek-harness-uncensored/commit/8d6cf591a4e55c152e6e4abdb2376db19e91f148) | 1 | 首次 `getApp` 前在输入框内显示一次性首次使用提示。 |
| [2258c0fb21](https://github.com/Water-Run/deepseek-harness-uncensored/commit/2258c0fb2194c311bd58ccbc50209de7cc84a550) | 11 | macOS 父子窗口预览的共享、替换、恢复与祖先过滤。 |

## 与 DSHU 的兼容处理

- 保留 DSHU 四模式（缺省、网安、逆向、写作），跳过只服务上游 Chat 预设的 3 条提交：Chat 模式的 `web_search`/`web_fetch` 限制与工作目录提醒抑制在 DSHU 没有消费者。
- 跟随上游将 `ui-cua.enabled` 与 `offerSkill` 的默认值改为开启；保留 DSHU 的 `blockPreview`、`blockAnimations` 默认拦截与 `cua-animations` 的 `requireOptIn: true`，实时预览和操作动画仍需用户主动启用。
- 保留 DSHU 简化后的提问与审批组件实现；LiveShare 中 `userQuestions/answer` 与 `userQuestions/attachWait` 继续保持 `owner-only`，新增 `userQuestions/watchTimeout` 与 `userQuestions/holdTimeout` 同为 `owner-only`，没有采纳上游将前两者放宽为 `reader-session-read` 的分类。
- 保留 DSHU 顶层包 `GPL-3.0-or-later`、`apps/desktop` 产品版本 `2026.12.16.2` 与 DSHU 自有包；不恢复 DSHU 已删除的 `remote-config`、`sdk-preset`、`im-telegram-store`、`computer-use-skill` 快照、用户指南 `computer-use` 文档、`cua-run-code` e2e 与 `no-nested-ternary` 基线。
- 上游 `f0e484b2ac` 只修改 18 个 vendor `package.json` 的版本字符串；DSHU 独立管理 vendor 版本并保持 `alpha.3` 基线，跳过该提交。
- 按本地生成器重建 capability-seams、config-catalog、event-producer-consumer 文档，以及 Cordis API 目录和 Client slot 目录。

## 保留或暂缓

上游的两类发布提交不单独引入：14 条合并提交由所属普通提交带入；vendor 版本号提交跳过。冲突的 `snapshots/session/cua-*` 会话快照保留 DSHU 版本，留待后续按无密钥回放结果统一更新，未把它们计作上游快照逐字节一致。

[初筛结果由逐条核对保留在最终选择中](selection.tsv)逐行列出上游普通提交的标题、结论、DSHU 落地提交和理由；[来源清单](source.json)供构建与核对工具读取；[验收记录](integration.md)区分已验证的行为与尚待实包验证的项目。
