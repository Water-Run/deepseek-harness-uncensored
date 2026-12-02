---
kind: upgrade-guide
description: "Session ZIP exports follow delegated subagents and require separate downloads for independent side conversations and forks."
---

# Export side conversations and ordinary forks separately

English | [中文](guide.zh.md)

## Change

Previously, a ZIP requested with `includeDescendants=true` could contain a side conversation or ordinary fork that recorded the selected Session as its parent. The exporter now follows only children whose header records `origin: 'subagent'` at each level. Each ZIP contains attachments referenced by the logs it includes.

## Migration

1. To archive an independent conversation, request `/api/session.export?sessionId=<id>&includeDescendants=true` with that conversation's own Session id.
2. Check that the ZIP's root JSONL header names the requested Session. Logs under `subagents/` belong to its delegated children and their delegated descendants.
