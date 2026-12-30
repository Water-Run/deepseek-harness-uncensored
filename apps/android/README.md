---
description: "Use the Android app, shared Fedora workspace, fish terminals, file browser and system backups."
---

# DSHU for Android

English | [中文](README.zh.md)

<p align="center">
  <img src="screens/files.png" width="31%" alt="Files in the Orbit workspace on Android">
  <img src="screens/develop.png" width="31%" alt="Develop with Orbit selected">
  <img src="screens/terminal.png" width="31%" alt="Fedora terminal in the same Orbit directory">
</p>

## Use the app

The test APK runs on the primary user profile of an arm64 Android 9 or newer device. Reserve 3 GB for installation and initial setup, plus space for any backups and projects. The first launch verifies the bundled files and installs Fedora 45 and the offline mobile development stack (Node.js 24, Python 3.15 + uv/ruff, Lua/LuaJIT, GCC/G++ + CMake/Ninja/GDB/ccache, Zig, Nim, Rust/Cargo, Go, Ruby; SQLite, Valkey/Redis server, PostgreSQL and MariaDB/MySQL clients; Neovim, fastfetch/neofetch, btop, lazygit, bat, fzf, zoxide, eza, delta, yq, just and networking tools). While preparing tools or running storage tasks, a fullscreen progress stage hides the top panel selector. Model calls, sign-in, new packages and external services need network access.

On arm64 the installer uses generic CPU instructions for the offline package transaction when the base image contains OpenSSL 4.0.3. RPM signature checks stay enabled. Before switching systems, setup runs RPM and loads Python TLS with normal CPU detection. The interactive shell and development service use the installed libraries without an override.

Develop requires an up-to-date system WebView. When the bundled browser is too old, the app prompts for an update and keeps Terminal and Files available. On kernels older than Linux 4.8, PRoot uses full tracing and the installer uses Fedora’s RPM script for system accounts. Legacy x86_64 test environments also use a small path compatibility library based on readlinkat.

All three panels stay enabled so cross-panel reveal, file open, and workspace terminal actions always work. **Files** is on the left, **Develop** opens in the center and **Terminal** is on the right. The active label follows the theme color, the top-left drawer button highlights immediately as each drawer opens, and the top-right slot carries each panel’s own action (right-panel toggle on local Develop, directory/selection menu on Files, session options on Terminal). Swipe right from Develop for files or left for a terminal. Tap a label or drag along the navigation strip to switch even while editing. The content gesture yields to horizontal scrolling, wide-canvas terminal panning, editors, text selection, open Web dialogs, bottom sheets and menus, and full-screen terminal programs, and mouse or touchpad drags pass through to the page instead of switching panels. While the welcome screen, loading stage, recovery card, or a mobile full-screen sub-page is open, Develop hides the top panel selector.

All Android device controls (Storage, full-screen swipe toggle, background wake lock, keep-alive settings, Connect to desktop, hardware keyboard shortcuts, offline license lists, rebuild tools, and stop service) live in **Settings → General**. Closing a running terminal requires confirmation. The file viewer asks about unsaved work.

