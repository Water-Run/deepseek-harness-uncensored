---
kind: upgrade-guide
description: "The Linux arm64 Debian package moves its application directory, affecting scripts that use the absolute path."
---

# Linux arm64 application directory

English | [中文](guide.zh.md)

## Change

The arm64 Debian package installs in `/opt/DeepSeekHarnessUncensored`. Previous packages used `/opt/DeepSeek Harness Uncensored`. Chromium can truncate a path containing spaces when launching the SUID sandbox helper. The package name, command, desktop menu entry and user data locations stay the same. Linux x64 packages keep their existing paths.

## Migration

1. Upgrade the arm64 DEB with the package manager. Leave the previous application directory in place for the package manager to reconcile.
2. In custom shortcuts or scripts, replace absolute paths under `/opt/DeepSeek Harness Uncensored/` with the new directory, or invoke `/usr/bin/deepseek-harness-uncensored` directly.
3. Run `readlink -f /usr/bin/deepseek-harness-uncensored` and confirm it prints `/opt/DeepSeekHarnessUncensored/deepseek-harness-uncensored`. Open the application from the desktop menu and confirm that existing conversations are available.
