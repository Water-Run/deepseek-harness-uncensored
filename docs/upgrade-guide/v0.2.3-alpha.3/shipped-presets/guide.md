---
kind: upgrade-guide
description: "The DSHU Web and Desktop profiles ship a reduced set of execution presets."
---

# Execution presets in the DSHU distribution

English | [中文](guide.zh.md)

## Change

The Web and Desktop profiles ship Standard, Writing, PTC and Minimal. The red-team execution preset, specialized native reverse-engineering execution and automatic refusal escalation are outside this distribution. Previously saved Sessions retain their preset IDs. Starting an Agent requires an available preset.

## Migration

Desktop packaging checks the runtime lockfile and staging directory for the excluded native engine before building the installer.

1. In Settings, choose an available default for new Sessions if your previous default was Security or Reverse.
2. Keep existing Session logs and workspace materials. Start a new Session with Standard or Writing for new work.
3. Check the preset menu in a new Session. Deployments with target protection can continue to inspect admission decisions in their audit history.
