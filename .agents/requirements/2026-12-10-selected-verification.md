# 2026-12-10 定向检验

Windows 与 Debian 检查使用隔离的工作区和用户资料。Linux 候选与 Web 界面以 `861ee7f415` 为基线。OpenCode Go 的处理单列在 [Issue 记录](2026-12-10-issue-replies.md)。

## 2　Kuna 安装报告

安装器在替换旧安装目录前用已有的暂存文件检查核对 `resources/runtime/primary-runtime/dependencies/kuna/bin/kuna.exe`。文件缺失、为空、是目录或重解析点时，走既有失败路径。此项只做代码处理，未实测火绒或安装回滚，检测是否误报仍待厂商确认。[#48](https://github.com/Water-Run/deepseek-harness-uncensored/issues/48)

## 3　文件操作通过

`tool-fs/tests/file-operations.spec.ts` 原有 3 条失败，测试的 SystemPrompt 缺少 Session 投影服务，ToolRuntime 也缺少原生工具注册表。给 Loader 夹具及默认关闭用例补齐依赖后，该文件全部 4 条通过。实际回读验证了文件重命名、删除、占用目标保留两份原始内容、处置插件后撤销注册。独立的 `fs-local/tests/file-operations.spec.ts` 同轮通过。产品文件操作代码未变更。

## 4　子智能体工作目录仍失败

Windows 上，既有工作目录得到原路径，相对路径和普通文件被拒绝。`assertUsableCwd` 抛出普通 `Error`；两个测试要求 `SubagentError` 与 `INVALID_CWD`，均失败。该文件其余 7 项通过，1 项 POSIX 权限用例在 Windows 跳过。复测同时包含其他测试文件时，以用例名区分结果。

## 8　Linux 发图的准备目录通过，DEB 失败

在 Debian x64 真机 `red` 隔离构建日期候选 `2026.12.10.0`，源码构建 11 项通过。打包运行 `2026-12-10T09-11-40.160Z-ot6Tsz` 的 `runtime:smoke` 通过，最终 `smoke-packaged-runtime` 失败。已产出的 DEB 的 SHA-256 为 `846663e9d203a89face1038e404a76e62b0afbd7395dcdaf77b4182103b867fb`。

- **最终包。** 将 DEB 解至独立目录，从包内启动 CLI，独立 Node 报 `MODULE_NOT_FOUND`，缺少 `resources/app.asar.unpacked/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js`。用 Xvfb 启动包内 Electron，主进程报 `ERR_MODULE_NOT_FOUND`，`dsh-web-fetch-http` 无法从 `app.asar` 解析 `@deepseek-ai/dsh-web`。未进入可粘贴的工作区。
- **同次构建的准备目录。** 独立 Node 启动的 Web Host 在真实 X11 剪贴板粘贴 PNG 后，输入框缩略图由 0 增至 1，Host 仍可用。另用本机模拟模型端点驱动真实 `read_image` 读取 96×64 PNG，工具完成，后续请求含图片。此证据仅适用于准备目录。

## 9　四项客户端检验通过

通过 `dsh web --patch apps/web/tests/pin-browse-picker.overlay.yml` 启动独立 Host，用 Chromium 操作实际 Web 应用。

| 检验 | 观测结果 |
| --- | --- |
| 标题栏旁问和会话面板 | 1440 px 下两按钮左边缘分别为 1292、1328 px，390 px 下为 242、278 px。两个宽度下均通过点击命中检查，旁问在左、面板在右。 |
| 三档新会话默认模式 | 在两个独立工作区分别准备有实际消息的写作与默认会话，另建空会话和已删除的有消息会话。通过设置界面切换三档，调用真实 `session/create`，每档每工作区各创建两次，得到 12 个不同的新会话。始终默认是默认／默认，全局继承是写作／写作，项目继承是写作／默认。 |
| 写作资料 | 1440、390 px 各跑亮暗主题，验证阅读器渲染／源码、编辑器预览／分栏、缺失文章禁用和空分组入口。分栏弹窗实测宽 820、342 px，各自滚动宽度等于可用宽度，窄窗可见源码与预览。 |
| 工作区搜索 | 输入 `yy` 时仅命中工作区 `yy-subsystems`，保留无工作区和添加工作区的操作。清空恢复全量，无匹配时中文显示「没有匹配的工作区」。方向键与 Enter 可选中，Esc 和选中后焦点回到选择器。长列表可视区 489 px、内容 1020 px，底部添加入口独立于滚动区。实际对话中展开 Grep 卡可见匹配文件及行号。 |

## 11　PR #44 Windows 安装版回归

测试候选 `2026.12.08.0` 的嵌入提交为 `b76b78defc`，包含 #44 合并提交，包自报 `dirty: true`。Windows Sandbox 从该 EXE 静默安装后读出的 `app.asar` SHA-256 为 `127be625dcf0deededfe7ff0e5ac30a6dfb93780a528b369f266a6febe55a571`，与候选打包目录一致。

- 带真实 API key 运行安装版 headless。在完整访问模式下，PowerShell 和 Git Bash 分别读出同一随机标记。另一次显式请求 `danger-full-access` 的工具调用成功，未出现 `SUBPROCESS_SPAWN_FAILED`。此处验证的是 DSH 权限请求路径。
- 在 `workspace-write` 下覆盖已有文件、改名并删除另一文件，独立回读确认名称、文件内容和删除结果。
- shell 中 `HTTP_PROXY`、`HTTPS_PROXY` 均存在。分别通过测试覆盖层移除 sandbox 和 subprocess 提供方，两次均以状态 1 终止、零工具调用，并报告对应服务处于等待状态。
