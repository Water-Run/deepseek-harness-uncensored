---
description: "DSHU release destination and migration from retired upstream publishing tools."
---

# DSHU publication

English | [中文](README.zh.md)

## Summary

DSHU uses [its own GitHub Releases](https://github.com/Water-Run/deepseek-harness-uncensored/releases). Building an installer neither uploads files nor creates a release tag. The DSHU product version is independent of the embedded DSH engine version.

## Distribution

Use the [packaging commands](../packaging/README.md) to prepare and verify local artifacts. Retain the source commit, product and engine versions, build time, hashes and qualification result with each deliverable. Unsigned inspection builds remain distinct from signed releases; changing the filename does not qualify an artifact.

For a desktop release, collect the five installers with `deliver`. Pass `--auxiliary DSHU-<version>-win-x64.exe.blockmap=<source>` once and each of the four `latest*.yml` files with `--feed`. The Linux x64 index must match both the DEB and RPM. Pass `--notes-file <draft>` to embed highlights in the indexes.

`deliver` keeps the build version, date and notes from the macOS index and derives the download name, size and SHA-512 from the collected arm64 DMG. Omit the build's ZIP and ZIP blockmap. Include the [manual macOS DMG upgrade steps](../../../docs/upgrade-guide/v0.3.0-rc.5/macos-dmg-updates/guide.md) for `2026.11.23.0` and unsigned builds through `2026.12.25.0` in the release notes.

`deliver:github --from <collection> --out <new-directory> --notes-file <draft>` verifies all ten desktop files, plus the Android package when collected, and recomputes the Windows blockmap from the EXE before exposing the upload directory. Use the generated `release-notes.md` as the body and upload only the paths in `upload-files.txt` relative to that directory. The notes list the checksum of every installer. To publish Android in the same release, pass the APK built by `prepare.py --release` to `deliver` as `--artifact android-arm64=<apk>`. The collector rejects unsigned and debug-signed packages, because installed copies accept updates only from their own signing key. The legacy `--bridge` option selects the same complete set.

After publishing, run `node scripts/acceptance/verify-release.mjs --tag v<version> --from <collection>` from the repository root. It compares every local file with the public digests and checks the four downloaded indexes against the installer receipts. Verify update discovery, download and installation separately on each supported platform. See the [release failure review](../../../.agents/requirements/2026-12-06-release-failure-review.md).

## Retired upstream tools

The legacy launchers in `apps/desktop/scripts` exit with code 1 and direct operators to GitHub Releases before reading deployment configuration or credentials. The [upstream publisher](../../desktop-publisher/README.md) remains a separate workspace.

Stop invoking `upload-target.ts`, `publish-desktop-ci.ts`, `publish-installed-update.ts`, `rollback-desktop-channel.ts`, `retain-desktop-ci.ts`, `resolve-desktop-publish-ci.ts`, `resolve-retained-desktop-publish-ci.ts`, `archive-desktop-ci.ts`, `publish-desktop-rollout-ci.ts`, `publish-website-ci.ts`, either `preflight-desktop-publish*.mjs` entry or `upload-with-credentials.ps1`. Existing local installers and qualification records are not removed. Do not reuse the upstream download origin, bucket, cloud keys or publication routing files for DSHU.

Use the [DSHU release procedure](#distribution) for this repository. The [CI status](ci/README.md) identifies the upstream workflows that remain in the tree.
