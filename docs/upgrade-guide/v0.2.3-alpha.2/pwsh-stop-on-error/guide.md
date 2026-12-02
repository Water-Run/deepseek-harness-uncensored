---
kind: upgrade-guide
description: "PowerShell tool calls stop at unhandled PowerShell errors and report failure before the next statement runs."
---

# Handle expected PowerShell errors inside the command

English | [中文](guide.zh.md)

## Change

The local and sandboxed PowerShell executors and the persistent `pwsh` tool start each command with `$ErrorActionPreference = 'Stop'`. A failed assignment to a read-only variable ends the command before a later statement can use its old value. In a persistent shell the tool reports the error and exit code 1 even if a native program earlier in the command returned 0.

## Migration

1. For an optional input, check whether it exists before reading it. Handle an expected, recoverable PowerShell error with `try`/`catch` at the operation that can recover.
2. If a later step depends on a native executable succeeding, check its exit code before starting that step. Review the resolved destination before any recursive removal.
