---
kind: upgrade-guide
description: "Windows Agent terminals require confirmation after a takeover and report inferred idle during silence."
---

# Confirm terminal hand-back on Windows

English | [中文](guide.zh.md)

## Change

For an Agent terminal running on Windows, `inspectForeground()` returns `undefined`. After a person takes control, `handBack` with `confirmed: false` returns `needs-confirmation` even at a shell prompt. The sidebar backend reports `inferred_idle` after `idleSilenceMs` of silence.

## Migration

1. Ask the person before resubmitting `handBack` with `confirmed: true`. Keep control with them if they decline.
2. Check the intended output before closing a terminal after `terminal_send`. A quiet terminal may still be running a command.
3. Type into a Windows Agent terminal, cancel hand-back, and verify the Agent cannot write. Confirm hand-back and verify the next input reaches the active program.
