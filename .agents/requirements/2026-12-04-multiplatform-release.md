# DSHU 2026.12.04.0 多平台打包与发布准备

源码已推送到 `main`（`7aac3e2797`）。本文记录每个平台从这份提交产出发行资产的方式、当前证据与缺口。打包脚本按主机平台自校验：Windows 目标只能在 Windows x64 上构建，Linux 目标需要 Linux 主机，macOS 目标需要 macOS，因此本机只能产出 Windows x64 安装包。

## 平台矩阵

| 目标 | 命令 | 主机要求 | 产出 |
| --- | --- | --- | --- |
| Windows x64 | `pnpm run package:desktop:win:x64:unsigned` | Windows x64、Node 24、VS 2026 + Spectre 库、Python、NSIS | `deepseek-harness-uncensored-2026.12.04.N-win-x64-unsigned.exe` 加 `.blockmap`、`latest.yml` |
| Linux x64 | `pnpm run package:desktop:linux:x64:unsigned` | Linux x64、`cc`、`musl-gcc` | amd64 DEB 与 tar.gz、`latest-linux.yml` |
| Linux arm64 | `pnpm run package:desktop:linux:arm64:unsigned` | Linux arm64（或带 qemu 的构建机）、`cc`、`musl-gcc` | arm64 DEB 与 tar.gz、`latest-linux-arm64.yml` |
| macOS arm64 | `pnpm run package:desktop:mac:arm64:unsigned` | Apple Silicon、Xcode 命令行工具 | DMG 与更新 ZIP、`latest-mac.yml` |

签名版本把 `:unsigned` 去掉，并需要对应平台的证书链：Windows 走 `apps/desktop/.env.windows` 与 `windows-signing` 流程，macOS 走公证凭据。未签名构建不含自动更新源，只能做安装验收。

## 本机可产出的部分（Windows x64）

本次从提交 `299ffd4574` 构建（工作树因未提交的发布说明而标记 dirty），产物 `deepseek-harness-uncensored-2026.12.05.0-win-x64-unsigned.exe`，452,322,663 字节，SHA-256 `7290d806…`，构建号 2026.12.05.0、产品版本 2026.12.04.0。验收链：

1. 工具链：`python -m pytest` 无关；打包前脚本自检 MSVC/Spectre、tar、NSIS。本机默认工具集 14.51 缺 Spectre 库会报 MSB8040，需 `VCToolsVersion=14.52.36629` 与 `MSVCPreviewEnabled=true`。
2. 打包 26 个阶段全部成功：构建 11 门、原生插件、运行时安装与解包、Host 烟测、blockmap 校验、打包运行时烟测。
3. Host 烟测断言：新会话可选模式恰为 `standard, security, reverse, writing`，`ptc`/`minimal` 只注册不可选，默认项为缺省，`nativeAnalysis` 为真；Office 技能加载与 DOCX/XLSX/PPTX 转换、渲染、重算通过。
4. Windows Sandbox 安装验收 `pass`：安装返回 0、启动器存在、启动成功、窗口可见且可响应。

## 其他平台的准备状态

| 项 | 状态 |
| --- | --- |
| Linux 打包脚本 | 存在（`package:linux:x64|arm64[:unsigned]`），本机执行 `--check` 明确拒绝：`linux-x64 requires a Linux x64 build host` |
| Linux 前置工具 | 未在本机验证；脚本要求 `cc` 与 `musl-gcc`（静态与共享链接），Linux 主机上需先装好 |
| macOS 打包脚本 | 存在（`package:mac:arm64[:unsigned]`），需要 Apple Silicon 主机与 Xcode 命令行工具 |
| 应用内更新元数据 | 未签名构建不生成自动更新源；签名构建才写 `latest*.yml` 并把渠道指向本仓 Release |
| 第三方声明 | `THIRD_PARTY_NOTICES.md` 由 `verify-third-party-notices` 生成；Windows 运行时清单上次有 9 条待复核，需随最终包重跑 |
| 各平台验收 | 均未执行：需要对应主机上完成「安装 → 启动 → 四模式 → 网安进入确认 → 逆向 `rea_tools` → 关于页」这套走查 |

