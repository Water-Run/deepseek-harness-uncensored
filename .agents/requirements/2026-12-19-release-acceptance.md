# DSHU 2026.12.19.0 发布验收

[GitHub Release](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.19.0) · [发行说明与校验值](../../发布稿/Release-2026.12.19.0.md) · [RC.4 内核适配](../../kernel/0.3.0-rc.4/review.md)

2026 年 12 月 19 日发布。标签对应统一构建提交 [`dcbf2c3ccf`](https://github.com/Water-Run/deepseek-harness-uncensored/commit/dcbf2c3ccff8e00d272b35eb201cac77d25e2c3b)（树摘要 `20dc836307ebecb5e1fbb7bf0617131e3bf2e548`）。五平台安装包与配套更新附件全部来自同一源码提交，沿用未签名打包流程。

## 图片、模型与核心功能

五个成品包分别通过 `real-usage.mjs` 全部 7 项检查（0 跳过），每包核对 425 个运行时包且无漏打入口；另在各包运行时中将随机排列的三色 PNG 附件发送给 DeepSeek Flash，五次返回全部准确：

| 平台 | 色块从左到右 | 模型返回 |
| --- | --- | --- |
| Windows x64 | 红、黄、绿 | `red yellow green` |
| macOS arm64 | 蓝、红、黄 | `blue red yellow` |
| Linux x64 · DEB | 红、绿、黄 | `red green yellow` |
| Linux x64 · RPM | 蓝、黄、红 | `blue yellow red` |
| Linux arm64 · DEB | 蓝、黄、绿 | `blue yellow green` |

五个平台实包均核对并通过：

- 内核 `0.3.0-rc.4`（含 Bash 工具运行时允许省略 `description` 且空白 `description` 显式报错）。
- `dsh-purge Community v1.8.16` 原生能力对齐（四臂重试 `[1,2,3,4]`、中文拒答识别加固、无工具末臂清面 Off 救援、会话日志自动排除及 100% 0 重试隐私底线对照）。
- 内置 REA `7.2.0`（288 个工具）、Frida `17.23.2`、Kuna `1.1000` 及 Seep 345 篇参考文本（`kb_search` / `kb_read` 主动调用与 `rea_identify_header` 实测触发）。
- 余额 403 降级查询与多币种非零优先显示修复（#62、#63）、写作素材与冷重启持久化，以及保持四主模式（缺省、网安、逆向、写作）与五页设置界面（无多余设置项）。

## 分平台安装、升级与桌面端验收

- **Windows x64**：Windows Sandbox 自动安装验收 `8/8 ACCEPTED`（可见可响应窗口，像素分布 `24.82`）；卸载器中英双语回归 `42/42` 通过；实包浏览器 UI 验证（0 控制台错误、0 HTTP 4xx/5xx、关于页版本 `2026.12.19.0` / `0.3.0-rc.4`）；成品包 Frida `instrument_with_frida` 无 `EBUSY` 实测通过；用户本机实装验收通过。
- **macOS arm64**：DMG 挂载与更新 ZIP 的 `app.asar` SHA-256 逐字节一致；`dsh-cua-macos` 内置 `dsh-cua-native`（arm64 Mach-O、adhoc 签名、`codesign --verify --deep --strict` 通过）实机拉起并完成 JSON-RPC 握手（#61）；原生 Electron 桌面启动与 Web Host HTTP 200 实测 `10/10` 通过。
- **Linux x64 · DEB**：`umask 077` 构建，在 Debian 13 x64 容器内通过 root 洁净安装、从 `2026.12.16.2` 覆盖升级、非特权用户 UID `65534` 访问与卸载；`xvfb-run` 下真实 Electron 桌面启动与 Web Host HTTP 200 `9/9` 通过。
- **Linux x64 · RPM**：`umask 077` 构建，与 DEB 的 `app.asar` 逐字节一致；在 Fedora 44 容器内通过 root 洁净安装、从 `2026.12.16.2` 升级（保留 `/usr/bin/deepseek-harness-uncensored`）、UID `65534` 访问与卸载；`xvfb-run` 下真实 Electron 桌面启动与 Web Host HTTP 200 `9/9` 通过。
- **Linux arm64 · DEB**：`umask 077` 构建，在 Debian 13 arm64 容器内通过 root 洁净安装、从 `2026.12.16.2` 升级、UID `65534` 访问与卸载；`xvfb-run` 下真实 Electron 桌面启动与 Web Host HTTP 200 `9/9` 通过。

## 公开 Release 与更新索引校验

发布后运行 `pnpm exec tsx scripts/acceptance/verify-release.mjs --tag v2026.12.19.0 --from <collected>` 全部通过：

- GitHub Latest 指向 `v2026.12.19.0`，标题为 `DSHU 2026.12.19.0`，标签提交与 `dcbf2c3ccff8e00d272b35eb201cac77d25e2c3b` 一致。
- 全部 12 个附件均上传完整，文件大小、SHA-256 与本地收集清单逐一匹配，正文校验表与 `<!-- dshu-installers-v1 ... -->` 一致。
- `latest.yml`、`latest-mac.yml`、`latest-linux.yml`（DEB + RPM）与 `latest-linux-arm64.yml` 四份更新索引公开下载与 SHA-512 校验全部通过。

## 已知遗留与未覆项

- 本轮五平台深测复现了一个自 Electron `44.11.5`（上一正式版 `2026.12.16.2` 已存在）遗留的 `export-headless` 兼容性问题：Electron `44.11.5` 的 ASAR `fs.cpSync` 包装层仅调用单文件 `copyFileOut`，导致复制目录 `app.asar/dsh` 报 `ENOENT`。已登记至下一版 TODO 改为递归目录复制修复。
- Linux 端桌面启动在 `xvfb-run` 虚拟显示下完成，未在实体 X11/Wayland 图形会话中双击 `.desktop` 启动；旧客户端在线自动更新链路未做实机跨版升级演练。
