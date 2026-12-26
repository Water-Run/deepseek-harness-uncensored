---
description: "使用 Android 应用、共享的 Fedora 工作区、fish 终端、文件管理和系统镜像。"
---

# Android 版 DSHU

[English](README.md) | 中文

<p align="center">
  <img src="screens/files.png" width="31%" alt="文件页浏览 Orbit 项目">
  <img src="screens/develop.png" width="31%" alt="开发页选中 Orbit 工作区">
  <img src="screens/terminal.png" width="31%" alt="Fedora 终端在同一目录运行命令">
</p>

## 使用应用

测试 APK 适用于 Android 9 及以上 arm64 设备的主用户。安装和首次准备建议预留 3 GB，备份和项目还需额外空间。首次启动会校验内置文件，离线安装 Fedora 45 和开发工具。系统校验通过后即可使用文件和终端，开发服务会继续在后台启动。调用模型、登录账号、安装新软件和访问外部服务需要网络。

当 arm64 基础镜像含 OpenSSL 4.0.3 时，安装器只在离线安装软件包期间使用通用 CPU 指令，始终检查 RPM 签名。切换系统前，应用会在正常的 CPU 检测设置下运行 RPM、加载 Python 的 TLS 模块。终端和开发服务沿用安装后的库及其默认设置。

默认打开三个面板。**文件**在左，**开发**居中并在启动时选中，**终端**在右。当前页文字使用主题色。从开发页向右滑进入文件，向左滑进入终端。编辑时也可点按标签或在导航条上拖动。内容区滑动会避让横向滚动、编辑器、文本选区和全屏终端程序。菜单中可将内容区翻页限制在屏幕边缘。

在**设置 → 通用**或**⋮ → 面板设置**里可分别开关终端和文件，选择保存在当前设备。关闭有运行中任务的终端需要确认。文件有未保存的修改时会提示保存。这些开关只控制面板显示，不改变智能体的工具权限。

- **开发**使用本机 `dsh --profile web` 和带鉴权的回环端口。选择工作区后配置账号或 API Key。可将可信电脑「设置 → 远程」中的地址粘贴到「连接桌面端」并配对。文件和终端始终操作本机数据。
- **文件**从共享主目录开始。打开文件夹菜单，可在此新建终端、只添加工作区，或在开发页打开。移出工作区会保留目录，对话归入「未分组」。删除文件是另一项操作。长按可多选，导入导出使用系统文档选择器。编辑器保存前会比对原文件内容。二进制或超过 2 MiB 的文件显示只读摘要。
- **终端**默认在当前工作区启动 fish。可从窗口列表切换、重命名和在文件中查看目录。新窗口继承当前目录，各自保留输入、输出历史和进程。内置工具列表只填入命令示例，按回车才会执行。

