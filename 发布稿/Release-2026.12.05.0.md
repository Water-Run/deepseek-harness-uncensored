DSHU 2026.12.05.0 发布说明（稿）

内核 DeepSeek Harness `0.2.3-alpha.3` · 产品版本 `2026.12.05.0` · 上一正式版 `v2026.11.29.0`

## 一句话

把四个产品模式、破甲正文与拒答重试重新接回发行组合，并补齐 alpha.3 合并时丢在仓库里的产品缺口。

## 主要变更

**四个主模式回到新会话菜单。** 依次为缺省、网安、逆向、写作，默认缺省；PTC 与极简仍为历史会话保留并保持隐藏。网安挂载攻防手册与全量执行、委派、工作流、检索工具，每次启动后首次进入需确认责任说明；逆向通过 `rea_tools` 按需发现并启用分析工具，由随包内置的 REA 6.10.1 引擎执行，引擎以独立 Node 进程运行在 ASAR 之外，并要求该会话具备完全访问权限。

**破甲正文与拒答重试回到 base 组合。** 上一轮合并把它们整行丢掉，包里没有任何组合加载；本版恢复，并把 `tool-fs` 的 `applyPatch: false` 一并恢复。拒答重试为三档臂、每轮 3 次、每会话 6 次。

**Office 工具行与技能文案对齐。** `document_render`、`document_convert`、`document_recalculate` 与旧名 `office_*` 同时注册，调用显示专用工具行而不是通用卡片；随包技能文档此前仍让模型调用旧名，本版统一改成实际工具名。

**关于页恢复依赖来源。** 重新列出 dsh-purge Community（v1.7.25）与 REA（6.10.1）的版本、提交与时间。

**记忆开关即时生效。** 关闭跨对话记忆后，`memory_write`、`memory_search` 立刻从工具目录撤回；开启后恢复。

## 修复

| 范围 | 问题 |
| --- | --- |
| 目标保护 | 不透明隧道的端点身份被塌成纯地址，测试端点被误判为身份未验证；改为只让执行器已 attest 的名字参与归属判定 |
| 插件管理 | 插件引用上下文从未下发；构建脚本批准未在更新前落盘；平台不支持的错误缺 `platforms`；缺按名裁剪的列表 |
| 工作区文件 | 工作区内指向外部的软链目录被误拒 |
| SSH | 字节写入不可用（远端附件与渲染文档必然失败） |
| LiveShare | Host 半边缺 owner 登录轮询流程 |
| 沙箱 | 二进制写入绕过只读与工作区围栏 |
| 桌面打包 | 逆向引擎被排除在桌面发行之外，本版随包解包 |

## 已知问题

1. **会话快照语料未全绿。** `pnpm run test:snapshot` 仍有失败：一部分场景的录制输入与期望文件不一致，需要 `DSH_SNAPSHOT=record` 重录（要 `DEEPSEEK_API_KEY`）。
2. **PTC 下加载 Office 路由与正文会报错。** `packages/skill/skill-office/tests/progressive-loading.spec.ts` 的 PTC 用例在改动前同样失败，表现为 `skill` 工具返回 `Cannot read properties of undefined (reading 'flatMap')`；直接调用技能的路径正常。
3. **`viewer-*-artifact` 12 项组件测试失败。** `@deepseek-ai/dsh-client-store` 的源面/产物面装配问题，属构建图，不影响成品。
4. **浏览器保护不再「激活即物理关闭」。** 上游删除了逐会话执行租约，现在改为 provider 注册期拒绝 + 逐调用守卫；同时仓库里 `dsh-browser-use` 与 `dsh-browser-use-runtime` 并存，属合并残留。
5. **`plugin-manager` 7 项子进程用例**在默认 5 秒超时下可能踩线，放宽超时即通过。

## 升级说明

升级前备份资料目录。已有会话保留原预设 ID：预设为 PTC 或极简的旧会话仍可打开，只是不再出现在新会话菜单里。关于页会重新列出 dsh-purge 与 REA 的来源；若之前记录过渠道选择，需要重新确认。

## 安装包

Windows x64 未签名安装包在 Windows Sandbox 中验收（安装返回 0、启动、窗口可见且可响应，无障碍树含「新建会话 / 选择工作区 / 缺省 / 完全权限」）。Linux 与 macOS 需在对应主机上打包与验收，步骤见 `.agents/requirements/2026-12-04-multiplatform-release.md`。

| 项 | 值 |
| --- | --- |
| 文件 | `deepseek-harness-uncensored-2026.12.05.0-win-x64-unsigned.exe` |
| 大小 | 452,322,663 字节 |
| SHA-256 | `7290d806e9f89efd86cccaf1e43cdf6aafea9ea933b51e4ec4abba76df2d69e2` |
| 源码提交 | 见发布时记录（干净工作树构建） |
| 构建号 / 产品版本 | `2026.12.05.0` / `2026.12.05.0` |

产品版本、CLI 产品版本与桌面包版本已统一到 `2026.12.05.0`，本文件即为该版本的发布说明；安装包在干净工作树上重打。