## 发布顺序建议

1. 在 Linux x64 与 arm64 主机上各跑一次 `package:desktop:linux:*:unsigned`，按同一套验收走查，记录哈希。
2. 在 Apple Silicon 上跑 `package:desktop:mac:arm64:unsigned`，确认 DMG 安装与窗口可用。
3. 四个平台的产物齐备后，按 `apps/desktop/packaging/README.md` 的签名流程产出签名版本与 `latest*.yml`，再在受控更新源上验证「上一版能发现并取得本版」。
4. 资产核对完成后发布 GitHub Release，正文采用 `发布稿/Release-下一版.md`。

## 未解决、可能影响发布的项

| 项 | 影响 |
| --- | --- |
| 会话快照语料仍有失败 | `pnpm run test:snapshot` 未全绿；其中 `agent-preset-registry` 的默认值问题已修，其余为个别场景录制输入与期望不符，需要 `DSH_SNAPSHOT=record` 重录（要 `DEEPSEEK_API_KEY`） |
| `viewer-*-artifact` 12 项 | `dsh-client-store` 的源面/产物面装配问题，属构建图 |
| 浏览器执行租约 | 上游删除逐会话租约后，目标保护改为注册期拒绝 + 逐调用守卫；`dsh-browser-use` 与 `browser-use-runtime` 仍并存 |
| 子进程夹具超时 | `plugin-manager` 7 项在默认 5s 下可能踩线，放宽超时即通过 |

## 2026-12-06 实际发布记录

`v2026.12.05.0` 已发布，四个平台各有产物，版本号统一为 `2026.12.05.0`。

| 平台 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| Windows x64 | `DSHU-2026.12.05.0-win-x64.exe` | 452,323,333 | `bfdac1c45e6f04e9f411318b041435543f5ae33a2b2cfee017b87aa29d5b16cc` |
| macOS arm64 | `DSHU-2026.12.05.0-mac-arm64.dmg` | 385,280,414 | `3185d55128461cec96e165cac9a6bfa72b15b3f9ba250fc909b333db71e797e2` |
| macOS arm64 更新包 | `DSHU-2026.12.05.0-mac-arm64.zip` | 507,355,931 | `febe78fb266bb69263157dd15edf0df4195c0e1f9f7c5c784f38b73a0ca9e006` |
| Linux x64 DEB | `DSHU-2026.12.05.0-linux-x64.deb` | 444,314,588 | `962313cd4900f394242b89765c3ebbddc840e107aa2bca3d14ee5b72072b4942` |
| Linux x64 RPM | `DSHU-2026.12.05.0-linux-x64.rpm` | 365,872,501 | `947f7639830ad73f76a1ab3db1eb1b60d00ba465e3e6759c1f399344816f7851` |
| Linux arm64 DEB | `DSHU-2026.12.05.0-linux-arm64.deb` | 405,772,380 | `0123808ecb006b93a18f1d3aad74148af59f9e59f27b5fb1d33f4469b5ba6825` |

- 发布资产名统一为 `DSHU-<版本>-<平台>-<架构>`，由更新器按名选包；说明正文带一份 `dshu-installers-v1` 校验表。
- macOS 与 Linux 的包经过一次同名替换：`dsh-session-query-sqlite` 未登记进聚合工程、`dsh-uncensored-armor` 与 `dsh-refusal-retry` 只出声明，干净构建后三者缺 `lib/`，宿主启动即 `sessionController unavailable`。修复见提交 `09939c4e8c`，替换后的哈希见上表。
- 打包流程已加 `runtime:declared-entries` 一步，随包分发的包只要声明的入口缺失就中止打包。
- 真机自动验收在 macOS arm64 与 Windows x64 上均为 5/5 通过（入口齐全、无导入失败、四模式可选、shell 可访问、`sessionController` 在线）；模型回复与破甲两项需要 `DEEPSEEK_API_KEY`，见 [真机验收清单](2026-12-06-real-usage-acceptance.md)。