---
kind: upgrade-guide
description: "The macOS update index now lists the DMG, and 2026.11.23.0 or unsigned macOS builds through 2026.12.25.0 need one manual DMG upgrade."
---

# macOS updates use the DMG

English | [中文](guide.zh.md)

## Change

The macOS arm64 entry in `latest-mac.yml` points directly to the DMG. The release no longer includes a macOS ZIP or its blockmap. DSHU `2026.11.23.0` on macOS requires the ZIP for automatic updates, while signed builds from `2026.11.24.3` onward update directly from the DMG. In addition, unsigned macOS builds through `2026.12.25.0` carry a per-build `cdhash` designated requirement that causes Squirrel.Mac to reject newer builds ([#74](https://github.com/Water-Run/deepseek-harness-uncensored/issues/74)). Starting with `2026.12.27.0`, unsigned macOS builds record a stable application-identifier designated requirement so later automatic updates succeed.

## Migration

1. On macOS, check the version in About. If you run `2026.11.23.0` or an unsigned build at or before `2026.12.25.0`, quit DSHU and download `DSHU-<version>-mac-arm64.dmg` from the [latest release](https://github.com/Water-Run/deepseek-harness-uncensored/releases/latest).
2. Compare the DMG's SHA-256 with the release notes. Open the disk image and replace the application in Applications. Keep your existing user data.
3. Launch DSHU, confirm the new version in About and open an existing conversation. For scripts that mirror updates, read the DMG filename and SHA-512 from `files[0]` in `latest-mac.yml`.
