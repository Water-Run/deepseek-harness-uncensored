---
kind: upgrade-guide
description: "Security entry now requires a typed declaration whenever confirmation is enabled, and the default Web profile omits target settings."
---

# Security entry and optional target settings

English | [中文](guide.zh.md)

## Change

The first Security confirmation used to show protection status and waive the declaration when mainland protection was active. It now requires the same authorization statement for every provider configuration. Rule changes leave the countdown and draft intact. The Modes page retains the independent proxy and no longer offers rule editing or admission history. This change leaves saved rules, audit data and explicitly mounted providers in place.

## Migration

1. Update the Host and Client together. When prompted, type the statement shown by the Host and wait for the countdown. Cancelling keeps the current mode.
2. Remove reads of `protection` from `SecurityEntryState`, `SecurityEntryChallenge` and `security-entry/required` details. Drop the `security-entry/changed` retry. Pass the issued `declaration` to `confirmSecurityEntry` after the user types it.
3. If you use the owner API, mount `@deepseek-ai/dsh-target-protection/settings` once in your profile. The [optional Web overlay](../../../../apps/cli/config/examples/target-protection.yml) already includes it. Keep existing guarded provider rows and database paths. Import `SecurityProtectionStatus` from `@deepseek-ai/dsh-target-protection/types`. Verify your rules and active routes with `targetProtectionSettings.get` as the owner.
