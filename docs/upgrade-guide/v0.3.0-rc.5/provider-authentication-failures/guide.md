---
kind: upgrade-guide
description: "Stream consumers now receive a fixed message for adapter failures classified as AUTH."
---

# Handle provider authentication failures by code

English | [中文](guide.zh.md)

## Change

A provider can echo an API key in a rejection. For adapter failures with `code: "AUTH"`, `ctx.llm.stream` and prepared streams now return `Provider authentication failed` as the failure message. The rule applies to thrown failures and to error and aborted finish chunks. New Session records and SDK events use this text. An older file can still contain the original message. Chat and request details display the localized authentication error for that code.

## Migration

1. Match `failure.code === 'AUTH'` in consumers. Use the structured HTTP status and request id when available.
2. Stop displaying raw authentication messages from saved logs. Review historical exports before sharing them.
3. Check with a test adapter that an authentication failure keeps its code and contains no echoed key.
