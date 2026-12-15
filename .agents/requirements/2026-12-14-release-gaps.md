# DSHU 下一版缺口清单

12 月 15 日更新。已选用 `0.3.0-rc.2` 并按项引入，见[核查清单](../../kernel/0.3.0-rc.2/review.md)。以下保留选版前的评估。

核对日期为 2026-12-14。正式版为 [v2026.12.12.2](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.12.2)，开发树的 `product.json` 仍记录 `2026.12.12.0`。原定范围见[12 月 13 日计划](2026-12-13-next-release-plan.md)，逐项进度见[开发与发布台账](2026-12-13-next-release-todo.md)。

## 已在 main 实现

- Web 和桌面首次进入只显示一页 DSHU 黑化动画。可立即点击「直接进入」，也支持键盘和减少动态效果。登录和模型设置保留在工作区内。
- 独立代理、目标保护均为正式功能，默认关闭。普通 MCP 工具和资源按执行 Agent 分流。流量详情和 JSON 保留已采集的原文，标出超限截断。普通 HTTPS 隧道只有连接信息。
- 所有者可以从已配置的 SSH、SQLite、PostgreSQL、MySQL 连接创建规则草稿，保存前不改变策略。
- 网页搜索按路由和目的地址申请授权，登出会取消在途的账号搜索。修复了测试的 Host 和 Client 类型归属，并恢复开发服务器 `--isolate` 选项。
- Windows 新安装及卸载界面已经恢复。下表单独跟踪实包验收。

## 待选的开发项

| 建议 | 范围 | 还缺什么 | 验收依据 |
| --- | --- | --- | --- |
| 1 · 优先 | 内核候选版本 | 原定 `0.3.0-rc.1`。建议用 [rc.2](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.2) 做一次适配评估，保留当前 `0.2.3-alpha.4` 作为比较基线。 | 先核对旧配置启动、`/side` 归属、四模式、已有会话和两套 SDK。再核对代理、保护、余额、记忆、Seep、REA 和 Kuna。 |
| 2 · 已完成（2026-12-15） | [dsh-purge Community v1.7.33](https://github.com/kingcharleslzy-ai/dsh-purge/releases/tag/v1.7.33) | 已从 `v1.7.26` 升级；提示词正文未变，仅更新版本 pin、锁文件、来源注释、README 与夹具；其余上游改动属插件外壳，未引入。见[差异审计](2026-12-15-purge-v1.7.33.md)。 | 锁文件检查、包与夹具测试、模式与产品行校验通过。 |
| 3 · 建议本版验证 | 已有 SSH 和数据库规则 | 目前已验证导入与本机模拟。补真实服务上的重连、改址、未绑定资源及规则变更验收。 | 记录各协议的放行、拒绝和审计结果。新连接与远端路径仍需显式绑定。 |
| 4 · 按需选做 | 浏览器工具独立代理 | Playwright MCP、Chrome DevTools MCP 和 Stagehand 的浏览器启动模式尚不能使用各会话的监听器。 | 保持当前明确拒绝的行为，直到能验证分流、切换、清理及断线时不会改走直连。 |
| 5 · 建议另排 | 目标保护扩展 | 是否加入新连接自动关联、远端路径映射和数据库实例身份验证，需要分别确定范围。 | 同地址换实例、连接信息变化和失效映射都有明确处理规则。 |

### 内核差异

以 Git 标签计算，`0.2.3-alpha.4` 到 `rc.1` 共有 765 个提交，到 `rc.2` 共有 833 个，含合并提交。[新增的 68 个提交](https://github.com/deepseek-ai/deepseek-harness/compare/dsh-v0.3.0-rc.1...dsh-v0.3.0-rc.2)包含旧配置残留 `agents` 导致启动失败的修复、会话面板展开修复和内置电脑操作配置。建议复用一次迁移验收，暂不改变默认启用项。

三个标签的 `SESSION_FORMAT_VERSION` 都是 4，会话 SQLite 的 `SCHEMA_VERSION` 都是 3。仍要用已有会话复验事件回放、续聊、分支、导出与 SDK 输出。具体迁移需求以差异审查为准。

## 发布前必须完成

- [ ] 用交互式 Windows x64 验证中英文安装和三页卸载，抽检 8 种语言、明暗主题和 100%／200% 缩放。覆盖长路径、程序运行中安装、静默更新、同版重装、跨目录替换及保留数据卸载。
- [ ] 从 `v2026.12.07.0`、`v2026.12.12.2` 覆盖升级，确认旧用户跳过导引。全新安装确认无需密钥可进入、重启不重复。Windows 真包通过 Sandbox 安装与窗口检查。
- [ ] 发版当天同步产品、桌面与 CLI 版本号，定稿[发行说明](../../发布稿/Release-下一版.md)。使用同一干净提交构建 Windows x64、macOS arm64、Linux x64 DEB／RPM 和 Linux arm64 DEB 共五个安装包。
- [ ] 各平台核对运行时入口、依赖和图片资产，验证窗口启动、真实模型连接、图片发送、工具调用和重启。核对共 12 份附件中的 4 份更新索引及所有摘要，发布后复查公开下载和升级通道。

## 跟进与暂缓

- 上版还需核对公开更新通道，回访 [#29](https://github.com/Water-Run/deepseek-harness-uncensored/issues/29)、[#48](https://github.com/Water-Run/deepseek-harness-uncensored/issues/48) 和 [#50](https://github.com/Water-Run/deepseek-harness-uncensored/issues/50) 的交付反馈。
- 建议另排 [#47 的质量与隐私反馈](https://github.com/Water-Run/deepseek-harness-uncensored/issues/47)、[Android 支持 #53](https://github.com/Water-Run/deepseek-harness-uncensored/issues/53)、PR #44 暂缓项、全新独立安装器、Python PTC 正式接入和个性化推荐。现有实验包的修复不改变默认装配。
