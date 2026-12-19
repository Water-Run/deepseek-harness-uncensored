# 远端 Windows 打包操作手册（2026-12-07 实测）

本机（Windows 工作站）没有打包所需的算力与工具链，正式包与测试包都在打包机上出。这份手册记录在 `blue`（`192.168.10.104`，8 核，197 GB 空闲，VS 2022 BuildTools 14.44）上跑通 `package:win:x64:unsigned` 的完整步骤，以及每一步为什么需要它。

## 打包机通道

Windows x64 与 Linux x64 的 DEB 从本机直连；Linux x64 的 RPM 在 waterrun 跳板机上直接打（那台是 Rocky Linux）；macOS arm64 与 Linux arm64 从跳板继续跳。不要在跳板上找 `mint`。

| 目标 | 入口 | 继续 |
| --- | --- | --- |
| Windows x64（EXE） | `ssh blue`（`192.168.10.104:26222`，Administrator） | — |
| Linux x64（DEB） | `ssh red`（`192.168.10.57:26022`，yynicepc，Debian 13） | — |
| Linux x64（RPM） | `ssh -p 22222 waterrun@evader84.picp.io`（即 `ssh green`，`192.168.10.40:22222`，Rocky Linux） | 就在这台跳板机上打包 |
| Linux arm64（DEB） | 跳板机 | `ssh dgxspark` |
| macOS arm64（DMG） | 跳板机 | `ssh yymacstudio` |

## 交付形态：unsigned

本轮四个平台一律出 unsigned 包，和上一版保持一致：不配签名证书、不做公证。构建文件名带 `-unsigned`，公开附件由收集器改名。打包配置保留更新源，能否发现、下载及安装需分平台实测。未完成实测前只指引用户手动覆盖安装。

## 一、打包机前置

| 依赖 | 要求 | 检查方法 |
| --- | --- | --- |
| Node | 按根清单使用 `^24.22.3` 或 `>=26.13.1` | `node -v` |
| pnpm | 11.28.5，与仓库 `packageManager` 一致 | `npm i -g pnpm@11.28.5` 后 `pnpm -v` |
| git | 任意近期版本 | `git --version` |
| VS 2022 BuildTools | MSVC v143 14.44 工具集 + **Spectre 缓解库** | 见第二节 |
| .NET SDK | 10 或更高版本，用于编译 Windows 电脑操作辅助程序 | `dotnet --version` |
| 磁盘 | 至少 120 GB 空闲（依赖 + 载荷 + 安装包） | `(Get-PSDrive C).Free/1GB` |

`.env.windows` 必须存在，`package-target.ts` 在读取打包设置时直接报错退出。unsigned 包用仓库里的示例值即可（应用 ID、更新源与 npm registry），不需要证书字段；证书字段缺失时 electron-builder 输出 `no code signing certificate configured, signing is skipped`。

## 二、补齐 Spectre 缓解库

`package-target.ts` 在打包开头跑 `requireDesktopToolchain`，它用 MSBuild 编译一个带 `/p:SpectreMitigation=Spectre;CheckMSVCComponents=true` 的空工程。缺少 Spectre 库时以 `error MSB8040` 失败，正式包与测试包都一样，没有跳过开关。

VS 安装器在 SSH 会话里不可用：`vs_installer.exe modify --quiet` 仍以 UI 模式启动（`dd_*.log` 里 `quiet: False`），无桌面会话时以 `87`（参数错误）或 `1`（`Didn't find any channel feed`）退出。可行做法是按需从 VS 目录里取官方载荷：

1. 在打包机读 VS 目录（`C:\ProgramData\Microsoft\VisualStudio\Packages\_Channels\*\catalog.json`），找到 `Microsoft.VisualStudio.Component.VC.14.44.17.14.x86.x64.Spectre`，取出依赖里的 `Microsoft.VC.14.44.17.14.CRT.{x64,x86}.Desktop.spectre.base`。
2. 下载两个 `.vsix`（各约 50 MB），解压后是 `Contents\VC\Tools\MSVC\14.44.35207\lib\spectre\{x64,x86}\*`。
3. 把内容放进 `C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Tools\MSVC\14.44.35207\lib\spectre\{x64,x86}`。
4. 复验：用 `MSBuild.exe` 对同款探针工程跑一次，`exit=0` 即通过。

这条路径只增加工具集里的库文件，不注册 VS 组件，也不改动已安装的产品清单。

## 三、把源码放到打包机

GitHub 在打包机上几乎不可达（实测 10 分钟只拉到 0.7 MB），不要直接 clone。用浅 bundle 传：

```sh
# 本机
git clone --depth 1 file://D:/Coding/deepseek-harness-uncensored .tmp/shallow
cd .tmp/shallow && git bundle create ../dshu-shallow.bundle HEAD   # 约 75 MB
scp .tmp/dshu-shallow.bundle blue:C:/dshu-build/dshu.bundle

# 打包机
git clone C:\dshu-build\dshu.bundle C:\dshu-build\repo
# 浅 bundle 克隆后 git 不认父提交，补一个 shallow 边界
Set-Content C:\dshu-build\repo\.git\shallow (git -C C:\dshu-build\repo rev-parse HEAD) -NoNewline
```

克隆后必须核对 `git log -1` 的提交与 `git status --porcelain` 为空——打包会把提交和 dirty 状态写进产物元数据。

## 四、预置下载缓存

打包会从 GitHub 拉 Electron、primary-runtime（Node、Python、pnpm、Kuna）和 frida 预编译包；在打包机上这些都要预置，否则会卡在等网络。三份缓存来自一台已经打过包的机器：

