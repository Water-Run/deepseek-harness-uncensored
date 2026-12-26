---
description: "Build and test the Android client, local Web Host, Termux terminals and private file browser."
---

# DSHU for Android

English | [中文](README.zh.md)

## Use the app

Development and Files are visible by default. Open **Settings → General** or **⋮ → Panel settings** to turn Terminal and Files on or off independently. The choices stay on this device. Hiding a running terminal requires confirmation. A modified document prompts for a save before closing. These controls affect panel visibility only.

The arm64 APK targets Android 9 and later on the primary Android user profile. It includes the Web client, its own Node Host, a Termux environment and a file manager. The application ID is `com.dshuai`. It uses private storage separate from any installation of Termux. Reserve 2 GB of free space for installation and the first launch. The first start verifies and extracts the two payloads offline. Model calls, authorization and external services still need a network connection.

- **Develop** uses the local `dsh --profile web` on an authenticated loopback port. Choose a workspace and configure an account or API key. To use a trusted desktop, paste the address or pairing link from Settings → Remote into Connect to desktop. The terminal and files always belong to the phone.
- **Terminal** opens independent Bash PTYs. Tap the menu beside the window name to see the window list. Use the plus button to open another terminal. Each row has its own name, working directory and actions. The code icon opens the built-in tool list. Selecting an example inserts it without pressing Enter. The extra keys scroll horizontally. In short landscape windows they move beside the terminal.
- **Files** starts in `$HOME`. Use the current folder menu to switch roots, show hidden files, open a shell here or select this directory as a workspace. Long-press to select multiple items. Import and export use the system document picker. Saving a text file checks the original bytes first. Binary files and files above 2 MiB open as read-only summaries.

Swipe or tap the navigation strip to switch panels. Content swipes yield to horizontal scrolling, editors, terminal selection and full-screen terminal applications. Turn off Swipe anywhere to restrict content gestures to the edges. Landscape phones use a navigation rail. At 840 dp or wider, Side by side keeps development visible with a terminal or file browser. Touching or focusing a pane selects its label without replacing the other pane. A full-width terminal shows the list alongside the active shell.

| Shortcut | Action |
| --- | --- |
| Ctrl + Alt + 1 / 2 / 3 | Select a visible panel by its position |
| Ctrl + Alt + B | Toggle side by side |
| Ctrl + Shift + T / W / L | New terminal / close terminal / window list |
| Ctrl + Tab / Ctrl + Shift + Tab | Next / previous terminal |
| Ctrl + Shift + V | Paste in the terminal |
| Ctrl + S / Ctrl + F | Save / find in the editor |

Use Stop in the notification or the app menu to stop the Host and terminals. Android can still reclaim child processes. After an unexpected stop the app asks before starting a new service. It never repeats a shell command or submits a model request to recover a lost process. Rebuild offline tools retains the replaced tool directory as a private backup. Export important work before uninstalling the app.

## Build and verify

Install the repository dependencies, Python 3.11 or later, curl, JDK 21, Android SDK platform 36, build tools 35.0.0 and NDK 28.2.13676358. Set `ANDROID_HOME` and `JAVA_HOME`. The Gradle wrapper verifies Gradle 8.13. Run the following from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm run test:android
pnpm run build:android
pnpm run build:check
```

The result is `apps/android/app/build/outputs/apk/candidate/app-candidate.apk`, a non-debuggable test build signed with the local Android debug key. It is not a release signature. To test on an isolated x86_64 emulator, run the following after building the workspace. Use `gradlew.bat` on Windows. Device tests start and stop the app and its PTYs.

```sh
python apps/android/runtime/prepare.py --abi x86_64
cd apps/android
./gradlew -Pabi=x86_64 app:assembleDebug app:assembleDebugAndroidTest
adb install -r -t app/build/outputs/apk/debug/app-debug.apk
adb install -r -t app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell am instrument -w com.dshuai.test/androidx.test.runner.AndroidJUnitRunner
```

[prepare.py](runtime/prepare.py) checks the [pinned Debian archives](runtime/termux.lock), unpacks their dependencies, replaces absolute Termux paths at equal byte length and compiles PTY, file-lock, exclusive-publication and image bindings against Bionic. It packages production Node dependencies and symlinks, including generated Typert codecs. Set `DSHU_ANDROID_CACHE` to reuse verified downloads. Pass `--host-only` only after preparing that ABI when changing the built Web or Host code. The APK check verifies the two embedded hashes and checks JNI alignment. [Notices](NOTICES.md) identify the source projects.

## Limitations

The offline prefix uses relocated upstream binaries. Standard Termux repositories target another application ID, so the app omits their apt sources. This is not a full custom-prefix package repository. PRoot and proot-distro are included without a distribution image. The system network route and normal proxy variables apply. Android does not offer desktop control, Landlock, Frida or Kuna locally. A current Android System WebView is needed for the workspace bridge. The native panels have English and Chinese text. The Web client retains its eight locales.
