<div align="center">

<img src="../desktop/resources/icon.svg" width="88" alt="DSHU white whale on black emblem">

# DSHU for Android

**All of DSHU, running on your phone or tablet**

English | [中文](README.zh.md)

![Platform](https://img.shields.io/badge/Android-9%2B%20%C2%B7%20arm64--v8a-2563EB?style=flat-square) ![Built-in system](https://img.shields.io/badge/Built--in-Fedora%2045%20%C2%B7%20no%20root-0F172A?style=flat-square) ![Kernel](https://img.shields.io/badge/Based%20on-DeepSeek%20Harness%200.4.0--rc.2-15803D?style=flat-square) ![License](https://img.shields.io/badge/License-GPL--3.0--only-A16207?style=flat-square)

[Three panels](#three-shared-panels) · [Built-in Fedora](#offline-dev-stack) · [Phones and tablets](#three-adaptive-layouts) · [Typing Chinese](#ime-and-shortcuts) · [Background work](#background) · [Backups and updates](#storage-and-updates) · [Build it yourself](#build-and-verify) · [Limitations](#limitations)

</div>

**Introducing DSHU for Android**

https://github.com/user-attachments/assets/39ff84d9-5492-497e-920b-fcd16825a243

The narration is in Chinese; [watch in HD on Bilibili](https://www.bilibili.com/video/BV1Yy2xzwETN). The video mentions 3 GB of free space; leave at least 5 GB, as described below.

<details>
<summary>View tablet and phone screenshots</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="screens/hero-dark.webp">
  <img src="screens/hero-light.webp" alt="A tablet showing the DSHU workspace and a phone showing the built-in Fedora terminal">
</picture>

</details>

**DSHU for Android** puts all of DSHU on a phone or tablet. The service runs on the device itself, and the agent reads files and runs commands inside a built-in Fedora 45. You need neither root nor a computer to connect to.

The four modes, side and quick questions, the cost panel, spending limits and memory are all here and work as they do on the desktop; see the [project home page](../../README.md). This page covers only what is specific to Android.

The development tools ship inside the APK and install offline on first launch. You need a network connection to call models, sign in and install more software.

> [!NOTE]
>
> APKs are published on [GitHub Releases](https://github.com/Water-Run/deepseek-harness-uncensored/releases/latest), or you can [build it yourself](#build-and-verify). It needs Android 9 or later on `arm64-v8a`, installation under the primary user, and at least 5 GB of free space before installing: the package and the first-run unpacking come on top of the 3 GB that setup checks for.

<a id="three-shared-panels"></a>
## Three panels

The tabs at the top are Files, Develop and Terminal. Tap one or swipe to switch. All three share one home directory: code the agent writes in Develop can be opened in Files and run in Terminal.

<img src="screens/three-panels.webp" alt="Phone screenshots of the Files, Develop and Terminal panels">
<p align="center"><sub>Files · Develop · Terminal</sub></p>

- **Develop** is the main DSHU screen, and the app opens here. Choose a workspace, sign in to DeepSeek or enter an API key, and start a conversation.
- **Files** browses the home directory; long-press to select several items. You can edit code and preview Markdown, images, PDFs, audio and video. Binaries and files over 2 MiB show a read-only excerpt from the start. A folder's menu can open a terminal there or add the folder as a workspace.
- **Terminal** opens fish in the current workspace. Each window keeps its own processes and output. Pinch to change the font size. For wide logs, use “Horizontal canvas width” in the terminal menu to lay lines out at 80, 100 or 120 columns. Tap a link in the output to open it in the built-in browser, whose top-right menu can hand it to the system browser. Tap a file or directory path to open it in Files. The folder button beside the window title opens the current directory.

Files does not let you delete or move `~/.dsh-uncensored`, which holds conversations and settings, or the default `~/work`. If you keep switching panels by accident, turn off “Swipe anywhere to switch panels” in *Settings → General*; only swipes from the screen edge will then switch.

To continue a session from your computer, paste the link from *Settings → Remote* on the computer into “Connect to desktop”. Only Develop then shows the computer; Files and Terminal still belong to this device.

<a id="offline-dev-stack"></a>
## Built-in Fedora

The DSHU service, the commands the agent runs and the terminals you open all use the same Fedora 45. Anything you install with `dnf` in Terminal is available to the agent too.

The first launch unpacks the system and its tools, which usually takes 2 to 5 minutes. The setup screen and the notification both show progress.

<img src="screens/bootstrap-ink.webp" alt="First launch preparing the offline tools at 87 percent">
<p align="center"><sub>First launch, preparing the offline tools</sub></p>

| Category | Already installed |
| --- | --- |
| Languages and compilers | Node.js 24, Python 3.15 (`pip`, `uv`, `ruff`), GCC / G++, Rust, Go, Zig, Nim, Ruby, Lua / LuaJIT |
| Building and debugging | CMake, Ninja, Make, `just`, `ccache`, GDB |
| Databases | SQLite, Valkey (Redis-compatible), PostgreSQL and MariaDB / MySQL clients |
| Editing and command line | Neovim, `micro`, `tmux`, `git`, `lazygit`, `ripgrep`, `fd`, `fzf`, `bat`, `eza`, `jq`, `yq`, `btop`, `fastfetch`, `ssh` |

Fedora runs with ordinary app permissions through [PRoot](https://github.com/termux/proot-distro). PRoot and the terminal view come from the Termux project and live in DSHU's own directory, so an existing Termux installation is not affected.

<a id="three-adaptive-layouts"></a>
## Phones and tablets

The interface follows the size of its window. It rearranges itself when you rotate the screen, split it, or attach a keyboard and mouse, with nothing to switch by hand.

<img src="screens/form-factors-home.webp" alt="The same home page on a phone in portrait, a tablet, and a phone in landscape">
<p align="center"><sub>The same home page: phone in portrait, tablet, phone in landscape</sub></p>

- **Phone in portrait**: the sidebar becomes a drawer, menus such as models and balance open from the bottom, and Settings has two levels.
- **Phone in landscape**: the top bar and toolbars get thinner and the sidebar shrinks to a column of icons, leaving more height for content.
- **Tablet**: as on the desktop, the left sidebar stays open and the right side can show files, a terminal or a side question.

<a id="ime-and-shortcuts"></a>
## Typing Chinese on a keyboard

With a physical keyboard attached, Termux could not take Chinese input. DSHU reworked terminal input to fix that: pinyin is composed at the cursor, the candidate bar follows it, and the terminal receives the characters you pick. With a keyboard on your tablet, you can write a Chinese commit message or edit a Chinese config file without copying text in from another app.

<img src="screens/tablet-keyboard-3d.webp" alt="A tablet with a keyboard using the terminal, with Chinese input turned on at the top right">
<p align="center"><sub>The terminal on a tablet with a keyboard. The 中文 button at the top right, labeled IME in the English interface, shows that the input method is on. The screen content is a real Xiaomi Pad 6 Pro screenshot</sub></p>

- **Turning the input method off for a while**: tap the button at the top right or press `Ctrl + Shift + I` to switch the current window to command input. Do it again to switch back.
- **Key combinations**: combinations with `Ctrl` and left `Alt` go straight to the terminal, so `tmux` and `nvim` work as usual. `Ctrl + Space`, `Ctrl + Shift` and right `Alt` are left to the input method.
- **Without a keyboard**: a row below the terminal has `Esc`, `Tab`, `Ctrl`, `Alt` and the arrow keys. Swipe it left for more.

<details>
<summary>Show all shortcuts</summary>

| Shortcut | Action |
| --- | --- |
| `Ctrl + Alt + 1 / 2 / 3` | Go to Files / Develop / Terminal |
| `Ctrl + Shift + T / W / L` | New terminal / close terminal / window list |
| `Ctrl + Tab` / `Ctrl + Shift + Tab` | Next / previous terminal window |
| `Ctrl + PageDown` / `Ctrl + PageUp` | Next / previous terminal window |
| `Ctrl + Shift + C / V` | Copy / paste in the terminal |
| `Ctrl + Shift + I` | Switch between Chinese and command input |
| `Ctrl + S` / `Ctrl + F` | Save the file / find |
| `PageUp` / `PageDown` | Previous / next image or PDF page |
| `Ctrl + Plus / Minus / 0` | Enlarge / shrink / reset the terminal font, or zoom a preview |

</details>

<a id="background"></a>
## Background work

Once a task is running you can switch to another app. A persistent notification shows the service status and the number of running terminals. Before a long job such as a build, turn on “Keep awake in background” in *Settings → General*, then use “Background keep-alive” to disable battery optimization and allow notifications. Android may still end background processes when memory runs low.

If the system interrupts the app, the next launch tells you that it did not end normally and lets you decide whether to start the service. Unfinished commands are not run again, and model requests are not resent.

If only the Develop page stops displaying, tap “Retry”. The service and terminals keep running.

<a id="storage-and-updates"></a>
## Backups and updates

Projects and conversations live in the home directory, and Fedora is stored separately, so replacing the system does not touch your projects. Backups come in two kinds as well, both under *Settings → General → Storage*:

| | Personal backup | System image |
| --- | --- | --- |
| Use it for | Changing devices, or before uninstalling | Keeping installed software and system settings |
| Contains | Projects, conversations, settings and hidden files in the home directory | The Fedora system, its packages and system settings |
| Leaves out | Fedora packages and web sign-ins | Projects and conversations |
| Format | An encrypted ZIP with a recovery code | An unencrypted `.dshu` file |

> [!WARNING]
>
> Uninstalling the app deletes all DSHU data on the device, so export a personal backup first. Every backup has its own recovery code, and without it that backup cannot be opened. Keep the code apart from the file.

After an export, the app reads the file back to check that it is complete. If it reports that it cannot confirm the file, keep your local data and export again to another location. When you restore a backup or import an image, the previous home directory or system stays on the device as a local backup that you can switch back to. Backups and images may contain private keys and other sensitive data, and you should import only files you trust.

Check for newer packages under *Settings → General → App updates* or *About → Check for updates*. Downloads resume if interrupted and check file integrity, and the app verifies the signing key before handing off to Android; if keys differ, export a personal backup first. When the built-in system has changed, the app prepares and checks the new one before switching, and keeps the old one. If the update fails, choose “Use installed Fedora” in Storage to carry on with the previous system.

<details>
<summary>Moving from an early test build to a new device</summary>

First install the new version over the old one on the original device and launch it once, then export a personal backup. Early versions kept some conversations and attachments inside the Fedora system, and the new version moves them back into the home directory at launch. A ZIP exported by an old version may lack that content and fail to restore.

</details>

<a id="build-and-verify"></a>
## Build it yourself

You need Python 3.11+, curl, Zig with Linux cross-compilation support, JDK 21, Android SDK platform 36, build tools 35.0.0 (or 36.0.0) and NDK 28.2.13676358, with `ANDROID_HOME` and `JAVA_HOME` set. From the repository root, run:

```sh
pnpm install --frozen-lockfile
pnpm run test:android
pnpm run build:android
pnpm run build:check
```

The candidate APK is written to `apps/android/app/build/outputs/apk/candidate/app-candidate.apk` and signed with this computer's Android debug key. Published APKs are for sideloading and use a self-signed certificate issued to `WaterRun`. No store or third-party certificate is needed:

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

Sign every later version with the same `dshu-android-release.p12`. An APK built with a different signing key cannot be installed over an existing build, so back up that file and its password separately outside the repository and never commit them. Since `2026.12.31.0`, the SHA-256 fingerprint of the official signing certificate is:

```text
31245e837aaab45a9e7bbf09445747c7fc3d4ba9679490e0e022571f600b0314
```

Check it with `apksigner verify --print-certs app-release.apk` before publishing, and do not publish an APK whose fingerprint differs. Version numbers only ever increase.

<details>
<summary>Running the device tests on an emulator</summary>

The tests create projects, switch systems, and start and stop the service repeatedly, so use a separate `x86_64` emulator. Replace `emulator-5596` with the serial shown by `adb devices`, and use `gradlew.bat` on Windows.

```sh
python apps/android/runtime/prepare.py --abi x86_64
cd apps/android
./gradlew -Pabi=x86_64 app:assembleDebug app:assembleDebugAndroidTest
adb -s emulator-5596 install -r -t app/build/outputs/apk/debug/app-debug.apk
adb -s emulator-5596 install -r -t app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
cd ../..
```

Open the app once, answer the notification prompt, stop the service from the app, and then run:

```sh
pnpm run test:android:device -- --serial emulator-5596
```

</details>

<details>
<summary>What the build script does</summary>

[prepare.py](runtime/prepare.py) downloads and verifies the [startup components](runtime/termux.lock), the [Fedora base image](runtime/fedora.py) and the [RPM packages](runtime/fedora.lock) from pinned lists. It then compiles a [patched PRoot](runtime/proot.py), the pseudoterminal and the file lock from source, and checks 16 KiB page alignment and `GNU_RELRO`. Set `DSHU_ANDROID_CACHE` to reuse downloads. If you have already prepared the same ABI and changed only Web or Host code, you can add `--host-only`.

[locks.py](runtime/locks.py) lists available Fedora and Termux updates and checks their dependencies. Add `--write` to rewrite both lists. Termux deletes old versions, so run it first when a download returns 404. The update steps are in the [runtime maintenance notes](../../.agents/requirements/2026-12-31-android-runtime.md#跟进-fedora).

</details>

<a id="limitations"></a>
## Limitations

- **It is not a virtual machine**: PRoot shares the Android kernel and the app's permissions. There is no full `systemd`, and you cannot load kernel modules or run Docker. Do not use it to isolate untrusted programs.
- **Phone kernels are restricted**: ports below 1024 cannot be used. AddressSanitizer and similar tools do not run on most phones; use `valgrind` instead.
- **Heavy file access is slower**: installing dependencies or walking a large repository takes longer than on a computer. Kernels older than Linux 4.8 also need a slower compatibility method.
- **Some desktop features are missing**: Computer Use, Landlock, Frida and the Kuna decompiler do not support Android.
- **The system WebView must be recent enough**: if it is too old, Develop cannot open and the app asks you to update it. Files and Terminal still work.

The file browser adapts its directory trail, sorting and multi-selection from [Material Files](https://github.com/zhanghai/MaterialFiles). Code editing uses [Sora Editor](https://github.com/Rosemoe/sora-editor). The terminal view and PRoot come from [Termux](https://github.com/termux), and the bundled system is [Fedora Linux 45](https://fedoraproject.org/misc/).

The Android package is released under GPL-3.0-only. All components and licenses are listed in the [third-party notices](NOTICES.md).