| 缓存 | 打包机目标位置 | 来源 |
| --- | --- | --- |
| 载荷归档（按 sha256 命名） | `apps/desktop/.desktop-build/downloads/` | 打包机或本机同名目录，约 450 MB |
| electron-builder 工具 | `%LOCALAPPDATA%\electron-builder\Cache\` | 同上，约 45 MB |
| frida 预编译包 | `%APPDATA%\npm-cache\_prebuilds\` 与 `%LOCALAPPDATA%\npm-cache\_prebuilds\` | 文件名 `*-frida-v<版本>-napi-v8-win32-x64.tar.gz`，约 50 MB |

`prepare:dsh` 里的 `node-gyp rebuild` 还需要 Python；打包机没装 Python 时，把 `npm_config_python` 指向载荷自带的解释器（`runtime\primary-runtime\dependencies\python\python.exe`，打包中途由 `prepare:runtime` 解出），不必额外安装。

## 五、构建与打包

```powershell
cd C:\dshu-build\repo
pnpm install --frozen-lockfile
pnpm run build          # 11 道门，8 核约 7 分钟
$env:npm_config_python = 'C:\dshu-build\repo\apps\desktop\.desktop-build\targets\win-x64\runtime\primary-runtime\dependencies\python\python.exe'
pnpm --dir apps/desktop run package:win:x64:unsigned -- --build-version 2026.12.07.0
```

`--build-version` 让测试包带上与已发布版本不同的日期版本，关于页可以直接分辨；正式发版时改 `product.json` 并走同一命令，不加这个参数。

## 六、产物与验收

在候选源码上先运行 `pnpm run build`，再运行 `pnpm run verify:release-regressions --receipt <新文件.json>`。后者覆盖桌面依赖与 Linux 解包、CUA 冷安装、子智能体工作目录错误、隐私拒答会话回放，以及中英文各六个隐私样本和一个公开字段对照。回放需要 PowerShell，真实模型检查需要 `DEEPSEEK_API_KEY`。回执中任何缺失、失败或待复核的样本都要保留并调查。

在 Debian 上对候选 DEB 执行 `python3 scripts/acceptance/linux-media.py <候选.deb> --results <证据目录>`。在启用了 Windows Sandbox 的 Windows 主机上，对同一候选提交的 EXE 执行 `pnpm run verify:desktop-sandbox -Installer <候选.exe> -ResultRoot <证据目录>`。将两份成品的 SHA-256 与各自的回执一起留存，核对 Debian 的缩略图和图像尺寸、Windows 的 `shell-text` 及整体结果。打包机跳过 Sandbox 时，把同一个 EXE 复制到验收机后核对摘要，再运行该步骤。

产物在 `apps/desktop/.desktop-build/targets/win-x64/unsigned-artifacts/runs/<时间戳>/`：`deepseek-harness-uncensored-<版本>-win-x64-unsigned.exe`、同名 `.blockmap` 与 `win-unpacked/`。

打包脚本自带这些检查，全部通过才算成功：`CLI and primary payload version <版本> matched`；`selectable mode comparison` 的 `expected` 与 `visible` 都是 `standard,security,reverse,writing`，`missing`/`unavailable` 为空；Host 启动后 `dsh web` 打印带 token 的地址；Office 的 DOCX/XLSX/PPTX 往返与重算通过；`runtime payload: ConPTY long path` 通过。

包内另外要核对的交付物：`resources/runtime/cli/export-headless.js`、`resources/runtime/cli/bin/export-headless.cmd`、`resources/runtime/cli/bin/dsh-uncensored.cmd` 都存在。

拿回本机后核对 SHA-256 与远端一致，再安装测试。按[真机验收](2026-12-06-real-usage-acceptance.md)逐包记录七项结果，测试完覆盖安装回正式版。

卸载检查不在安装器默认冒烟里，打包后是必做步骤。在仓库根目录运行，不要加 `--compile-only`：

```powershell
node apps/desktop/scripts/test-windows-installer.mjs --uninstall-only
```

该命令编译中英文安装器的卸载夹具，并在预置数据上跑交互、静默、`--updated` 与 `/KEEP_APP_DATA` 等卸载回归。`--compile-only` 只证明能编译，不能代替这次检查。

## 七、仍未覆盖

正式发版还要在四个平台同提交打包并执行各自的真机验收，签名与公证按当次发布策略核对。

## 八、上传清单与更新索引

按[桌面发布说明](../../apps/desktop/publishing/README.zh.md)收集 12 件。三份辅助文件命名为 `DSHU-<版本>-mac-arm64.zip`、`DSHU-<版本>-mac-arm64.zip.blockmap`、`DSHU-<版本>-win-x64.exe.blockmap`。Linux x64 两个安装包共用一个索引，分机出包时核对两条记录的大小与 SHA-512。索引不匹配时停止，重新取得与两份成品一致的索引。

上传清单的每行是相对路径。不要追加 `#标签`，GitHub 会用标签替代显示文件名。发布后校验时传入原收集目录，以同时核对 ZIP 与两份 blockmap。

## 九、构建与发布后清理

打包回传、候选淘汰或正式发布公开校验通过后，必须立即按[构建后清理规范](post-build-cleanup.md)清理本机 `%USERPROFILE%/DSHU-Deliveries/` 中的大体积安装包与中间目录（仅保留轻量回执和记录），并同步清理各打包机及临时浅克隆/bundle 传输目录，避免占满 C 盘或打包机磁盘。
