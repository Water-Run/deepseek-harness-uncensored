---
kind: upgrade-guide
description: "Security entry now requires a typed declaration whenever confirmation is enabled, and the target-protection package and overlay are removed."
---

# Security entry and removal of target protection

English | [中文](guide.zh.md)

## Change

The first Security confirmation used to show protection status and waive the declaration when mainland protection was active. It now requires the same authorization statement for every provider configuration. The Modes page retains the independent proxy and no longer offers rule editing or admission history. The `@deepseek-ai/dsh-target-protection` package, the `native/target-guard` crate, the `apps/cli/config/examples/target-protection.yml` overlay, and the `./protected` entry points of `@deepseek-ai/dsh-experimental-computer-use-cua-driver-native` and `@deepseek-ai/dsh-experimental-inspector` have been removed. Historical `target/admission` Session events remain readable in v4 logs outside model history.

## Migration

1. Update the Host and Client together. When prompted, type the statement shown by the Host and wait for the countdown. Cancelling keeps the current mode.
2. Remove reads of `protection` from `SecurityEntryState`, `SecurityEntryChallenge` and `security-entry/required` details. Drop the `security-entry/changed` retry. Pass the issued `declaration` to `confirmSecurityEntry` after the user types it.
3. Remove `@deepseek-ai/dsh-target-protection*`, `target-protection.yml` overlay references, `targetProtectionSettings/*` calls, and `./protected` provider rows from custom `cordis.yml` or profile patches, then restart `dsh` and confirm profiles load without missing-package errors.
