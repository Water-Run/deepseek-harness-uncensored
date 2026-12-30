---
description: "使用 Android 版 DSHU：内嵌免 Root Fedora 45 离线开发环境、三面板共享工作区、三种自适应界面形态、加密备份与构建验证。"
---

<div align="center">

<img src="../desktop/resources/icon.svg" width="88" alt="DSHU 黑底白鲸标志">

# DSHU for Android

**把完整的 Fedora 45 离线开发环境与 DSHU 智能体工作台装进手机与平板**

[English](README.md) | 中文

![平台](https://img.shields.io/badge/Android-9%2B%20%C2%B7%20arm64--v8a-2563EB?style=flat-square) ![运行环境](https://img.shields.io/badge/%E8%BF%90%E8%A1%8C%E7%8E%AF%E5%A2%83-Fedora%2045%20(PRoot)%20%2B%20Termux-0F172A?style=flat-square) ![内核](https://img.shields.io/badge/%E5%9F%BA%E4%BA%8E-DeepSeek%20Harness%200.4.0--rc.2-15803D?style=flat-square) ![许可](https://img.shields.io/badge/%E8%AE%B8%E5%8F%AF-GPL--3.0--only-A16207?style=flat-square)

[三种自适应形态](#three-adaptive-layouts) · [三面板协同](#three-shared-panels) · [离线开发工具栈](#offline-dev-stack) · [费用与余额](#costs-and-balance) · [平板与全页工作台](#tablet-and-full-page-workspace) · [输入法与快捷键](#ime-and-shortcuts) · [存储与更新](#storage-and-updates) · [构建与验证](#build-and-verify) · [限制](#limitations)

</div>

<p align="center"><img src="screens/tablet-keyboard-3d.webp" alt="连接磁吸悬浮键盘的 Android 平板三维展示：屏幕内为小米平板 6 Pro 实机截图，运行 Fedora 45 fish 终端与 fastfetch，顶栏启用中文输入法模式"></p>
<p align="center"><sub>平板外接键盘与终端工作台（屏幕内为实机截图）：Fedora 45（PRoot）fish 终端、常驻窗口侧栏、中文输入法模式与底部 TUI 扩展键</sub></p>

**DSHU for Android** 将桌面端完整的 **DeepSeek Harness Uncensored** 能力带到 Android 手机与平板。应用通过重定位后的私有 **Termux** 引导组件运行免 Root 的 **Fedora Linux 45（PRoot）** 容器，在设备本地启动带鉴权回环端口的 `dsh --profile web` 服务，并与原生 **文件管理器**、**多窗口 fish 终端** 共享同一主目录与工作区。

除模型调用、账号登录、联网装包和访问外部目标需要网络外，所有离线工具链、文件编辑预览、代码执行与加密备份均在设备本机独立完成。

<a id="three-adaptive-layouts"></a>
## 三种自适应形态

Android 版不提供割裂的「手机模式 / 双栏开关」，而是根据实时窗口宽度、可用高度与指针类型，在**手机竖屏**、**手机横屏紧凑**与**平板类桌面**三套界面之间自动切换；横竖屏旋转、分屏或连接键鼠均实时响应。

<img src="screens/form-factors-home.webp" alt="同画面比对三种页面样式：左为手机竖屏原生居中大图标与对称胶囊，右上为平板大屏类桌面常驻左侧栏，右下为手机横屏紧凑顶栏与极窄图标侧轨">
<p align="center"><sub>同画面对比（首页）：手机竖屏 · 平板大屏（类桌面） · 手机横屏紧凑</sub></p>

| 形态 | 触发条件 | 典型交互特征 |
| --- | --- | --- |
| **手机竖屏** | 窄屏竖向触控视口 | 大号鲸鱼居中叠放在标语上方，工作区与模式胶囊左右对称；呼出 `+`、`/`、`@` 菜单时自动收起欢迎区以免与软键盘重叠；304 dp 局部滑出抽屉、底部下拉关闭抽屉（余额 / 模型 / 统计读数）、二级分类设置页与全屏旁问子页。 |
| **手机横屏紧凑** | 矮高横屏触控视口 | 自动收紧顶栏、工具条、终端扩展键与文件行距，避让两侧挖孔；左侧切为极窄图标侧轨，文件主目录快捷入口转为单行胶囊，费用页与会话区自动转为紧凑左右双栏；软键盘弹出且高度极小时导航切换至紧凑左侧栏。 |
| **平板大屏（类桌面）** | 宽屏平板（如 `1152×720 dp`） | 完整保留类桌面常驻左侧栏、横向标题、锚定浮层、三栏 DockLayout 右侧栏与终端常驻窗口列表；点击侧栏余额卡直接弹出锚定浮层；**关于**、**设置**、**费用**、**YAML 编辑器**、**快捷键**与**跨对话记忆**等大页面自动全页铺满展示，无弹窗裁切。 |

<a id="three-shared-panels"></a>
## 三面板协同

应用始终启用 **文件**、**开发**、**终端** 三个面板，确保跨面板定位文件、打开内置查看器与工作区终端联动随时可用。顶栏居中导航的底部指示条实时跟随滑动，左上角抽屉按钮随抽屉展开即时高亮，右上角按当前面板承载专属操作（本机开发页在窄屏与平板竖屏展示对称右侧栏按钮、文件页展示目录/多选菜单、终端页展示会话菜单）。

<img src="screens/three-panels.webp" alt="Android 端三面板实拍：左为文件面板共享主目录，中为开发面板本机 DSHU，右为终端面板 Fedora 45 fish">
<p align="center"><sub>三面板共享同一 Fedora 45 主目录与工作区：文件 · 开发 · 终端</sub></p>

- **文件**：改写并集成 Material Files 核心能力，直连共享主目录（`~` 与 `~/work`）。左上角按钮滑出导航抽屉，右上角提供目录与多选菜单；文件夹菜单可一键在此新建终端、添加到工作区或在开发页打开。核心数据目录（`~/.dsh-uncensored` 与 `~/work`）受保护禁止删除或移动，复制与导入均经临时文件落盘并 `fsync` 原子替换；内置 Sora Editor（TextMate 语法高亮与保存前原内容校验）、Markwon（Markdown 预览与外部链接系统分发）、Coil 图片查看器与 AndroidX Media3 媒体预览，二进制或超 2 MiB 文件展示只读摘要。
- **开发**：本地运行 `dsh --profile web`，完整内置缺省、网安、逆向、写作四种模式与破甲提示词（dsh-purge Community `v1.9.9`、REA `7.2.0`、Seep 与 PayloadsAllTheThings 离线参考文本）。工作区、文档预览与交付文件的打开/定位动作直接桥接到本机「文件」与「终端」面板。DeepSeek 账号授权在独立的无桥接内置浏览器浮层中完成；GitHub 仓库、文档与普通外部 HTTP(S) 链接调用 Android 系统应用选择器打开（已装 GitHub 客户端时可直接拉起）。
- **终端**：默认在当前工作区启动 `fish`，自动隔离 Android SELinux 不可读的 `/sys` 子树，并针对移动窄屏提供 `fastfetch`/`neofetch`、`btop`、`python`、`vim` 自适应封装。多窗口各自保留独立进程与历史；支持 `8–24 sp` 字号（双指捏合 / `Ctrl + +/-/0` 与实时字号行列 HUD）及**宽屏横向滑动**（`自动 / 80 / 100 / 120` 列、单指平移与光标自动跟随）。进程退出或意外中断时底部显示内联横幅，支持一键重启或关闭。

<a id="offline-dev-stack"></a>
## 离线开发工具栈

首次启动时校验内置载荷并离线展开完整 **Fedora Linux 45（aarch64）** 根文件系统与预装开发工具链。准备工具、覆盖升级或执行存储维护期间，全屏 360° 墨滴进度页自动隐藏顶部三栏并显示百分比与预计耗时提示，全程统一跟随深浅色外观无白闪。

<img src="screens/tablet-terminal.webp" alt="平板横屏 Fedora 45 终端实拍：左侧常驻终端窗口列表与 1dp 分隔线，右侧运行 fastfetch 显示 Fedora Linux 45 aarch64 与 307 个 RPM 软件包">
<p align="center"><sub>平板宽屏终端：常驻窗口侧栏、自动定位默认工作区，内置 Fedora 45 aarch64 与完整离线工具栈</sub></p>

| 分类 | 预装组件 |
| --- | --- |
| **容器与 Shell** | Fedora Linux 45 Minimal、PRoot、PRoot-Distro、私有重定位 Termux 引导环境、`fish`（默认交互 Shell）、`tmux` |
| **编程语言与编译器** | Node.js 24（含 full-i18n 与 npm/pnpm）、Python 3.15（含 `pip`/`devel`/`uv`/`ruff`）、GCC / G++、CMake、Ninja、Make、ccache、GDB、Lua / LuaJIT、Zig、Nim、Rust / Cargo、Go、Ruby |
| **数据库与缓存** | SQLite（CLI 与开发库）、Valkey（Redis 协议本地服务）、PostgreSQL 客户端、MariaDB / MySQL 客户端 |
| **编辑器与效率工具** | Neovim（`vim` 别名）、`ripgrep`、`fd-find`、`jq`、`yq`、`bat`、`fzf`、`zoxide`、`eza`、`git`、`git-delta`、`lazygit`、`just`、`fastfetch`（`neofetch` 别名）、`btop`、`openssh-clients` |

<details>
<summary>查看首次准备离线工具的 360° 墨滴进度界面与移动端原生交互细节</summary>

<img src="screens/bootstrap-ink.webp" alt="平板端离线准备进度：360 度墨滴聚拢动画、87% 进度条、2-5 分钟预计耗时提示，顶部三栏自动隐藏">
<p align="center"><sub>首次准备或工具链升级阶段自动隐藏顶栏，并在常驻通知栏同步进度</sub></p>

<img src="screens/mobile-highlights.webp" alt="手机端原生交互三联图：左为深色 360 度墨滴启动页，中为二级分类设置目录，右为实时费用流水">
<p align="center"><sub>移动端细节：深色统一冷启动 · 二级分类设置目录 · 实时费用流水</sub></p>

</details>

<a id="costs-and-balance"></a>
## 费用与余额

主页新增独立**费用**面板，同时支持按当前会话或全局账号维度查看图表、余额对账与逐请求流水，并按设备形态自动切换布局：手机竖屏采用「图表与数据 / 实时流水」双标签与可折叠筛选器，手机横屏与平板自动展开左右双栏（左图表、右实时滚动流水，最新请求在下方）。侧栏底部余额卡在手机端点击展开底部抽屉，在平板端点击展开带手动刷新按钮的锚定浮层。

<img src="screens/form-factors-costs.webp" alt="同画面比对费用面板三种形态：手机竖屏双标签切换、平板大屏全页左图表右流水、手机横屏紧凑双栏">
<p align="center"><sub>同画面对比（费用面板）：手机竖屏双标签 · 平板大屏全页双栏 · 手机横屏紧凑双栏</sub></p>

<a id="tablet-and-full-page-workspace"></a>
## 平板与全页工作台

在平板大屏横屏下，开发页还原桌面端操作习惯：左侧常驻会话与工作区侧栏，右侧可自由展开三栏 **DockLayout**（工作区文件、内置终端、旁问与更多工具），点击侧栏余额卡片即可直接展开趋势图与实时刷新；**关于**、**设置**、**费用**、**YAML 配置文件编辑器**、**快捷键**与**跨对话记忆**等复杂页面自动切换为全页铺满视图，避免悬浮弹窗挤压裁切。

<table>
<tr>
<td width="50%" valign="top"><img src="screens/tablet-dock.webp" alt="平板横屏三栏 DockLayout 工作台：左工作区侧栏、中会话输入区、右开始与工具停靠栏"></td>
<td width="50%" valign="top"><img src="screens/tablet-balance.webp" alt="平板横屏点击侧栏余额卡片展开的余额与统计浮层"></td>
</tr>
<tr>
<td align="center"><sub>平板横屏三栏 DockLayout 工作台</sub></td>
<td align="center"><sub>点击侧栏余额卡展开锚定浮层与刷新</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="screens/tablet-yaml-editor.webp" alt="全页内置 YAML 配置文件编辑器，含语法高亮、实时诊断与存档点管理"></td>
<td width="50%" valign="top"><img src="screens/tablet-about.webp" alt="全页关于页，左侧显示版本与源码提交，右侧展示 Android Linux 与原生开源组件及全部集成基线"></td>
</tr>
<tr>
<td align="center"><sub>内置全页 YAML 配置文件编辑器（语法诊断 / 存档点 / 损坏恢复）</sub></td>
<td align="center"><sub>全页关于页（含 Android 独占开源声明与离线许可清单）</sub></td>
</tr>
</table>

<details>
<summary>查看平板全页设置（深色）与 2×2 模式配置页</summary>

<table>
<tr>
<td width="50%"><img src="screens/tablet-settings.webp" alt="深色全页双栏设置界面，左侧分类导航，右侧通用设置项"></td>
<td width="50%"><img src="screens/tablet-modes.webp" alt="全页模式设置，展示缺省、网安、逆向、写作 2x2 卡片网格"></td>
</tr>
<tr>
<td align="center"><sub>深色双栏全页设置（含环境背景提示与全部本机设备控制）</sub></td>
<td align="center"><sub>四种模式 2×2 卡片网格与配置入口</sub></td>
</tr>
</table>

</details>

所有 Android 本机控制项（存储管理、全屏滑动切换、保持后台唤醒、后台保活设置、连接桌面端、外接键盘快捷键、离线许可与软件清单、重建离线工具与停止本机服务）统一收敛在 **设置 → 通用** 中，并默认开启 **环境背景提示**，让智能体准确感知 Android 离线 Fedora 环境与内置工具链边界。

<a id="ime-and-shortcuts"></a>
## 输入法与快捷键

- **中文输入法内联预编辑**：终端默认启用 IME 友好文字输入，中文与其他输入法可在光标处直接内联组词并跟随定位候选栏，无需另开小框复制。点按终端顶栏模式胶囊或按 `Ctrl + Shift + I` 可随时切换为纯命令输入，且不唤起厂商安全密码键盘。
- **外接键盘与复杂 TUI 适配**：终端 `Ctrl` 与左 `Alt` 组合键绕过输入法直达 Shell，同时保留 `Ctrl + Space`、`Ctrl + Shift` 与右 `Alt`（AltGr）给输入法切语言；屏幕粘滞 `Ctrl` / `Alt` 与 TUI 扩展键（`Esc`、`Tab`、`S-Tab`、`Home`、`End`、`PgUp`、`PgDn` 与方向键）点击不抢占焦点，适配 `tmux`、`btop`、`nvim` 等全屏终端应用。
- **手势与返回键层级**：内容区滑动自动避让横向滚动、宽屏终端平移、编辑器、文本选区、展开的弹窗/抽屉与全屏 TUI，鼠标与触控板拖动直接交给页面处理；软键盘收起后，返回键逐层关闭最上层 Web 弹窗、抽屉或菜单，再收起侧栏或退回桌面。
- **前台保活与意外中断恢复**：系统常驻通知实时展示准备进度、活跃终端数与唤醒锁状态，准备或维护期间自动持有 CPU / Wi-Fi 唤醒锁，并提供一键「保持唤醒」与「后台保活设置」。正常覆盖升级 APK 时自动识别包更新时间并平滑进入校验与升级；仅在真正异常崩溃或存储中断时展示居中恢复页，且绝不重放未完成的命令或模型请求。若 Android [回收 WebView 渲染进程](https://developer.android.com/develop/ui/views/layout/webapps/managing-webview)，点按**重试**或重新加载开发页即可恢复，不中断后台服务与终端。

| 快捷键 | 操作 |
| --- | --- |
| `Ctrl + Alt + 1 / 2 / 3` | 按可见顺序切换 文件 / 开发 / 终端 面板 |
| `Ctrl + Shift + T / W / L` | 新建终端 / 关闭当前终端 / 开关窗口列表 |
| `Ctrl + Tab` / `Ctrl + Shift + Tab` | 下一个 / 上一个终端窗口 |
| `Ctrl + PageDown` / `Ctrl + PageUp` | 下一个 / 上一个终端窗口 |
| `Ctrl + Shift + C / V` | 终端复制选区 / 粘贴 |
| `Ctrl + Shift + I` | 在当前终端切换文字输入（IME）与命令输入 |
| `Ctrl + S` / `Ctrl + F` | 编辑器保存 / 查找（或搜索目录） |
| `PageUp` / `PageDown` | 上一页 / 下一页图片或 PDF 页面 |
| `Ctrl + 加号 / 减号 / 0` | 终端字号放大 / 缩小 / 重置，或预览缩放 / 适应屏幕 |

<a id="storage-and-updates"></a>
## 存储与更新

测试 APK 适用于 Android 9 及以上 `arm64-v8a` 设备的主用户。安装和首次展开建议预留 **3 GB** 可用空间，备份和项目另需额外空间。打开 **设置 → 通用 → 存储管理** 可查看可读取文件占用、清理临时数据（保留项目、对话、账号与已保存系统）及逐项管理本机备份。

- **写后回读校验**：导出加密 ZIP 或 `.dshu` 系统镜像时，DSHU 会先关闭目标文档再重新打开，核对长度与 SHA-256 与写出数据完全一致；若文档提供方回读异常会明确报错提示保留本地资料并更换位置导出。
- **平滑原地升级**：普通应用更新复用已安装的 Fedora 系统；仅当内置根文件系统或软件包清单更新时，才在独立新目录完成离线事务（arm64 遇到含 OpenSSL 4.0.3 的基础镜像时仅在事务期启用通用指令并保持 RPM 签名校验）、运行自检通过后再原子切换，旧系统完整保留。若升级失败，可在启动失败页进入 **存储管理 → 沿用已安装的 Fedora** 恢复旧环境。覆盖安装需相同应用标识与签名密钥；卸载会删除本机应用私有数据。

### 个人加密备份与恢复

选择 **个人备份与恢复 → 备份**，先妥善保存本次独立生成的恢复码（丢失无法找回），再选择应用外部保存加密 ZIP（`DSHU-home-v1.tar.gz` 加密封装）。恢复时选择 ZIP 并粘贴恢复码；归档包含共享主目录中的项目、对话、隐藏文件与可能的私钥，不含 WebView Cookie、运行中进程与 Fedora 系统包。

应用会先解包至新目录，逐项核对内层 tar 尾记录与 gzip 校验值，全部通过后通过 `renameat2(RENAME_EXCHANGE)` 原子交换新旧主目录；支持在「本机备份」中点按 **恢复此主目录** 换回。从早期测试包升级时请先在原设备覆盖安装，让应用自动迁移历史硬链接内容后再重新导出备份。

### Fedora 系统镜像

**导出镜像** 生成包含已安装系统、软件包与系统配置的 `.dshu` 文件（不含共享主目录与对话，卸载前请另做个人备份）。镜像操作期间会先停止本机服务与全部终端窗口。导入时先校验头部格式、目标架构、大小与 SHA-256，在独立目录展开并验证关键程序通过后才切换，旧系统保留于「本机备份」可随时回滚。

<a id="build-and-verify"></a>
## 构建与验证

准备 Python 3.11+、curl、支持 Linux 交叉编译的 Zig、JDK 21、Android SDK platform 36、build tools 35.0.0（或 36.0.0）与 NDK 28.2.13676358，设置 `ANDROID_HOME` 与 `JAVA_HOME`。Gradle Wrapper 会校验 Gradle 8.13。从仓库根目录执行：

```sh
pnpm install --frozen-lockfile
pnpm run test:android
pnpm run build:android
pnpm run build:check
```

候选非调试包输出在 `apps/android/app/build/outputs/apk/candidate/app-candidate.apk`（关闭调试、使用本机 Android 调试密钥签署）。以下仪器测试请在隔离的 `x86_64` 模拟器上运行（将 `emulator-5596` 替换为 `adb devices` 序列号，Windows 使用 `gradlew.bat`）：

```sh
python apps/android/runtime/prepare.py --abi x86_64
cd apps/android
./gradlew -Pabi=x86_64 app:assembleDebug app:assembleDebugAndroidTest
adb -s emulator-5596 install -r -t app/build/outputs/apk/debug/app-debug.apk
adb -s emulator-5596 install -r -t app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
cd ../..
```

全新模拟器上先启动一次应用并处理通知权限弹窗，在应用内停止服务后执行：

```sh
pnpm run test:android:device -- --serial emulator-5596
```

[prepare.py](runtime/prepare.py) 校验 [Android 启动组件](runtime/termux.lock)、[Fedora 基础镜像](runtime/fedora.py) 与 [RPM 清单](runtime/fedora.lock)，交叉编译 Android 伪终端与 Linux 文件锁并检查 ELF 16 KiB 页对齐与 `GNU_RELRO`；设置 `DSHU_ANDROID_CACHE` 可复用已校验下载，`--host-only` 仅在同 ABI 已准备过且只改动 Web/Host 构建产物时使用。完整开源组件与许可见 [第三方声明](NOTICES.md)。

<a id="limitations"></a>
## 限制

应用通过重定位的私有 Termux 组件运行 [PRoot](https://github.com/termux/proot-distro)，在用户空间转换路径并共享 Android 内核与应用权限。高频文件系统操作可能较慢，不支持完整 `systemd`、内核模块、Docker 守护进程或特权挂载，请勿将其作为隔离不可信程序的沙箱。Android 仍可能在极端内存压力下回收后台进程。本机不提供桌面操控（Computer Use）、Landlock、Frida 与 Kuna。工作区联动需要较新版本的系统 WebView；内核低于 Linux 4.8 时 PRoot 自动切回完整跟踪模式。原生界面提供中文与英文，Web 客户端内置中英文，安装语言包后可扩展至八种语言。
