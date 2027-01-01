<div align="center">

<img src="../desktop/resources/icon.svg" width="88" alt="DSHU 黑底白鲸标志">

# DSHU for Android

**在手机和平板上跑一整套 DSHU**

[English](README.md) | 中文

![平台](https://img.shields.io/badge/Android-9%2B%20%C2%B7%20arm64--v8a-2563EB?style=flat-square) ![内置系统](https://img.shields.io/badge/%E5%86%85%E7%BD%AE%E7%B3%BB%E7%BB%9F-Fedora%2045%20%C2%B7%20%E5%85%8D%20Root-0F172A?style=flat-square) ![内核](https://img.shields.io/badge/%E5%9F%BA%E4%BA%8E-DeepSeek%20Harness%200.4.0--rc.2-15803D?style=flat-square) ![许可](https://img.shields.io/badge/%E8%AE%B8%E5%8F%AF-GPL--3.0--only-A16207?style=flat-square)

[三个面板](#three-shared-panels) · [内置的 Fedora](#offline-dev-stack) · [手机和平板](#three-adaptive-layouts) · [用键盘打中文](#ime-and-shortcuts) · [后台运行](#background) · [备份与更新](#storage-and-updates) · [自行构建](#build-and-verify) · [限制](#limitations)

</div>

**DSHU for Android 介绍**

https://github.com/user-attachments/assets/39ff84d9-5492-497e-920b-fcd16825a243

[在哔哩哔哩观看高清版](https://www.bilibili.com/video/BV1Yy2xzwETN)。视频里说留出 3 GB 空间，实际请按下文留出至少 5 GB。

<details>
<summary>查看平板和手机界面截图</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="screens/hero-dark.webp">
  <img src="screens/hero-light.webp" alt="平板上打开 DSHU 工作台，手机上打开内置 Fedora 的终端">
</picture>

</details>

**DSHU for Android** 把整套 DSHU 装进手机和平板。服务直接跑在设备上，智能体在内置的 Fedora 45 里读写文件、执行命令，不需要 Root，也不用连着电脑。

四种模式、旁问和随问、费用面板、额度限制、跨对话记忆都在，用法和桌面版一样，见[项目首页](../../README.md)。这一页只讲 Android 版自己的东西。

开发工具随安装包带好，首次启动时离线装完。调用模型、登录账号和安装新软件需要联网。

> [!NOTE]
>
> 安装包随 [GitHub Releases](https://github.com/Water-Run/deepseek-harness-uncensored/releases/latest) 发布，也可以[自行构建](#build-and-verify)。设备要求 Android 9 以上、`arm64-v8a`，请装在主用户下，安装前留出至少 5 GB 空间：首次启动会检查是否还有 3 GB，安装包和展开的文件另算。

<a id="three-shared-panels"></a>
## 三个面板

顶部是文件、开发、终端三个标签，点按或左右滑动切换。三个面板共用一个主目录：智能体在开发页写好的代码，切到文件页就能打开，切到终端就能运行。

<img src="screens/three-panels.webp" alt="文件、开发、终端三个面板的手机截图">
<p align="center"><sub>文件 · 开发 · 终端</sub></p>

- **开发**：DSHU 的主界面，启动后先停在这里。选好工作区，登录 DeepSeek 账号或填入 API Key，就可以开始对话。
- **文件**：浏览主目录，长按可以多选。代码可以直接编辑，Markdown、图片、PDF 和音视频可以预览，二进制和超过 2 MiB 的文件只读显示开头一段。在文件夹菜单里可以就地新建终端，或把它添加为工作区。
- **终端**：打开就是 fish，停在当前工作区。可以开多个窗口，各自保留进程和输出。双指缩放字号，看宽日志时在终端菜单里打开“宽屏横向滑动”，按 80、100 或 120 列显示。点按输出里的链接会在内置浏览器中打开，右上角菜单可以改用系统浏览器；点按文件或目录的路径，可以直接在文件页打开。窗口标题旁的文件夹按钮打开当前目录。

存放对话和配置的 `~/.dsh-uncensored`，以及默认的 `~/work`，在文件页里不能删除或移动。滑动容易误触的话，在 *设置 → 通用* 关掉“允许全屏滑动切换”，之后只有从屏幕边缘滑动才会切换。

想在手机上接着用电脑里的会话，可以把电脑 *设置 → 远程* 中的链接粘贴到“连接桌面端”。连接后只有开发页显示电脑上的内容，文件和终端仍然属于这台设备。

<a id="offline-dev-stack"></a>
## 内置的 Fedora

DSHU 服务、智能体执行的命令和你打开的终端，都在同一套 Fedora 45 里。你在终端用 `dnf` 装好的软件，智能体也能直接用。

首次启动要展开系统和工具，一般需要 2 到 5 分钟，进度页和通知栏都会显示进度。

<img src="screens/bootstrap-ink.webp" alt="首次启动准备离线工具，进度 87%">
<p align="center"><sub>首次启动，正在准备离线工具</sub></p>

| 分类 | 已经装好的工具 |
| --- | --- |
| 语言与编译 | Node.js 24、Python 3.15（`pip`、`uv`、`ruff`）、GCC / G++、Rust、Go、Zig、Nim、Ruby、Lua / LuaJIT |
| 构建与调试 | CMake、Ninja、Make、`just`、`ccache`、GDB |
| 数据库 | SQLite、Valkey（兼容 Redis）、PostgreSQL 和 MariaDB / MySQL 客户端 |
| 编辑与命令行 | Neovim、`micro`、`tmux`、`git`、`lazygit`、`ripgrep`、`fd`、`fzf`、`bat`、`eza`、`jq`、`yq`、`btop`、`fastfetch`、`ssh` |

Fedora 靠 [PRoot](https://github.com/termux/proot-distro) 在普通应用权限下运行。PRoot 和终端控件来自 Termux 项目，都装在 DSHU 自己的目录里，手机上已有的 Termux 不受影响。

<a id="three-adaptive-layouts"></a>
## 手机和平板

界面跟着窗口大小走。旋转屏幕、分屏或接上键盘鼠标时会重新排版，不用手动切换。

<img src="screens/form-factors-home.webp" alt="同一个首页在手机竖屏、平板和手机横屏下的样子">
<p align="center"><sub>同一个首页：手机竖屏、平板、手机横屏</sub></p>

- **手机竖屏**：侧栏收进抽屉，模型和余额等菜单从底部弹出，设置分成两级。
- **手机横屏**：顶栏和工具栏变窄，侧栏只留一列图标，把高度让给内容。
- **平板**：和桌面版一样，左侧栏常驻，右侧可以展开文件、终端和旁问。

<a id="ime-and-shortcuts"></a>
## 用键盘打中文

以前在 Termux 里接上实体键盘，是打不了中文的。DSHU 的终端为此重做了输入：拼音直接在光标处组词，候选栏跟着光标走，选好的字再送进终端。给平板配上键盘，写中文提交说明、改中文配置都不用再绕到别的应用里复制。

<img src="screens/tablet-keyboard-3d.webp" alt="平板接上键盘使用终端，右上角显示中文输入已开启">
<p align="center"><sub>平板接上键盘使用终端，右上角的“中文”表示正在使用输入法。屏幕内容为小米平板 6 Pro 实机截图</sub></p>

- **临时关掉输入法**：点右上角的“中文”，或按 `Ctrl + Shift + I`，当前窗口改为命令输入，再按一次换回来。
- **组合键**：`Ctrl` 和左 `Alt` 的组合键直接送进终端，`tmux` 和 `nvim` 里照常使用。`Ctrl + 空格`、`Ctrl + Shift` 和右 `Alt` 留给输入法。
- **没接键盘时**：终端底部有一排 `Esc`、`Tab`、`Ctrl`、`Alt` 和方向键，向左滑还有更多。

<details>
<summary>查看全部快捷键</summary>

| 快捷键 | 操作 |
| --- | --- |
| `Ctrl + Alt + 1 / 2 / 3` | 切换到文件 / 开发 / 终端 |
| `Ctrl + Shift + T / W / L` | 新建终端 / 关闭终端 / 窗口列表 |
| `Ctrl + Tab` / `Ctrl + Shift + Tab` | 下一个 / 上一个终端窗口 |
| `Ctrl + PageDown` / `Ctrl + PageUp` | 下一个 / 上一个终端窗口 |
| `Ctrl + Shift + C / V` | 在终端复制 / 粘贴 |
| `Ctrl + Shift + I` | 切换中文输入和命令输入 |
| `Ctrl + S` / `Ctrl + F` | 保存文件 / 查找 |
| `PageUp` / `PageDown` | 图片或 PDF 的上一页 / 下一页 |
| `Ctrl + 加号 / 减号 / 0` | 放大 / 缩小 / 重置终端字号，预览时用于缩放 |

</details>

<a id="background"></a>
## 后台运行

任务跑起来以后可以切到别的应用，常驻通知会显示服务状态和正在运行的终端数量。编译这类耗时长的任务，建议先在 *设置 → 通用* 打开“保持后台唤醒”，再到“后台保活设置”里关闭电池优化、允许通知。即便如此，内存紧张时系统仍可能结束后台进程。

应用被系统中断后，重新打开会先告诉你上次没有正常结束，由你决定是否启动服务。没跑完的命令不会自动重跑，模型请求也不会重发。

如果只是开发页停止显示，点“重试”就能恢复，服务和终端不受影响。

<a id="storage-and-updates"></a>
## 备份与更新

项目和对话放在主目录，Fedora 系统单独存放，更换系统不会动到你的项目。备份也分成两份，都在 *设置 → 通用 → 存储管理* 里：

| | 个人备份 | 系统镜像 |
| --- | --- | --- |
| 适合 | 换设备、卸载前留底 | 保留装好的软件和系统配置 |
| 包含 | 主目录里的项目、对话、配置和隐藏文件 | Fedora 系统、软件包和系统配置 |
| 不包含 | Fedora 软件包、网页登录状态 | 项目和对话 |
| 格式 | 加密 ZIP，配一个恢复码 | `.dshu` 文件，不加密 |

> [!WARNING]
>
> 卸载应用会删掉设备上的全部 DSHU 数据，请先导出个人备份。恢复码每次备份都不同，丢了就打不开那份备份，请和备份文件分开保管。

导出后，应用会重新读一遍文件，核对内容是否完整。如果提示无法确认，先别删本机数据，换个位置再导出一次。恢复备份或导入镜像时，原来的主目录或系统会留作本机备份，随时可以换回。备份和镜像都可能带有私钥等敏感内容，也只应导入自己信任的文件。

在 *设置 → 通用 → 应用更新* 或 *关于 → 检查更新* 里可以检查新版安装包。下载支持断点续传并核对校验值，安装前会确认签名是否一致；签名不一致时，先导出个人备份再换装。内置系统有变化时，应用会先准备好新系统，检查通过再切换，旧系统保留。更新失败时，进入存储管理选择“沿用已安装的 Fedora”，可以继续用原来的系统。

<details>
<summary>从早期测试包换到新设备</summary>

先在原设备上覆盖安装新版并启动一次，再导出个人备份。早期版本把一部分会话和附件存在 Fedora 系统里，新版启动时会把它们搬回主目录。直接使用旧版导出的 ZIP，可能因为缺少这些内容而无法恢复。

</details>

<a id="build-and-verify"></a>
## 自行构建

需要 Python 3.11+、curl、支持 Linux 交叉编译的 Zig、JDK 21、Android SDK platform 36、build tools 35.0.0（或 36.0.0）和 NDK 28.2.13676358，并设置好 `ANDROID_HOME` 与 `JAVA_HOME`。在仓库根目录执行：

```sh
pnpm install --frozen-lockfile
pnpm run test:android
pnpm run build:android
pnpm run build:check
```

候选 APK 生成在 `apps/android/app/build/outputs/apk/candidate/app-candidate.apk`，使用本机的 Android 调试密钥签名。公开发布的 APK 供旁载安装，使用署名 `WaterRun` 的自签名证书，不需要应用商店或第三方颁发的证书。密钥只在第一次发布前生成一次，构建命令每次发布都要执行：

```sh
export DSHU_ANDROID_KEYSTORE="$HOME/.dshu-signing/dshu-android-release.p12"
export DSHU_ANDROID_KEY_ALIAS=dshu
export DSHU_ANDROID_KEYSTORE_PASSWORD='<your password>'
export DSHU_ANDROID_KEY_PASSWORD="$DSHU_ANDROID_KEYSTORE_PASSWORD"

# Once, before the first release
mkdir -p -m 700 "$HOME/.dshu-signing"
keytool -genkeypair -storetype PKCS12 -keystore "$DSHU_ANDROID_KEYSTORE" -storepass:env DSHU_ANDROID_KEYSTORE_PASSWORD -alias "$DSHU_ANDROID_KEY_ALIAS" -keyalg RSA -keysize 4096 -validity 10950 -dname "CN=WaterRun"

# For every release; builds app-release.apk
python apps/android/runtime/prepare.py --release
```

以后每个版本都用同一个 `dshu-android-release.p12`。签名不同的安装包不能直接覆盖安装，请把该文件和密码分开备份到仓库之外，不要提交。从 `2026.12.31.0` 起，官方安装包的证书 SHA-256 指纹固定为：

```text
31245e837aaab45a9e7bbf09445747c7fc3d4ba9679490e0e022571f600b0314
```

发布前用 `apksigner verify --print-certs app-release.apk` 核对，指纹不同就不能发布。版本号只增不减。

<details>
<summary>在模拟器上运行设备测试</summary>

测试会创建项目、切换系统并反复启停服务，请使用单独的 `x86_64` 模拟器。把 `emulator-5596` 换成 `adb devices` 显示的序列号，Windows 上使用 `gradlew.bat`。

```sh
python apps/android/runtime/prepare.py --abi x86_64
cd apps/android
./gradlew -Pabi=x86_64 app:assembleDebug app:assembleDebugAndroidTest
adb -s emulator-5596 install -r -t app/build/outputs/apk/debug/app-debug.apk
adb -s emulator-5596 install -r -t app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
cd ../..
```

先打开一次应用，处理完通知权限弹窗，再从应用里停止服务，然后执行：

```sh
pnpm run test:android:device -- --serial emulator-5596
```

</details>

<details>
<summary>构建脚本做了什么</summary>

[prepare.py](runtime/prepare.py) 按固定清单下载并校验[启动组件](runtime/termux.lock)、[Fedora 基础镜像](runtime/fedora.py)和 [RPM 软件包](runtime/fedora.lock)，再从源码编译[带补丁的 PRoot](runtime/proot.py)、伪终端和文件锁，检查 16 KiB 页对齐与 `GNU_RELRO`。设置 `DSHU_ANDROID_CACHE` 可以复用下载好的文件。同一 ABI 已经准备过、只改了 Web 或 Host 时，可以加 `--host-only`。

[locks.py](runtime/locks.py) 列出 Fedora 和 Termux 的可用更新并核对依赖，加 `--write` 改写两份清单。Termux 会删除旧版本，下载报 404 时先运行它。更新步骤见[运行环境维护](../../.agents/requirements/2026-12-31-android-runtime.md#跟进-fedora)。

</details>

<a id="limitations"></a>
## 限制

- **不是虚拟机**：PRoot 与应用共用 Android 内核和权限，没有完整的 `systemd`，也不能加载内核模块或运行 Docker。不要用它隔离不可信的程序。
- **手机内核有限制**：不能监听 1024 以下的端口。AddressSanitizer 一类的工具在多数手机上不能运行，可以改用 `valgrind`。
- **大量读写文件时较慢**：安装依赖、遍历大型仓库会比电脑上慢。Linux 4.8 以前的内核还要使用更慢的兼容方式。
- **部分桌面功能不可用**：桌面操控、Landlock、Frida 和 Kuna 反编译器不支持 Android。
- **系统 WebView 不能太旧**：版本过低时开发页打不开，应用会提示更新，文件和终端仍可使用。

文件浏览器的目录导航、排序和多选改自 [Material Files](https://github.com/zhanghai/MaterialFiles)，代码编辑使用 [Sora Editor](https://github.com/Rosemoe/sora-editor)，终端控件与 PRoot 来自 [Termux](https://github.com/termux)，内置系统是 [Fedora Linux 45](https://fedoraproject.org/misc/)。

Android 安装包以 GPL-3.0-only 发布，全部组件与许可见[第三方声明](NOTICES.md)。
