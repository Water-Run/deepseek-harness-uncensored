---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-27-environment-change-event

English | [中文](2026-12-27-environment-change-event.zh.md)

## Summary

Adds the required environment/change event. It stores the id of the local environment a Session follows. The ordered directory list belongs to the workspace registry.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-12-27-environment-change-event
baseline: false
changes:
  - root: "event:environment/change"
    previous: null
    after: "720aefd2d82ed70bd3a7093188afe277772270dfebdf9b7fe7d4b01403965fda"
    decision: same-version
```

<a id="compatibility"></a>
## Compatibility

A V4 log without this event still opens. Its Session follows no environment until a turn can identify one by membership or a live parent. The event alone grants no filesystem access. Readers whose event vocabulary lacks environment/change refuse the required event before reading or appending. The retained V4 data and Session header stay unchanged.

<a id="verification"></a>
## Verification

pnpm exec vitest run packages/session/session-persistence-jsonl/tests/current-event-admission.spec.ts packages/session/session-environment/tests packages/session/session-persistence/tests/storage-contract.spec.ts --maxWorkers=3 passed 74 tests. With the event omitted from the reader vocabulary, read and write both refused and the stored bytes remained identical. The current reader then read the same log.

<a id="dev-note"></a>
## Dev Note

None.