如果 Android [回收了 WebView 渲染进程](https://developer.android.com/develop/ui/views/layout/webapps/managing-webview)，在受影响的页面点按**重试**即可。本机服务和终端会继续运行。远程开发页会保持选中，直到手动切回本机。应用只接受系统文件选择器已授予所需权限的文件。如果选取期间页面关闭或切换，请在新页面重新选择附件。

手机横竖屏均使用顶部居中导航。软键盘弹出后可用高度过小时，三个标签仍按原顺序排成一行，移到左侧，终端扩展键移到右侧。宽度达到 840 dp 时可以双栏显示，文件在开发页左边，终端在右边。导航高亮跟随触摸和键盘焦点。宽屏独立终端常驻窗口列表。

| 快捷键 | 操作 |
| --- | --- |
| Ctrl + Alt + 1 / 2 / 3 | 按可见顺序选择面板 |
| Ctrl + Alt + B | 切换双栏 |
| Ctrl + Shift + T / W / L | 新建终端 / 关闭终端 / 窗口列表 |
| Ctrl + Tab / Ctrl + Shift + Tab | 下一个 / 上一个终端窗口 |
| Ctrl + PageDown / Ctrl + PageUp | 下一个 / 上一个终端窗口 |
| Ctrl + Shift + V | 在终端粘贴 |
| Ctrl + Shift + I | 在当前终端切换命令输入和文字输入 |
| Ctrl + S / Ctrl + F | 编辑器保存 / 查找 |
| PageUp / PageDown | 切换图片或 PDF 页面 |
| Ctrl + 加号 / 减号 / 0 | 放大 / 缩小 / 适应屏幕 |

终端默认使用命令输入，方便键入半角标点。若输入法没有显示中文候选，可在当前窗口菜单中打开**文字输入模式**，也可横向滑动扩展键栏，点按**文字**。选词或取消后再切换。每个窗口独立记住模式，关闭窗口后重置。外接键盘使用输入法自身的语言切换快捷键。终端将 Ctrl + 空格留给输入法，尚未上屏的文字不会写入其他窗口。通过常驻通知或菜单中的「停止」结束本机服务和终端。发生异常停止时，应用会先询问是否重启，不会重放命令或模型请求。

## 存储与更新

打开**设置 → 通用 → 存储管理**或**⋮ → 存储管理**。用量按可读取的文件大小估算。清理临时数据会保留项目、对话、账号和系统备份。旧备份可单独确认删除。

请选择可读写的保存位置。导出加密 ZIP 或系统镜像时，DSHU 会先关闭文件，再重新打开，核对文件长度和 SHA-256 是否与写出的内容一致。校验失败时，请保留本机资料，换一个位置重新导出。校验只覆盖文档提供方返回的副本。使用云盘时，换设备前还要确认同步已完成。

普通应用更新复用已安装的系统。如果内置系统或软件包清单发生变化，应用会在副本中完成更新，验证后再切换，并保留之前的系统。重建内置系统也会保留旧版本。开发服务程序、Fedora 系统和共享主目录分开保存。

如果更新软件包失败，可从启动失败页进入**存储管理**，点按**沿用已安装的 Fedora**，验证工具并启动原系统。沿用旧系统或恢复备份后，应用会保留该选择，等内置软件再次变化时再更新。覆盖安装 APK 需要相同的应用标识和签名密钥。卸载会删除本机应用数据。

### 项目和对话

选择**个人备份与恢复 → 备份**，单独保存恢复码，再选择应用之外的位置保存加密 ZIP。每次备份使用独立的恢复码，丢失后无法找回。在**恢复**中选择 ZIP 并粘贴对应的恢复码。只恢复自己信任的备份。主目录中包含隐藏文件、启动脚本，也可能有账号凭据和私钥。WebView 登录状态、面板偏好、运行中的进程和 Fedora 软件包不在个人备份中。

应用将备份解包到新目录，检查内层归档的结束记录和 gzip 校验值。检查通过后才会一次性交换新旧主目录。选择本机备份中的**恢复此主目录**可换回。如果设备不支持目录交换，现有主目录会保留。确认项目和对话无误后再删除旧备份。

从早期测试包升级时，请先在原设备上覆盖安装。应用会把旧系统中代存的会话和附件内容复制回主目录，再启动服务。重新导出个人备份后再换设备。旧 ZIP 如果只含指向原设备的链接，恢复会停止，不能用缺少内容的链接替换现有资料。清理旧系统前还会检查当前和已保存的主目录是否仍引用它。

### Fedora 系统

**导出镜像**生成 `.dshu` 文件，包含已安装系统、软件包和系统配置。共享主目录、其中的项目和 DSHU 对话留在本机。卸载前请另行完成个人备份。镜像可能含有主目录以外的敏感文件，请妥善保管。只导入来源可信、处理器架构和 Fedora 系列匹配的 DSHU 镜像。摘要只能检测文件损坏，不能证明来源可信。

镜像操作期间会停止本机服务和终端窗口，操作前请保存编辑并结束运行中的命令。导入时先检查格式、目标平台、大小和 SHA-256，再恢复到新目录并验证必要程序。可在「本机备份」中恢复之前的系统。

## 构建与验证

准备 Python 3.11 以上版本、curl、支持 Linux 交叉编译的 Zig、JDK 21、Android SDK platform 36、build tools 35.0.0 和 NDK 28.2.13676358。设置 `ANDROID_HOME` 和 `JAVA_HOME`。Gradle 包装器会验证 Gradle 8.13。从仓库根目录运行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm run test:android
pnpm run build:android
pnpm run build:check
```

测试包位于 `apps/android/app/build/outputs/apk/candidate/app-candidate.apk`，关闭调试并使用本机 Android 调试密钥签署。以下测试请使用隔离的 x86_64 模拟器。测试会创建项目、切换并恢复测试系统、启停服务和终端。Windows 使用 `gradlew.bat`。

```sh
python apps/android/runtime/prepare.py --abi x86_64
cd apps/android
./gradlew -Pabi=x86_64 app:assembleDebug app:assembleDebugAndroidTest
adb install -r -t app/build/outputs/apk/debug/app-debug.apk
adb install -r -t app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell am instrument -w com.dshuai.test/androidx.test.runner.AndroidJUnitRunner
```

[prepare.py](runtime/prepare.py) 校验 [Android 启动组件](runtime/termux.lock)、[Fedora 基础镜像](runtime/fedora.py)与 [RPM 清单](runtime/fedora.lock)。脚本交叉编译 Android 伪终端和 Linux 文件锁，并校验 APK 载荷与原生库对齐。设置 `DSHU_ANDROID_CACHE` 可复用已校验的下载。只有已准备过相同 ABI、仅更新 Web 或 Host 构建文件时才可使用 `--host-only`。开源组件见[第三方声明](NOTICES.md)。

## 限制

应用使用重定位后的私有 Termux 启动组件运行 PRoot，交互终端和 Web Host 统一使用 Fedora。[PRoot](https://github.com/termux/proot-distro) 在用户空间转换路径，共用 Android 内核和应用权限。大量文件操作可能较慢，不支持完整 systemd、内核模块、Docker 守护进程或特权挂载。请勿依靠它隔离不可信程序。Android 可能回收后台进程。本机不提供桌面操控、Landlock、Frida 和 Kuna。工作区联动需要较新的系统 WebView。原生界面提供中文和英文，Web 客户端内置中英文，安装语言包后可再启用六种语言。