- **Develop** starts the local `dsh --profile web` on an authenticated loopback port. Select a workspace and configure an account or API key. On phones, Develop adapts to Android-native controls: the welcome header stacks a larger logo over the centered slogan with symmetrically aligned workspace and mode chips, opening `+`, `/`, or `@` collapses the welcome chrome and shortcuts so menus never overlap the keyboard, the left sidebar opens as a 304 dp partial drawer matching Files and Terminal with swipe-left dismissal and a tap-to-expand **Balance** bottom sheet, bottom conversation readings (`tok/s`, tokens, session spend, spend limits, and context `%`) open as swipe-to-dismiss bottom sheets, the **Costs** tab switches between **Charts & data** and **Live stream** in portrait with collapsible filters and full-screen height while adopting a side-by-side two-column layout in landscape and on tablets, **Side chat** opens as a full-screen mobile sub-page with a Back bar and tab switcher, **About** lists Android-exclusive open-source components (Fedora Linux 45, PRoot, PRoot-Distro, Termux, fish, Material Files, Sora Editor, Markwon, Coil, Zip4j, and AndroidX Media3) with one-tap offline license inspection, Settings groups Android device controls cleanly under **General**, uses a 2×2 mode tile grid and an **Environment context prompt** switch (on by default), and **Open configuration file** opens a full-screen built-in YAML editor with syntax highlighting, live diagnostics, checkpoints, restore, and corruption recovery. Workspace, document preview, and deliverable open/reveal actions route natively through Android’s Files panel, built-in Viewer, system app chooser, and Terminal panel. Tablets and desktop browsers retain desktop-style horizontal headers, anchored popovers, DockLayout side panels, and two-column views; on tablets, tapping the sidebar balance card opens its detail popover, and large views (**About**, **Settings**, **Costs**, YAML editor, **Shortcuts**, **Memory**) open edge-to-edge full-page automatically. DeepSeek account sign-in opens in an isolated in-app browser overlay without native bridges; external HTTP(S) links such as GitHub repositories and documentation launch the standard Android app chooser.
- **Files** opens the shared home with a slide-out navigation drawer from the top-left button and directory or multi-selection options from the top-right button. Use the menu on a folder to open a new terminal there, add a workspace without switching, or open it in Develop. When multiple workspaces share a main folder, choose the workspace from the list. Identical names and paths show the workspace ID. Removing a workspace preserves its folder and moves its conversations to Ungrouped. Core app data directories (`~/.dsh-uncensored` and `~/work`) are protected from deletion or relocation, file copies and imports write atomically with fsync, and the editor checks original content before saving. Long-press for multiple selection. Markdown preview HTTP(S) links open in the matching installed app or system browser. Binary files and files over 2 MiB have read-only summaries.
- **Terminal** starts fish in the active workspace when available, shadowing unreadable Android `/sys` subtrees so `btop` starts cleanly without SELinux errors and adapting `fastfetch`/`neofetch`, `btop`, `python`, and `vim` wrappers to mobile widths. Use the top-left drawer button for windows and the top-right button for session options, font size (`8–24 sp`, plus pinch-to-zoom and `Ctrl + +/-/0` with a live size HUD), and **Horizontal canvas width** (`Auto`, `80`, `100`, or `120` columns with horizontal touch panning and cursor auto-follow). New windows inherit the current directory and keep independent input, scrollback, and processes. Exited or unexpectedly interrupted terminals display an inline status banner with one-tap Restart and Close actions. The tool list inserts examples without executing them.

Use **Quick ask**, **Side chat** and **Goal** below the main composer. Each opens a separate dialog. Choose a reasoning level for quick questions or whether to clear history when closing a side tab. Questions keep the main draft and attachments separate. Create or edit the goal and its round limit. Enter inserts a newline and Ctrl or Cmd plus Enter submits. With the keyboard hidden, Back dismisses the topmost Web dialog, bottom sheet, menu, or editor dialog before closing the sidebar or leaving the app.

