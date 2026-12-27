---
kind: upgrade-guide
description: "Direct callers of SystemPrompt now receive live configuration values for identity, runtime context and tool order."
---

# Read live system prompt options

English | [中文](guide.zh.md)

## Change

In the resolved `Config` of `@deepseek-ai/dsh-system-prompt`, `includeHarnessIdentity`, `includeRuntimeContext` and `toolOrder` are now `Volatile` values. Updating them leaves the active service and its registrations in place. YAML still accepts plain booleans and arrays.

## Migration

1. Resolve plain options with `SystemPrompt.Config(options)` before calling the constructor. Read each value with `.get()` when assembling a request. Use the resolved configuration supplied by the Loader directly.
2. Keep exactly one `<unlisted-tools>` entry in a custom order. Omit `toolOrder` or set it to `null` to restore alphabetical order. A duplicate or missing marker rejects the initial configuration. During an update the service warns and keeps the last valid order.
3. Run `pnpm run typecheck` and edit the order between two turns on one SDK connection. Check that the next request uses the new order and keeps the Session ID.
