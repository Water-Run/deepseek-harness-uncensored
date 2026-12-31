# Android third-party notices

The combined Android application is distributed under GPL-3.0-only. The rest of DSHU retains GPL-3.0-or-later. Each component retains its own copyright and license. The APK includes the applicable GPL, LGPL and Apache texts under About and licenses. The build, dependency pins and source modifications are in [apps/android](https://github.com/Water-Run/deepseek-harness-uncensored/tree/main/apps/android).

| Component | Source and copyright | License |
| --- | --- | --- |
| Termux terminal emulator and view | [Termux contributors](https://github.com/termux/termux-app/tree/e61a5bec9cb0a4b69476c35d08381a3ab94c6c4d), including Jack Palevich’s Android Terminal Emulator | GPL-3.0-only, upstream Apache-2.0 exceptions |
| Termux binary packages | [Termux packages](https://github.com/termux/termux-packages), versions and checksums in [termux.lock](runtime/termux.lock) | Individual packages retain their notices under `$PREFIX/share/doc` and `$PREFIX/share/LICENSES` |
| Fedora Linux 45 Minimal | [Fedora Project](https://fedoraproject.org/misc/), [base archive hashes](runtime/fedora.py) and [RPM names, hashes and source builds](runtime/fedora.lock) | Per-package licenses in the RPM database and `/usr/share/licenses` |
| PRoot | [PRoot and Termux contributors](https://github.com/termux/proot), built from the pinned source in [proot.py](runtime/proot.py) with [proot-volumes.patch](runtime/proot-volumes.patch) | GPL-2.0-or-later, text under `$PREFIX/share/doc/proot` |
| PRoot-Distro | [Termux contributors](https://github.com/termux/proot-distro) | Component notices in the private Android bootstrap |
| fish | [fish shell contributors](https://fishshell.com/) | See the Fedora fish package and its included licenses |
| Material Files | [Copyright 2018–2026 Hai Zhang and contributors](https://github.com/zhanghai/MaterialFiles/tree/93c333960aa897836ba3f215a19d0cb0de494db1). Directory trail, sort and selection logic adapted to Android NIO. Drawable paths retain original headers with app tinting. | GPL-3.0-or-later |
| Sora editor and TextMate 0.23.6 | [Rosemoe and contributors](https://github.com/Rosemoe/sora-editor) | LGPL-2.1-or-later |
| Shiki grammars | [Shiki contributors and grammar authors](https://github.com/shikijs/shiki) | MIT and per-grammar notices |
| Markwon 4.6.2 and Prism4j 2.0.0 | [Dimitry Ivanov and contributors](https://github.com/noties/Markwon) | Apache-2.0 |
| Coil 2.7.0 | [Coil contributors](https://github.com/coil-kt/coil) | Apache-2.0 |
| Zip4j 2.12.0 | [Srikanth Reddy Lingala and contributors](https://github.com/srikanth-lingala/zip4j) | Apache-2.0 |
| AndroidX, including Media3 1.7.1 | [The Android Open Source Project](https://github.com/androidx/media) | Apache-2.0 |
| Kotlin | [JetBrains and contributors](https://github.com/JetBrains/kotlin) | Apache-2.0 |
| Node-API headers | [Node.js contributors](https://github.com/nodejs/node/tree/v24.22.3/src) | MIT and included licenses |

The APK builder uses the unmodified Sora Maven artifacts. To substitute a compatible build, replace the editor and language-textmate dependencies in [app/build.gradle](app/build.gradle) and rebuild the APK. The generated Node inventory identifies each retained package directory. The Termux package list records the exact upstream archive names and SHA-256 checksums. The Android build rewrites absolute bootstrap paths, omits incompatible package sources and loaders, and makes the Termux terminal view subclassable for input method support. The Fedora archive is unmodified. The app installs signed Fedora packages offline and mounts the shared home and Host for each session.

The PRoot patch keeps the contents of emulated hard links in one directory per volume, so the shared home and the Fedora system can be backed up and replaced separately. [bootstrap.py](runtime/bootstrap.py) adds a few lines to [PRoot Distro](https://github.com/termux/proot-distro): sessions that mount the shared home pass both directories to PRoot, and restored systems keep their file times. Personal backups include the contents under their visible file names.
