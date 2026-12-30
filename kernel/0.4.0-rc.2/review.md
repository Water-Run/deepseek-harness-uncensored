# DeepSeek Harness 0.4.0-rc.2 筛选结果

DSHU `2026.12.30.0` 测试版按项适配 [dsh-v0.4.0-rc.2](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.4.0-rc.2)，保留独立提交历史、版本号和更新渠道。与 [0.4.0-rc.1](../0.4.0-rc.1/review.md) 之间共有 27 个提交，其中 9 个是合并提交，涉及 587 个不同文件。18 个普通提交中选取 8 个，跳过 10 个。选取包含按本地接口重写或只采用部分文件的提交。

[来源和映射](source.json) · [逐项取舍](selection.tsv) · [集成验收](integration.md) · [新建文件权限指南](../../docs/upgrade-guide/v0.4.0-rc.2/new-text-file-permissions/guide.zh.md)

## 进入候选的功能

| 范围 | DSHU 的处理 |
| --- | --- |
| 文件权限 | POSIX 下 `writeText` 新建文本文件默认请求 `0644` 并受宿主 `umask` 限制，`writeBytes` 维持 `0600`，替换与移动保留原有权限位。补齐包文档、升级指南与架构说明；DSHU 未包含上游远端执行宿主包。 |
| 对话回合尾分支 | 已持久关闭的回合即使在最终正文之后存在工具调用、转向输入或被中止的思考，回合尾分支按钮也保持可用；仅对崩溃中断（`interrupted`）或无闭合回复的回合保持禁用。 |
| 侧栏标题栏作用域 | Windows 标题栏样式收敛至侧栏组件自身样式类（`.windowsTitlebar`），兼容原生 `@scope` 样式隔离；保留本地折叠菜单偏移规则与移动端横屏侧栏布局适配。 |
| 版本基线 | 同步全部 471 项内核版本声明至 `0.4.0-rc.2`，桌面、CLI 与 Android 产品版本更新为 `2026.12.30.0`。 |

## 保留与推迟

继续使用 DSHU 四种主模式（`standard`、`security`、`reverse`、`writing`）、Android 离线运行环境、费用面板（左右分栏与底部最新实时流水）、凭据处理、Community `v1.9.6` 与独立发布流程。

上游针对长会话样式重算的布局改版与基准门禁（7 个提交）沿用 `0.4.0-rc.1` 的推迟结论，待与费用面板、快捷操作和移动端布局联合复测后再决定是否整组引入；上游 CI 证据工作流与未引入界面的端到端测试调整（3 个提交）不并入。

## 数据兼容性

相对 `0.4.0-rc.1` 无新增存储结构或会话格式版本变更（会话格式仍为 V4，工作区与定时任务存储版本仍为 3）。POSIX 上通过 `write`、`apply_patch` 或 `ctx.fs.writeText` 新建文本文件现在遵循宿主 `umask` 对 `0644` 的掩码结果；如需新建文件仅限本人可读，请按[新建文件权限指南](../../docs/upgrade-guide/v0.4.0-rc.2/new-text-file-permissions/guide.zh.md)设置 `umask 077` 或将敏感文件放在 `0700` 私有目录内。
