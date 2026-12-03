---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-03-action-cards-and-workspace

English | [中文](2026-12-03-action-cards-and-workspace.zh.md)

## Summary

Records action-card decisions and working-directory changes in Session format V4.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-12-03-action-cards-and-workspace
baseline: false
changes:
  - root: "event:action-cards/decision"
    previous: null
    after: "492fa1aa4c50b0476e236570fe9865de7959d2a4eeffc044ec47dcedf02909ec"
    decision: same-version
  - root: "event:workspace-root/change"
    previous: null
    after: "025f11632cd02aaecc23a46c3b5bf43b9009d88293ed9b35ccbc1139d73334dc"
    decision: same-version
```

<a id="compatibility"></a>
## Compatibility

Both event types are required when present. A current reader restores their payloads. A V4 reader that does not recognize the event refuses the Session before replay. Older Sessions without these events keep their existing action-card and directory history.

<a id="verification"></a>
## Verification

The V4 codec tests round-trip each row and check refusal with an older event vocabulary. The action-card projection and stored working-directory suites exercise replay of these events.

<a id="dev-note"></a>
## Dev Note

None.
