---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-27-compaction-reasoning-effort

English | [中文](2026-12-27-compaction-reasoning-effort.zh.md)

## Summary

Records the effective reasoning effort of a completed compaction request when known. The value comes from the final provider and model after routing, capability checks and defaults.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-12-27-compaction-reasoning-effort
baseline: false
changes:
  - root: "event:compaction/summary"
    previous: "2026-09-16-session-format-v4"
    after: "8cd2f19c03f77ae26dcd90dd62951c19d425a1a88f6695ff51372b7e9c117747"
    decision: same-version
```

<a id="compatibility"></a>
## Compatibility

The optional field on compaction/summary adds diagnostic information to an existing event. Earlier readers can ignore it. Current readers leave the effort unknown for older summaries. The checkpoint text, shadowed event range and replacement operation are unchanged. The Session format stays at version 4.

<a id="verification"></a>
## Verification

The compaction tests verified a matching route, rerouted calls, unsupported effort, middleware overrides and a saved receipt. Trajectory tests read summaries with and without an effort. Both SDKs preserve the field and the main response. The headless real-API test compacted earlier file results with the selected off effort and a 1,024-token summary cap. The conversation continued after its checkpoint.

<a id="dev-note"></a>
## Dev Note

None.