If Android [stops the WebView renderer](https://developer.android.com/develop/ui/views/layout/webapps/managing-webview), select **Retry** on the affected page. DSHU keeps the local service and terminals running. Local loopback connections do not pause on browser offline events; when returning from background, the app probes the local listener and offers **⋮ → Reload page** to recreate only the Develop WebView without stopping the service or terminals. A remote page stays selected until you switch back. Only documents with the requested access are accepted from the system picker. If the page closes or changes during selection, choose the attachment again on the new page.

Navigation stays centered at the top in either orientation with a gliding active indicator and clears landscape display cutouts on both sides. In phone landscape, the top rail, toolbars, terminal header, extra keys and file rows tighten to keep more content visible, and the Files home shortcuts switch to a compact single-row strip instead of disappearing. When a landscape keyboard leaves little height, the labels move to a slimmer left rail in one row and extra terminal keys move to the right. Layouts switch automatically by live viewport geometry between phone portrait, compact landscape, and desktop-like tablet views. The labels follow touch and keyboard focus. A full-width terminal keeps the window list visible.

| Shortcut | Action |
| --- | --- |
| Ctrl + Alt + 1 / 2 / 3 | Select a panel in visible order |
| Ctrl + Shift + T / W / L | New terminal / close terminal / window list |
| Ctrl + Tab / Ctrl + Shift + Tab | Next / previous terminal |
| Ctrl + PageDown / Ctrl + PageUp | Next / previous terminal |
| Ctrl + Shift + C / V | Copy selection / paste in the terminal |
| Ctrl + Shift + I | Switch between command and text input in this terminal |
| Ctrl + S / Ctrl + F | Save / find in the editor |
| PageUp / PageDown | Previous / next image or PDF page |
| Ctrl + Plus / Minus / 0 | Zoom in / zoom out / reset font in terminal or fit preview |

Terminal windows default to IME-ready text input so Chinese and other input methods compose inline right at the cursor with floating candidate tracking and no separate copy box. Tap the mode pill in the terminal header or press Ctrl + Shift + I to switch any window to raw command input without triggering OEM secure password keyboards. Terminal Ctrl and Left-Alt shell chords bypass the IME directly to the shell while keeping Ctrl + Space, Ctrl + Shift, and AltGr available to the input method; sticky on-screen Ctrl/Alt keys and TUI extra keys (Esc, Tab, S-Tab, Home, End, PgUp, PgDn, and arrows) fire cleanly without stealing input focus even inside `tmux`, `btop`, or `nvim`. The persistent foreground notification tracks setup progress, active terminals and background wake-lock status, automatically holding CPU and Wi-Fi locks during setup or maintenance with one-tap Keep awake and Background keep-alive controls in the notification and menu. Stop in the notification or menu ends the service and terminals. Normal APK updates while the service was running proceed straight to bootstrap and system-image upgrade checks; after an unexpected crash or interrupted storage operation the app shows a recovery card before restarting and never repeats a command or model request.

## Storage and updates

Open **Settings → General → Storage**. The estimate counts readable files. Clearing temporary data keeps projects, conversations, accounts and saved systems. Old backups are removed individually after confirmation.

Choose a location that allows both reading and writing. After closing an encrypted ZIP or system image, DSHU reopens the saved document and compares its length and SHA-256 with the data it sent. If verification fails, keep your local files and export again to another location. This check covers the copy returned by the document provider. Confirm any cloud sync separately before switching devices.

A normal app update reuses the installed system. When the pinned system or package set changes, setup prepares a new copy and verifies it before switching. The previous system remains available. Restoring the bundled system also keeps the old one. Host code, the Fedora system and the shared home are stored separately.

**Stop** waits for an active backup, import or restore before shutting down. A new local service waits for the previous one and its closing terminals to exit. If Android force-stops the app during a storage operation, review the system, projects and local backups before choosing **Start service**. Discard incomplete exports. Startup removes abandoned working copies, including temporary decrypted data. It keeps the current home and published backups. A local server that fails to provide an address within two minutes after tool setup stops with a retry prompt.

If a package update fails, open **Storage** on the startup error screen. Choose **Use installed Fedora** to check the installed tools and restart the previous environment. This option and restoring a saved system keep the selected software until the bundled software changes again. For an in-place APK update use the same application ID and signing key. Uninstalling the app deletes its private data.

### Projects and conversations

Choose **Personal backup and restore → Back up** to export an encrypted ZIP. Save the recovery code separately before choosing a destination outside the app. The app cannot retrieve it later. Paste the code into **Restore** after selecting the ZIP. Use only a trusted backup. The archive includes hidden files, startup scripts and potentially sensitive keys and credentials in the shared home. WebView cookies, app panel settings, running processes and Fedora packages are separate.

The app extracts the archive into a new directory and checks the inner archive through its final record and gzip checksum. Only then can it exchange the new directory with the current home in one filesystem operation. Select **Use this home** in local backups to swap back. If the device cannot exchange directories, the current home stays in place. Check your projects and conversations before deleting any local backup. Each export uses a different code.

When upgrading from an earlier test build, install the update on the original device first. The app copies session and attachment content stored in previous Fedora systems back into the home before starting the service. Export a fresh personal backup before moving devices. Restore rejects an old ZIP that only contains links to the original device. Before removing a saved system, the app also checks the active and saved homes for remaining references.

### Fedora system

**Export image** writes a `.dshu` archive of the installed system, packages and system configuration. The shared home, including projects there and DSHU conversations, stays on the device. Back up personal files separately before uninstalling. Images may contain sensitive files elsewhere in the system. Keep them private and import only trusted DSHU images of the same architecture and Fedora series. A checksum detects corruption but cannot identify the author.

Image operations stop the service and terminal windows. Save documents and finish running commands first. Import checks the format, target, size and SHA-256, restores to a new directory and tests the required programs before activation. Use Local backups to return to a previous system.

## Build and verify

Install Python 3.11 or later, curl, Zig with Linux cross-compilation support, JDK 21, Android SDK platform 36, build tools 35.0.0 (or 36.0.0) and NDK 28.2.13676358. Set `ANDROID_HOME` and `JAVA_HOME`. The Gradle wrapper verifies Gradle 8.13. Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm run test:android
pnpm run build:android
pnpm run build:check
```

The non-debuggable test APK is `apps/android/app/build/outputs/apk/candidate/app-candidate.apk`. It uses the local Android debug key. Use an isolated x86_64 emulator for the following tests. They create projects, replace and restore a test system, and start and stop the service and terminals. Replace `emulator-5596` with the serial from `adb devices`. On Windows use `gradlew.bat`.

```sh
python apps/android/runtime/prepare.py --abi x86_64
cd apps/android
./gradlew -Pabi=x86_64 app:assembleDebug app:assembleDebugAndroidTest
adb -s emulator-5596 install -r -t app/build/outputs/apk/debug/app-debug.apk
adb -s emulator-5596 install -r -t app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
cd ../..
```

On a fresh emulator, start the app and answer the notification prompt if it appears. Either choice lets the app receive test input. Stop the service from the app menu before testing. Run the following command from the repository root. It checks the runner's test count, individual results and final status. A failed, skipped, empty or interrupted run fails the check even when `adb` exits successfully.

```sh
pnpm run test:android:device -- --serial emulator-5596
```

[prepare.py](runtime/prepare.py) checks the [Android bootstrap packages](runtime/termux.lock), the [Fedora base](runtime/fedora.py) and the [RPM inventory](runtime/fedora.lock). It cross-compiles the PTY for Android and file locking for Linux, and verifies APK payloads and native alignment. Set `DSHU_ANDROID_CACHE` for verified downloads. Use `--host-only` only after preparing the same ABI, when only the built Web or Host files changed. See the [third-party notices](NOTICES.md).

## Limitations

A private, relocated Termux bootstrap starts PRoot. The visible shell and the Web Host both use Fedora. [PRoot](https://github.com/termux/proot-distro) translates paths in user space and shares the Android kernel and app permissions. Filesystem-heavy jobs can run slower. Full systemd, kernel modules, Docker daemons and privileged mounting are unsupported. Do not use it to isolate untrusted programs. Android may reclaim background processes. There is no local desktop control, Landlock, Frida or Kuna. Workspace actions require a recent system WebView. Native controls support English and Chinese. The Web client includes English and Chinese. A language pack can enable six additional locales.
