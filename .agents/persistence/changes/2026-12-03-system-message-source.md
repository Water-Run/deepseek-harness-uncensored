---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-03-system-message-source

English | [中文](2026-12-03-system-message-source.zh.md)

## Summary

The V4 system/message source may carry sections, reset and complete metadata.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-12-03-system-message-source
baseline: false
changes:
  - root: "event:system/message"
    previous: "2026-09-16-session-format-v4"
    after: "ed3b0ee800e0ef9ab6ddd10cb18ac8ea2e866f624e599a5201ff7ddc74780c5d"
    decision: same-version
```

<a id="compatibility"></a>
## Compatibility

All three fields are optional. Existing records without them still restore. The v2026.11.24.3 and candidate readers preserve the stored source data and derive the same message roles and content for the four tested V4 histories.

<a id="verification"></a>
## Verification

Restored the normalized V4 fixtures autolink-cjk-punctuation, approval-composer, deepseek-chat-import and minimal-compact with each reader, supplying the physical working directory, row numbers and timestamps. All six system events matched their stored payloads, and the derived roles and content matched across readers for each complete history. The three system-prompt admission cases for records without sections also passed.

<a id="dev-note"></a>
## Dev Note

None.
