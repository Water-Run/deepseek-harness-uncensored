# RC.2 适配验收

[本轮筛选结果](review.md)基于上游标签提交 `3c8592f5417a5cb74e52832ac656260f3a3b58ee`。`product.json` 与 465 份内核版本声明指向 `0.3.0-rc.2`。桌面和 CLI 的 DSHU 发行号仍为 `2026.12.12.0`，正式下载仍指向已发布的 `2026.12.12.2`。

## 源码与构建

| 检查 | 结果 |
| --- | --- |
| `node scripts/verify-version-sync.ts` | 465 份内核声明一致，桌面与 CLI 的产品版本一致。版本及内核候选脚本的 11 项测试通过。 |
| `pnpm run verify:dshu-primary-modes` | 仅展示 `standard`、`security`、`reverse`、`writing`，未发现缺项或额外模式。 |
| `pnpm run verify:dshu-product-rows` | 配置中的五个必需组件均在，包括 REA 与 Seep。此检查只核对装配。 |
| `node scripts/sync-armor-core.mjs --check` | 四段内置正文与既有 `v1.7.33` 一致。 |
| `pnpm run build`、`pnpm run build:check` | Windows 构建与聚合类型检查通过。Windows 操作、捕获和动画三个原生辅助程序已分别编译。Debian 的 `build:artifacts` 通过。 |
| 会话与持久化 | `SESSION_FORMAT_VERSION = 4`，SQLite `SCHEMA_VERSION = 3`。72 个持久化类型根与 27 条记录吻合。缓存中损坏的单项独立处理，数据服务切换后重新打开已缓存的记录，旧读取仍可完成。 |
| SDK | TypeScript SDK 的 17 项进程测试与 Python SDK 的 58 项定向测试分批通过。Python 账号退出回放通过 Node 启动构建后的 SDK 配置，使用独立临时目录。 |
| 会话回放 | Debian 上 12 个无密钥 SDK 与无界面场景通过，包括账号退出、程序运行与取消、恢复会话和标题稳定性。保留原始会话文件，更新当前输出期望。未登录账号场景单独记录未提供网页搜索时的工具列表和提示。 |

## 交互与平台检查

- 浏览器实测「远程」入口、开关重载、第二个浏览器退出、桌面宽度与窄屏。关闭设备管理时不请求设备详情，也不创建设备标识存储。
- 验证电脑操作、预览、动画和系统输入请求的选择及停用。模拟原生行为与开关测试不覆盖用户真实窗口的录制和控制。
- 浏览器验证侧边对话的未使用分支归档、已用分支重开和引用回主对话。修正旁问与会话面板的排序冲突后，两项富文本引用回放通过。
- Windows 上三项 Git 工作区用例超过 30 秒，单独放宽运行时限后通过。Debian 上有一项断言依赖英文 Git 错误消息，在 `LC_ALL=C` 下通过。仓库默认超时配置未改动。

## 仍待验证

- 录制会话的标准回放平台为 Linux 和 macOS。Windows 上五项原始期望与实际输出有差异，涉及 PowerShell 工具、技能和提示。更新后的期望已在 Debian 回放，尚未建立 Windows 专用对照。
- `verify-md-links` 检出 78 处已有的文档链接问题，逐条比对均存在于升级前的 108 处问题中。公开 README 单独执行 `doc-sync`。
- 本轮没有使用付费模型、真实登录账号或用户窗口做端到端验收。正式发布前仍需使用用户指定的安装包基线，完成 Windows 沙箱安装、升级与卸载、macOS 签名权限、屏幕预览及全平台实包回归。详见[开发与发布台账](../../.agents/requirements/2026-12-13-next-release-todo.md)。
