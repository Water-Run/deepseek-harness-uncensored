---
description: "DSHU release destination and migration from retired upstream publishing tools."
---

# DSHU publication

English | [中文](README.zh.md)

## Summary

DSHU uses [its own GitHub Releases](https://github.com/Water-Run/deepseek-harness-uncensored/releases). Building an installer neither uploads files nor creates a release tag. The DSHU product version is independent of the embedded DSH engine version.

## Distribution

Use the [packaging commands](../packaging/README.md) to prepare and verify local artifacts. Retain the source commit, product and engine versions, build time, hashes and qualification result with each deliverable. Unsigned inspection builds remain distinct from signed releases; changing the filename does not qualify an artifact.

For a public release, collect the five installers with `deliver`. Pass the macOS ZIP, its `.zip.blockmap` and the Windows `.exe.blockmap` as three `--auxiliary <published-name>=<source>` entries and the four `latest*.yml` files individually with `--feed`. The Linux x64 index must describe the exact DEB and RPM you plan to upload. Pass `--notes-file <draft>` to embed highlights in the static indexes. The macOS index retains the ZIP fields for older clients and records the DMG name, size and SHA-512 under `dshuInstaller`.

`deliver:github --from <collection> --out <new-directory> --notes-file <draft>` verifies all 12 files before exposing the upload directory. Use the generated `release-notes.md` as the body and upload only the paths in `upload-files.txt` relative to that directory. The notes list five installer checksums. The seven update files also appear in the upload list. The legacy `--bridge` option selects the same complete set.

After publishing, run `node scripts/acceptance/verify-release.mjs --tag v<version> --from <collection>` from the repository root. The collection enables a digest comparison for all 12 files and the macOS ZIP check against the index. Verify update discovery, download and installation separately on each supported platform. See the [release failure review](../../../.agents/requirements/2026-12-06-release-failure-review.md).

## Retired upstream tools

The legacy launchers in `apps/desktop/scripts` exit with code 1 and direct operators to GitHub Releases before reading deployment configuration or credentials. The [upstream publisher](../../desktop-publisher/README.md) remains a separate workspace.

Stop invoking `upload-target.ts`, `publish-desktop-ci.ts`, `publish-installed-update.ts`, `rollback-desktop-channel.ts`, `retain-desktop-ci.ts`, `resolve-desktop-publish-ci.ts`, `resolve-retained-desktop-publish-ci.ts`, `archive-desktop-ci.ts`, `publish-desktop-rollout-ci.ts`, `publish-website-ci.ts`, either `preflight-desktop-publish*.mjs` entry or `upload-with-credentials.ps1`. Existing local installers and qualification records are not removed. Do not reuse the upstream download origin, bucket, cloud keys or publication routing files for DSHU.

Use the [DSHU release procedure](#distribution) for this repository. The [CI status](ci/README.md) identifies the upstream workflows that remain in the tree.
