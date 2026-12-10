# 2026-12-10 Issue 处理记录

以下问题均在 `v2026.12.07.0` 发布后核查。

## #50 OpenCode Go 缺少官方聊天模型

旧预设从已安装的 pi-ai 目录读取了 29 项。2026-12-10 核对 Go 官方接口返回 37 项，其中 31 项是聊天模型，另外 3 项为决策模型、3 项为嵌入模型。已对照实时接口验证离线预设与发现结果的 31 个 ID 完全一致，含 `glm-5.4`、`kimi-k3.1-pro`、`qwen4-max`。公开目录查询不传 API key 或部署私有标头。新模型的请求路由以本地 HTTP 夹具验证，未使用订阅账户推理。[官方目录](https://opencode.ai/inference/go/v1/models) · [升级说明](../../docs/upgrade-guide/v0.2.3-alpha.3/opencode-go-models/guide.zh.md)

## #49 Linux 粘贴图片必崩：Host 进程 SIGSEGV

根因与报告一致：Electron 的 Linux 二进制 `NEEDED` 系统 GLib，而 sharp 的 libvips 自带并导出同名 `g_object_*` 符号；ELF 默认全局符号可见，libvips 的调用先解析到系统 libgobject，它不认识 libvips 类型系统里的类，类指针为 NULL，在 libuv 工作线程里跳到地址 0。进程级 SIGSEGV，JS 层接不住，所以粘贴、拖拽、上传、恢复带图会话、`read_image` 全都会带走 Host。

修复：新增 [`apps/desktop/src/runtime-resources.ts`](../../apps/desktop/src/runtime-resources.ts) 的 `desktopHostNode()`，Linux 安装版用随包独立 Node（`resources/runtime/primary-runtime/dependencies/node/bin/node`）启动 Host，Windows 与 macOS 继续用 Electron 的 Node 模式。`main.ts` 的运行时资源解析整体搬到这个模块，`desktopRuntimeResources()` 变成可单测的纯函数。开发态（`app.isPackaged === false`）保持原状：`DSH_DESKTOP_PRIMARY_RUNTIME_DIR` 可能在恢复路径尚未就绪，未纳入本次判定。插件包脚本仍经 `runtime/bin/node` 转发到 Host 所用的同一个 Node。

只换 Node 还不够：纯 Node 读不了 `app.asar`，Host 的入口本来就在归档里。所以 Linux 目标在 `asarUnpack` 里加上 `dsh/**/*`，把完整运行时放到 `resources/app.asar.unpacked/dsh`；`desktopRuntimeResources()` 在 Linux 安装态指向这份目录，Electron 侧照旧通过 `app.asar` 读同一批文件。Linux 的 CLI 启动器（`apps/desktop/cli/dsh`）同步改用随包 Node 与解包路径，否则那条 `read_image` 路径仍会崩。

回归网：打包 smoke（`apps/desktop/scripts/smoke-runtime.ts`）现在按目标平台的发布方式启动 Host（Linux 用同一函数选随包 Node），并新增附件往返探测：96×96 PNG 归一化 → 32×32 模型请求版本（走 sharp 重编码）→ 原样文件写入并读回。探测失败、Host 崩溃或 fetch 超时都会让 `runtime:smoke` 阶段失败，出包中止；Windows 打包机不触发 GLib 冲突，Linux 打包机则是这条缺陷的直接防线。附件断言是纯函数 `assertAttachmentProbe()`，自身有反例单测。

打包态 smoke（`smoke-packaged-runtime.ts` → `smokeDesktopRuntime()`）在 Linux 上先把归档根换成 `app.asar.unpacked/dsh` 再启动 Host（`hostRuntimeDirectory()`，有单测），归档完整性仍按 `app.asar` 校验，读到的就是解包后的同一批字节。

验证：

- `vitest run apps/desktop/tests/runtime-resources.spec.ts` 9 项、`apps/desktop/tests/smoke-runtime.spec.ts` 12 项、`apps/desktop/tests/main-startup.spec.ts` 187 项通过（含新增「打包 Linux 用随包 Node 启动 Host」）。
- `tsc -b apps/desktop/tsconfig.host.json` 通过；改动文件的 oxlint 0 错误。`linux-packaging.spec.ts` 断言 Linux 的 `asarUnpack` 含 `dsh/**/*` 而 Windows 不含；`cli-launcher.spec.ts` 按平台覆盖两条启动器路径。
- 附件探测的期望值在本机对真实 `attachment-local` 跑过一遍：`image/png 96×96 → image/webp 32×32, depth uchar, space srgb`，文件 33 字节原样读回。
- 真机跑过 `smokePreparedRuntime`：对 `2026.1208.0` 的 win-x64 预备运行时执行完整打包 smoke（CLI、预加载、Host、模式、附件、Office 全部阶段），输出 `SMOKE PASSED`。
- 12 月 10 日在 Debian x64 实测，同次构建的准备目录可以粘贴和读取图片，最终 DEB 却在首启与 CLI 入口加载时失败。安装版尚未通过。[DEB 与准备目录的对照](2026-12-10-selected-verification.md#8linux-发图的准备目录通过deb-失败)

## #46 模型名称为 deepseek1017 时不显示价格

结论：不是缺陷。会话页脚的金额是本机保守估算（`packages/guard/spend-limit`），只对 `rates` 里声明过的 provider/model 计价；`deepseek-v4.1-flash-1017` 是服务端 `/models` 新下发的路由，默认费率表只有 `deepseek-flash`、`deepseek-v4-flash`、`deepseek-v4-flash-vision-exp`，所以这些请求都计入「无法计价」，页脚按既有约定显示 `≥ ¥0.00`——`≥` 就表示已知金额是下限（见 `ui-settings-account` 的 `sessionPartial` 文案）。限额关闭时不拦发送；一旦打开限额，该路由会以 `SPEND_RATE_UNKNOWN` 拒绝并提示配置费率。

处理：不改进默认费率表。新模型的人民币价格没有随版本发布的依据，擅自加一条等于伪造价格。在 issue 追加说明后关闭；用户要金额，就给该模型补一条 `rates` 配置。
