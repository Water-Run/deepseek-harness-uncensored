---
description: "How DSHU prepares desktop releases and which upstream workflows remain in the repository."
---

# DSHU release automation

English | [中文](README.zh.md)

## Summary

DSHU publishes reviewed installers and update files to [GitHub Releases](https://github.com/Water-Run/deepseek-harness-uncensored/releases). A [local build](../../packaging/README.md) leaves the artifacts on the build machine. Follow the [distribution procedure](../README.md#distribution) to collect, verify and publish them.

## Upstream workflows

[Publish Desktop](../../../../.github/workflows/desktop-publish.yml) and [Rollout](../../../../.github/workflows/desktop-rollout.yml) require the upstream `master` branch. DSHU develops on `main`. Do not dispatch these workflows or configure upstream cloud credentials for DSHU.

The [upstream publisher](../../../desktop-publisher/README.md) remains in the workspace. The [retired desktop commands](../README.md#retired-upstream-tools) exit with a migration message. The [former runner guide](https://github.com/Water-Run/deepseek-harness-uncensored/blob/e96efd6cae57215faed4010b066a783975de238d/apps/desktop/publishing/ci/README.md) describes upstream infrastructure only.
