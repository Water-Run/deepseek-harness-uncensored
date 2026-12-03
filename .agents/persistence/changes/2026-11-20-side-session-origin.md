---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-11-20-side-session-origin

English | [中文](2026-11-20-side-session-origin.zh.md)

## Summary

V4 JSONL Session readers accept and preserve `origin: side` in imported logs.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-11-20-side-session-origin
baseline: false
changes:
  - root: "JsonlHeaderLine"
    previous: "2026-09-11-initial"
    after: "80182de7c81ace88aba710f01dd7c66e10412a5e42645fe11d647c8eb237f3b2"
    decision: same-version
  - root: "SessionHeader"
    previous: "2026-09-16-session-format-v4"
    after: "5bd0c9671b79261f42e5a47a308f7e5c7e15926a80e4a6e137a8bc66e70db09c"
    decision: same-version
```

<a id="compatibility"></a>
## Compatibility

The V4 JSONL reader accepts and preserves all three cases: absent `origin`, `subagent`, and `side`. The V2 and V3 formats accept only absent `origin` or `subagent`. Older readers that validate `origin` against `subagent` reject an explicit `side` value before reading events. Existing local `/side` creation keeps its current header and permission rules.

A `side` header can record a parent. The marker alone neither makes a Session a delegated child nor makes it eligible for deletion or export with the parent. An imported log with an independent Session id can be listed and opened by its own id.


<a id="verification"></a>
## Verification

The V4 and V2 codec tests cover the header round trip and reject the marker in a V2 header. The JSONL Zstandard tests list, reopen, and append to raw and Zstandard-compressed logs while preserving their original bytes. Session controller and archive tests cover an imported log with an independent id and a recorded parent.


<a id="dev-note"></a>
## Dev Note

The `SessionOrigin` type also appears in Session controller and log-upload headers. Consumers that check for delegated children must compare `origin` explicitly with `subagent`.
