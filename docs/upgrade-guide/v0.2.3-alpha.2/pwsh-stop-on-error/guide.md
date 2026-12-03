---
kind: upgrade-guide
description: "PowerShell tool calls stop at unhandled PowerShell errors and report failure before the next statement runs."
---

# Handle expected PowerShell errors inside the command

English | [中文](guide.zh.md)

## Change

The local and sandboxed PowerShell executors and the persistent `pwsh` tool start each command with `$ErrorActionPreference = 'Stop'`. A failed assignment to a read-only variable ends the command before a later statement can use its old value. In a persistent shell the tool reports the error and exit code 1 even if a native program earlier in the command returned 0.

In FullLanguage mode, a script that assigns directly to a built-in read-only variable such as `$HOME` is rejected before its first statement. The error names the assignment target and the call returns exit code 1. In ConstrainedLanguage mode, assignment errors are handled during execution.

In FullLanguage mode, the tool also rejects direct recursive `Remove-Item` calls that statically name a protected directory or its ancestor. This includes filesystem roots, the user profile, system directories, and the configured DSH home. A `-Path` pattern that may remove one of those directories or use a plain final `*` to select its immediate contents is also rejected before the first statement. The check includes protected locations reached through readable local junctions and symbolic links.

## Migration

1. For an optional input, check whether it exists before reading it. Handle an expected, recoverable PowerShell error with `try`/`catch` at the operation that can recover.
2. If a later step depends on a native executable succeeding, check its exit code before starting that step. Review the resolved destination before any recursive removal.
3. Store scratch paths in an ordinary variable such as `$dshScratchDir`. Run the command again and check that it reaches its first expected output.
4. Give recursive `Remove-Item` an explicit, narrower absolute path. Use `-WhatIf` to preview the target before running the removal.
