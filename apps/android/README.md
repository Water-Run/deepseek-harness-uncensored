---
description: "Use DSHU for Android: embedded rootless Fedora 45 offline dev stack, three shared panels, three adaptive layouts, encrypted backups, and build verification."
---

<div align="center">

<img src="../desktop/resources/icon.svg" width="88" alt="DSHU white whale on black emblem">

# DSHU for Android

**Bring the full Fedora 45 offline development stack and DSHU agent workspace to phones and tablets**

English | [中文](README.zh.md)

![Platform](https://img.shields.io/badge/Android-9%2B%20%C2%B7%20arm64--v8a-2563EB?style=flat-square) ![Runtime](https://img.shields.io/badge/Runtime-Fedora%2045%20(PRoot)%20%2B%20Termux-0F172A?style=flat-square) ![Kernel](https://img.shields.io/badge/Based%20on-DeepSeek%20Harness%200.4.0--rc.2-15803D?style=flat-square) ![License](https://img.shields.io/badge/License-GPL--3.0--only-A16207?style=flat-square)

[Three Adaptive Layouts](#three-adaptive-layouts) · [Three Shared Panels](#three-shared-panels) · [Offline Dev Stack](#offline-dev-stack) · [Costs & Balance](#costs-and-balance) · [Tablet & Full-Page Workspace](#tablet-and-full-page-workspace) · [IME & Shortcuts](#ime-and-shortcuts) · [Storage & Updates](#storage-and-updates) · [Build & Verify](#build-and-verify) · [Limitations](#limitations)

</div>

<p align="center"><img src="screens/tablet-keyboard-3d.webp" alt="3D showcase of an Android tablet docked on a floating magnetic keyboard displaying an unmodified Xiaomi Pad 6 Pro screenshot of Fedora 45 fish Terminal running fastfetch with Chinese IME mode enabled"></p>
<p align="center"><sub>Tablet hardware keyboard & terminal workbench (unmodified device screenshot): Fedora 45 (PRoot) fish shell, pinned window sidebar, Chinese IME mode, and TUI extra keys</sub></p>

**DSHU for Android** brings the complete desktop **DeepSeek Harness Uncensored** workbench to Android phones and tablets. A private, relocated **Termux** bootstrap runs a rootless **Fedora Linux 45 (PRoot)** container on-device, hosting an authenticated loopback `dsh --profile web` server that shares one home directory and workspace tree with the native **Files** browser and multi-window **fish Terminal**.

Aside from model calls, account sign-in, online package installs, and external network targets, the bundled toolchain, file editor and previews, code execution, and encrypted backups run completely locally.

<a id="three-adaptive-layouts"></a>
## Three Adaptive Layouts

Rather than splitting the app behind manual phone toggles or forced side-by-side panes, DSHU for Android computes its layout from live viewport width, height, and pointer capabilities—transitioning seamlessly across **Phone Portrait**, **Phone Landscape Compact**, and **Tablet Desktop** on rotation, split-screen, or keyboard/mouse attachment.

<img src="screens/form-factors-home.webp" alt="Side-by-side comparison of the Home screen across three simulated device frames: Phone Portrait with centered logo and symmetric chips, Tablet Desktop with pinned sidebar, and Phone Landscape Compact with slim icon rail">
<p align="center"><sub>Same-screen comparison (Home): Phone Portrait · Tablet Desktop · Phone Landscape Compact</sub></p>

| Form Factor | Trigger | Signature Interaction |
| --- | --- | --- |
| **Phone Portrait** | Narrow portrait touch viewport | Large centered whale stacked over the slogan with symmetrically aligned workspace and mode chips; opening `+`, `/`, or `@` collapses welcome chrome to avoid keyboard overlap; 304 dp slide-out drawers, swipe-to-dismiss bottom sheets (balance, models, stats), 2-level settings directory, and full-screen Side Chat. |
| **Phone Landscape Compact** | Short-height landscape touch viewport | Tightens top navigation, toolbars, extra keys, and file rows while clearing display cutouts on both sides; switches the sidebar to a slim icon rail, turns Files shortcuts into a compact single-row strip, and opens Costs in compact two-column mode; moves panel tabs to a slimmer left rail when the keyboard leaves minimal height. |
| **Tablet Desktop** | Wide tablet viewport (e.g. `1152×720 dp`) | Keeps the pinned desktop left sidebar, horizontal headers, anchored popovers, 3-column DockLayout right panel, and persistent terminal window list; tapping the sidebar balance card opens its anchored detail popover; large screens (**About**, **Settings**, **Costs**, **YAML editor**, **Shortcuts**, **Memory**) expand edge-to-edge full-page with zero clipping. |

<a id="three-shared-panels"></a>
## Three Shared Panels

**Files**, **Develop**, and **Terminal** stay enabled together so cross-panel file reveal, built-in previews, and workspace terminal launches always work. The centered navigation indicator glides with touch swipes, the top-left drawer button highlights immediately on open, and the top-right slot owns each panel's primary action (symmetric right-sidebar toggle on phone & tablet portrait Develop, folder/selection menu on Files, session menu on Terminal).

<img src="screens/three-panels.webp" alt="Three panels on Android inside simulated phone frames: Files showing the shared home, Develop running local DSHU, and Terminal running Fedora 45 fish">
<p align="center"><sub>All three panels share one Fedora 45 home directory and workspace tree: Files · Develop · Terminal</sub></p>

- **Files**: Integrates adapted Material Files components over the shared home (`~` and `~/work`). Open the navigation drawer from top-left and folder or multi-select menus from top-right; any folder menu opens a terminal there, adds a workspace, or switches straight into Develop. Core app directories (`~/.dsh-uncensored` and `~/work`) are protected from deletion or relocation, copies and imports write atomically with `fsync`, and built-in viewers pair Sora Editor (TextMate highlighting + conflict checks before save), Markwon (Markdown preview with system link dispatch), Coil, and AndroidX Media3; binaries and files over 2 MiB show read-only summaries.
- **Develop**: Runs local `dsh --profile web` with all four modes (Default, Security, Reverse, Writing) and bundled prompts/references (dsh-purge Community `v1.9.9`, REA `7.2.0`, Seep, and PayloadsAllTheThings). Workspace, document preview, and deliverable actions bridge directly to Android's Files and Terminal panels. DeepSeek account sign-in opens in an isolated, bridge-free in-app browser overlay; GitHub repositories, docs, and external HTTP(S) links invoke the standard Android app chooser.
- **Terminal**: Starts `fish` in the active workspace while shadowing unreadable Android SELinux `/sys` subtrees and shipping mobile-aware `fastfetch`/`neofetch`, `btop`, `python`, and `vim` wrappers. Each window keeps its own directory, scrollback, and processes; supports `8–24 sp` font scaling (pinch-to-zoom / `Ctrl + +/-/0` with live HUD) and **Horizontal canvas width** (`Auto / 80 / 100 / 120` columns with touch panning and cursor follow). Exited or interrupted shells show an inline status banner with one-tap Restart and Close.

<a id="offline-dev-stack"></a>
## Offline Dev Stack

First launch verifies the bundled assets and unpacks a full **Fedora Linux 45 (aarch64)** rootfs with a preinstalled mobile development stack. During initial setup, upgrades, or storage maintenance, a fullscreen 360° Ink progress screen hides the top panel bar, displays percentage and estimated duration, and follows the active light/dark theme without flashing.

<img src="screens/tablet-terminal.webp" alt="Tablet landscape Fedora 45 terminal inside a simulated tablet frame: pinned window sidebar with 1dp divider on the left and fastfetch output showing Fedora Linux 45 aarch64 with 307 RPM packages on the right">
<p align="center"><sub>Tablet wide terminal: pinned window sidebar, automatic default workspace cwd, and preinstalled Fedora 45 aarch64 toolchain</sub></p>

| Category | Bundled Components |
| --- | --- |
| **Container & Shell** | Fedora Linux 45 Minimal, PRoot, PRoot-Distro, private relocated Termux bootstrap, `fish` (default interactive shell), `tmux` |
| **Languages & Compilers** | Node.js 24 (full-i18n + npm/pnpm), Python 3.15 (`pip`/`devel`/`uv`/`ruff`), GCC / G++, CMake, Ninja, Make, ccache, GDB, Lua / LuaJIT, Zig, Nim, Rust / Cargo, Go, Ruby |
| **Databases & Cache** | SQLite (CLI + devel), Valkey (Redis-compatible local server), PostgreSQL client, MariaDB / MySQL client |
| **Editors & CLI Utilities** | Neovim (`vim` alias), `ripgrep`, `fd-find`, `jq`, `yq`, `bat`, `fzf`, `zoxide`, `eza`, `git`, `git-delta`, `lazygit`, `just`, `fastfetch` (`neofetch` alias), `btop`, `openssh-clients` |

<details>
<summary>View the 360° Ink bootstrap progress screen and mobile-native highlights</summary>

<img src="screens/bootstrap-ink.webp" alt="Tablet offline setup progress with 360-degree Ink animation, 87% progress bar, 2-5 minute estimate, and hidden top bar">
<p align="center"><sub>Top tabs hide automatically during tool preparation and toolchain upgrades, with live progress mirrored in the foreground notification</sub></p>

<img src="screens/mobile-highlights.webp" alt="Three mobile detail screenshots in phone frames: dark 360-degree Ink launch, two-level Settings directory, and real-time Cost Stream">
<p align="center"><sub>Mobile polish: unified dark cold start · two-level Settings directory · real-time Cost Stream</sub></p>

</details>

<a id="costs-and-balance"></a>
## Costs & Balance

A dedicated **Costs** panel tracks per-session and account-wide charts, balance reconciliation, and per-request streams, adapting automatically to screen geometry: phone portrait splits into **Charts & data / Live stream** tabs with collapsible filters, while phone landscape and tablets expand side-by-side (charts on the left, live scrolling stream on the right with newest entries at the bottom). Tapping the sidebar balance card opens a bottom sheet on phones and an anchored refreshable popover on tablets.

<img src="screens/form-factors-costs.webp" alt="Side-by-side comparison of the Costs panel across three simulated device frames: Phone Portrait dual tabs, Tablet Desktop full-page two-column view, and Phone Landscape Compact two-column layout">
<p align="center"><sub>Same-screen comparison (Costs): Phone Portrait tabs · Tablet Desktop two-column · Phone Landscape Compact</sub></p>

<a id="tablet-and-full-page-workspace"></a>
## Tablet & Full-Page Workspace

In tablet landscape, Develop mirrors the desktop workflow: a pinned left sidebar for workspaces and sessions, an expandable 3-column **DockLayout** right panel (Workspace files, Terminal, Side chat, and more tools), and tap-to-open balance trends. Complex dialogs—**About**, **Settings**, **Costs**, the built-in **YAML configuration editor**, **Shortcuts**, and **Memory manager**—expand full-page edge-to-edge on tablets so content never clips.

<table>
<tr>
<td width="50%" valign="top"><img src="screens/tablet-dock.webp" alt="Tablet landscape 3-column DockLayout workspace with left sidebar, center composer, and right tools dock"></td>
<td width="50%" valign="top"><img src="screens/tablet-balance.webp" alt="Tablet landscape anchored Balance & Statistics popover opened by tapping the sidebar balance card"></td>
</tr>
<tr>
<td align="center"><sub>Tablet landscape 3-column DockLayout workspace</sub></td>
<td align="center"><sub>Tap-to-open anchored Balance popover with manual refresh</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="screens/tablet-yaml-editor.webp" alt="Full-page built-in YAML configuration editor with syntax highlighting, live diagnostics, and checkpoints"></td>
<td width="50%" valign="top"><img src="screens/tablet-about.webp" alt="Full-page About screen showing build version, commit hash, Android Linux runtime, native OSS components, and bundled baselines"></td>
</tr>
<tr>
<td align="center"><sub>Built-in full-page YAML config editor (diagnostics, checkpoints, recovery)</sub></td>
<td align="center"><sub>Full-page About screen (Android OSS attributions & offline licenses)</sub></td>
</tr>
</table>

<details>
<summary>View dark full-page Tablet Settings and 2×2 Modes grid</summary>

<table>
<tr>
<td width="50%"><img src="screens/tablet-settings.webp" alt="Dark full-page two-column Settings screen on tablet"></td>
<td width="50%"><img src="screens/tablet-modes.webp" alt="Full-page Modes screen showing the 2x2 grid for Default, Security, Reverse, and Writing modes"></td>
</tr>
<tr>
<td align="center"><sub>Dark two-column full-page Settings (including Environment context prompt & Android controls)</sub></td>
<td align="center"><sub>Four-mode 2×2 grid with per-mode configuration</sub></td>
</tr>
</table>

</details>

All Android device controls (Storage, full-screen swipe toggle, background wake lock, keep-alive settings, Connect to desktop, hardware keyboard shortcuts, offline license lists, rebuild tools, and stop service) live cleanly under **Settings → General**, alongside the **Environment context prompt** toggle (enabled by default) so the agent knows its offline Android Fedora environment and boundaries.

<a id="ime-and-shortcuts"></a>
## IME & Shortcuts

- **Inline IME composition**: Terminal windows default to IME-friendly text input so Chinese and other IMEs compose directly at the cursor with floating candidate tracking and no separate copy box. Tap the header mode pill or press `Ctrl + Shift + I` to switch any window to raw command input without triggering OEM secure password keyboards.
- **Hardware keyboards & complex TUIs**: Terminal `Ctrl` and Left-`Alt` chords bypass the IME straight to the shell while keeping `Ctrl + Space`, `Ctrl + Shift`, and Right-`Alt` (AltGr) free for IME switching; sticky on-screen `Ctrl`/`Alt` and TUI extra keys (`Esc`, `Tab`, `S-Tab`, `Home`, `End`, `PgUp`, `PgDn`, arrows) fire without stealing input focus inside `tmux`, `btop`, or `nvim`.
- **Gesture & Back hierarchy**: Content swipes yield to horizontal scrollers, wide-canvas terminal panning, editors, selections, open dialogs/sheets, and full-screen TUIs, while mouse and touchpad drags pass through to the page. With the keyboard hidden, Back dismisses the topmost Web dialog, sheet, or menu before closing drawers or leaving the app.
- **Foreground keep-alive & crash recovery**: The persistent notification tracks setup progress, active terminals, and wake-lock state, automatically holding CPU/Wi-Fi locks during setup or maintenance with one-tap Keep awake and Keep-alive controls. Normal APK overwrite updates detect the new package timestamp and proceed straight to verification/upgrade; genuine crashes or interrupted storage operations display a centered recovery card and never replay incomplete commands or model calls. If Android [terminates the WebView renderer](https://developer.android.com/develop/ui/views/layout/webapps/managing-webview), tap **Retry** or reload Develop without stopping the local service or terminals.

| Shortcut | Action |
| --- | --- |
| `Ctrl + Alt + 1 / 2 / 3` | Select Files / Develop / Terminal in visible order |
| `Ctrl + Shift + T / W / L` | New terminal / close active terminal / toggle window list |
| `Ctrl + Tab` / `Ctrl + Shift + Tab` | Next / previous terminal window |
| `Ctrl + PageDown` / `Ctrl + PageUp` | Next / previous terminal window |
| `Ctrl + Shift + C / V` | Copy selection / paste in terminal |
| `Ctrl + Shift + I` | Switch between IME text input and raw command input |
| `Ctrl + S` / `Ctrl + F` | Save / find in editor (or search folder) |
| `PageUp` / `PageDown` | Previous / next image or PDF page |
| `Ctrl + Plus / Minus / 0` | Zoom terminal font in / out / reset, or zoom / fit preview |

<a id="storage-and-updates"></a>
## Storage & Updates

The test APK targets primary user profiles on Android 9+ `arm64-v8a` devices. Reserve **3 GB** free space for installation and first-run extraction, plus room for backups and projects. Open **Settings → General → Storage** to inspect readable storage usage, clear temporary data (keeping projects, conversations, accounts, and saved systems), and manage local backups.

- **Read-back verification**: After writing an encrypted ZIP or `.dshu` system image, DSHU closes and reopens the destination document to confirm its length and SHA-256 match the bytes sent; any provider mismatch fails loud so you keep local files and export elsewhere.
- **Safe in-place upgrades**: Regular app updates reuse the installed Fedora system; when the pinned rootfs or package inventory changes, setup prepares a fresh copy in a staging generation (using generic CPU instructions only during the offline transaction on arm64 OpenSSL 4.0.3 base images while keeping RPM signature checks active), verifies it, and swaps atomically while preserving the previous generation. On package failure, choose **Storage → Use installed Fedora** from the error screen to resume the previous environment. Overwrite installs require the same application ID and signing key; uninstalling deletes private app data.

### Encrypted Personal Backup & Restore

Choose **Personal backup and restore → Back up**, save the unique one-time recovery code separately (it cannot be retrieved later), and pick an external destination for the encrypted ZIP (`DSHU-home-v1.tar.gz` inside). Restore by choosing the ZIP and pasting its code; archives include shared-home projects, conversations, dotfiles, and any private keys stored there, excluding WebView cookies, running processes, and Fedora system packages.

The app unpacks into a staging directory, validates the inner tar end records and gzip checksum, and swaps the active home atomically via `renameat2(RENAME_EXCHANGE)`; select **Use this home** under local backups to swap back. When upgrading from an earlier test build, overwrite-install on the original device first so legacy hard links materialize into home before exporting a fresh backup.

### Fedora System Images

**Export image** creates a `.dshu` archive of the installed Fedora system, packages, and system config (excluding shared home and conversations—back up personal data separately before uninstalling). Image operations stop the local service and terminals first. Import validates the header, target ABI/release, size, and SHA-256, unpacks to a new generation, and verifies required binaries before switching while retaining the previous generation under Local backups.

<a id="build-and-verify"></a>
## Build & Verify

Install Python 3.11+, curl, Zig with Linux cross-compilation support, JDK 21, Android SDK platform 36, build tools 35.0.0 (or 36.0.0), and NDK 28.2.13676358, and set `ANDROID_HOME` and `JAVA_HOME`. The Gradle wrapper verifies Gradle 8.13. Run from the repository root:

```sh
pnpm install --frozen-lockfile
pnpm run test:android
pnpm run build:android
pnpm run build:check
```

The non-debuggable candidate APK is written to `apps/android/app/build/outputs/apk/candidate/app-candidate.apk` (signed with the local Android debug key). Run the following instrumentation suite on an isolated `x86_64` emulator (replace `emulator-5596` with the `adb devices` serial; use `gradlew.bat` on Windows):

```sh
python apps/android/runtime/prepare.py --abi x86_64
cd apps/android
./gradlew -Pabi=x86_64 app:assembleDebug app:assembleDebugAndroidTest
adb -s emulator-5596 install -r -t app/build/outputs/apk/debug/app-debug.apk
adb -s emulator-5596 install -r -t app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
cd ../..
```

Launch the app once on a fresh emulator, answer any notification prompt, stop the service from the app, and run:

```sh
pnpm run test:android:device -- --serial emulator-5596
```

[prepare.py](runtime/prepare.py) verifies the [Android bootstrap packages](runtime/termux.lock), [Fedora base image](runtime/fedora.py), and [RPM inventory](runtime/fedora.lock), cross-compiles the Android PTY and Linux file lock, and checks 16 KiB ELF page alignment and `GNU_RELRO`. Set `DSHU_ANDROID_CACHE` to reuse verified downloads; use `--host-only` only after preparing the same ABI when only built Web/Host artifacts changed. See [third-party notices](NOTICES.md).

<a id="limitations"></a>
## Limitations

A private, relocated Termux bootstrap runs [PRoot](https://github.com/termux/proot-distro), translating paths in user space under the Android kernel and app permissions. Filesystem-heavy workloads can run slower; full `systemd`, kernel modules, Docker daemons, and privileged mounts are unsupported, and PRoot must not be relied on to isolate untrusted code. Android may reclaim background processes under extreme memory pressure. Local Computer Use, Landlock, Frida, and Kuna are unavailable. Workspace integration requires a recent system WebView; kernels older than Linux 4.8 fall back to full PRoot tracing automatically. Native controls ship in Chinese and English; the Web client includes Chinese and English with six additional locales available via language packs.
