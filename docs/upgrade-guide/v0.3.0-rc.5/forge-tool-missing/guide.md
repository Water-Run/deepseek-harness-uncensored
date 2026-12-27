---
kind: upgrade-guide
description: "Handle missing GitHub CLI or GitLab CLI installations separately from sign-in and network failures."
---

# Handle a missing code review tool

English | [中文](guide.zh.md)

## Change

The experimental Forge providers return `tool-missing` in `ForgeReadiness.state` and `ForgeFailure.code` when the host cannot find `gh` or `glab`. A missing tool previously produced `unavailable` or a sign-in error.

## Migration

1. Add a `tool-missing` branch to exhaustive checks. Ask the user to install GitHub CLI or GitLab CLI on the machine running the Host, or correct the configured executable path.
2. Offer sign-in only for `unauthenticated`. Retry a host request after the tool is available.
