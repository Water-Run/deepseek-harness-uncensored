---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-03-target-audit-descriptions

English | [中文](2026-12-03-target-audit-descriptions.zh.md)

## Summary

The Session event type for target admission accepts historical fingerprint-only records as well as records with readable target and peer descriptions.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-12-03-target-audit-descriptions
baseline: false
changes:
  - root: "event:target/admission"
    previous: "2026-11-05-target-admission"
    after: "8c3913646d7d1cce13d34dc0cd98f0ca98e230acecdcdfe7fb120f927d2f7165"
    decision: same-version
```

<a id="compatibility"></a>
## Compatibility

The V4 reader preserves the logged payload, including absent keys, explicit nulls and descriptions. Writers continue to emit both keys. Readers that recognize target/admission retain its payload without deriving a model message. The audit database supplies null when a version-one row lacks the descriptions, preserving the stored fingerprints.

<a id="verification"></a>
## Verification

The V4 codec restores all three variants from the released audit fixture. The audit-store upgrade test checks a version-one row with both keys absent. The v2026.11.24.3 writer produced plain and zstd Sessions. The current reader continued and reopened both. The released reader returned the same continued events for each encoding.

<a id="dev-note"></a>
## Dev Note

None.
