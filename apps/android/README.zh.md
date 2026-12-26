---
description: "构建与测试 Android 客户端、本机 Web Host、Termux 终端和私有文件管理器。"
---

# Android 版 DSHU

[English](README.md) | 中文

## 使用应用

默认显示「开发」和「文件」。在**设置 → 通用**或**⋮ → 面板设置**中可分别开关「终端」和「文件」。选择保存在当前设备。关闭有运行中命令的终端需要确认，文件有未保存的修改时会先询问是否保存。这些开关控制面板显示，不改变智能体的工具权限。

arm64 APK 面向 Android 9 及以上系统的主用户，内置 Web 客户端、独立 Node Host、Termux 环境和文件管理器。应用包名为 `com.dshuai`，与官方 Termux 分开存储。安装和首次启动建议预留 2 GB 可用空间。首次启动会离线校验和解压两份载荷。调用模型、授权登录和使用外部服务仍需联网。

- **开发**使用本机 `dsh --profile web` 和带鉴权的回环端口。选择工作区后配置账号或 API Key。使用可信桌面端时，将「设置 → 远程」中的地址或配对链接粘贴到「连接桌面端」。终端与文件始终属于手机。
- **终端**运行独立的 Bash 伪终端。轻点窗口名旁的菜单打开窗口列表，点加号新建窗口。每个窗口都有独立名称、工作目录和操作菜单。代码图标打开内置工具列表，选择示例只填入命令，按回车才会执行。扩展键支持横向滚动，横屏高度不足时移到终端旁边。
- **文件**从 `$HOME` 开始浏览。通过目录菜单切换根目录、显示隐藏文件、在此打开终端或设为开发工作区。长按可多选。导入和导出使用系统文档选择器。文本保存前会比对原文件内容，二进制或超过 2 MiB 的文件显示只读摘要。

轻点或横滑导航条切换页面。内容区滑动会避让横向滚动、编辑器、终端选区和全屏终端应用。关闭「允许全屏滑动切换」后，仅从内容区边缘翻页。手机横屏使用侧边导航。宽度达到 840 dp 时可启用「双栏显示」，开发页与终端或文件页并排。触摸任一栏或将键盘焦点移入时，导航会标出当前栏，另一栏保持原样。宽屏独立终端在当前窗口旁常驻窗口列表。

| 快捷键 | 操作 |
| --- | --- |
| Ctrl + Alt + 1 / 2 / 3 | 按显示顺序选择面板 |
| Ctrl + Alt + B | 切换双栏 |
| Ctrl + Shift + T / W / L | 新建终端 / 关闭终端 / 窗口列表 |
| Ctrl + Tab / Ctrl + Shift + Tab | 下一个 / 上一个终端窗口 |
| Ctrl + Shift + V | 在终端粘贴 |
| Ctrl + S / Ctrl + F | 编辑器保存 / 查找 |

通过常驻通知或应用菜单里的「停止」结束 Host 和所有终端。Android 仍可能回收子进程。异常停止后由用户确认重新启动服务，应用不会为恢复已终止的进程而重放命令或重新提交模型请求。重建离线工具时，被替换的工具目录会保留为私有备份。卸载前请导出重要文件。

## 构建与验证

安装仓库依赖、Python 3.11 以上版本、curl、JDK 21、Android SDK platform 36、build tools 35.0.0 和 NDK 28.2.13676358。设置 `ANDROID_HOME` 和 `JAVA_HOME`。Gradle 包装器会核验 Gradle 8.13。从仓库根目录执行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm run test:android
pnpm run build:android
pnpm run build:check
```

产物为 `apps/android/app/build/outputs/apk/candidate/app-candidate.apk`，关闭调试，使用本机 Android 调试密钥签署，仅供测试。此签名不用于正式发行。要在隔离的 x86_64 模拟器中验证，先构建工作区，再执行以下命令。Windows 使用 `gradlew.bat`。设备测试会启停应用及其终端。

```sh
python apps/android/runtime/prepare.py --abi x86_64
cd apps/android
./gradlew -Pabi=x86_64 app:assembleDebug app:assembleDebugAndroidTest
adb install -r -t app/build/outputs/apk/debug/app-debug.apk
adb install -r -t app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell am instrument -w com.dshuai.test/androidx.test.runner.AndroidJUnitRunner
```

[prepare.py](runtime/prepare.py) 校验[固定版本的 Debian 包](runtime/termux.lock)，解出依赖并等长替换 Termux 绝对路径，为 Bionic 编译 PTY、文件锁、排他发布与图片处理模块。脚本收集生产 Node 依赖和符号链接，包括生成的 Typert 编解码器。可设置 `DSHU_ANDROID_CACHE` 复用已校验下载。同一 ABI 已完成准备且只更新 Web 或 Host 构建产物时，可使用 `--host-only`。APK 校验检查两个内嵌摘要与 JNI 对齐。[第三方声明](NOTICES.md)列出来源项目。

## 限制

离线工具目录使用重新定位的上游二进制。标准 Termux 软件源面向其他包名，因此不携带其 apt 源。当前没有提供自定义前缀的完整软件仓库。内置 PRoot 和 proot-distro，不预装发行版镜像。联网使用系统路由和常规代理变量。Android 本地不提供桌面操控、Landlock、Frida 和 Kuna。工作区联动需要较新的 Android System WebView。原生界面提供中文和英文，Web 客户端保留八种语言。
