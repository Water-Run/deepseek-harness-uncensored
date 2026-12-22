---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-22-retry-audit-observations

English | [中文](2026-12-22-retry-audit-observations.zh.md)

## Summary

Records two optional observations on existing refusal/retry audit events, shape and rescueEffort.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-12-22-retry-audit-observations
baseline: false
changes:
  - root: "event:refusal/retry"
    previous: "2026-12-03-alpha3-message-attribution"
    after: "972951224e574a3ce4e264857d47c7c76f0ef2dcc146e23616d838be34ea5b00"
    decision: same-version
```

<a id="compatibility"></a>
## Compatibility

V4 readers use turn, arm, verdict and chars as before. Neither observation alters replay or supplies a continuation. Older events lack these fields and newer readers leave them absent. Older readers can ignore both additional properties without changing the meaning of the recorded turn.

<a id="verification"></a>
## Verification

The retry audit records test in packages/guard/refusal-retry/tests/refusal-retry.spec.ts appends both forms to a memory session and reads the same original fields from each. The independent compaction test observes a single provider call with no retry record.

<a id="dev-note"></a>
## Dev Note

None.
