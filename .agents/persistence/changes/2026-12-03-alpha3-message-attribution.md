---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-03-alpha3-message-attribution

English | [中文](2026-12-03-alpha3-message-attribution.zh.md)

## Summary

V4 retains producer attribution on user messages, developer messages, inbox entries, prediction requests, memory extraction requests and title requests. A retired producer also has a required log-only event.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-12-03-alpha3-message-attribution
baseline: false
changes:
  - root: "event:agent/inbox/spliced"
    previous: "2026-11-12-rc2-intake"
    after: "8bbc53352aad222be0556ca9be8b025b0c84aabc02b157dd11e0e9bf9e769992"
    decision: same-version
  - root: "event:developer/message"
    previous: "2026-11-12-rc2-intake"
    after: "fee6fc75fcd416bbad64cd86b22a68a3bd443c5ef826998b86c57d681af696a9"
    decision: same-version
  - root: "event:input/prediction"
    previous: "2026-11-12-rc2-intake"
    after: "848511f123d301c50e7a605732ce6214d6265dc604db7c4f1e0ac92c2174ee52"
    decision: same-version
  - root: "event:memory/extraction"
    previous: "2026-11-12-rc2-intake"
    after: "e50c5b846010015ce604ce4552cda5260f781f4e001c29551250ffb4780d0f67"
    decision: same-version
  - root: "event:refusal/retry"
    previous: null
    after: "749d9704ac719e78bc30d81aec5f0d42e376ada3e6ceb7f61321d8026ce2cbe8"
    decision: same-version
  - root: "event:session/title-llm-request"
    previous: "2026-11-12-rc2-intake"
    after: "b07ce5d400c0365c90daf4bc957c326323cbab97eb49ac74699cc6648ae2c0c0"
    decision: same-version
  - root: "event:user/message"
    previous: "2026-11-12-rc2-intake"
    after: "9ff46e3a661e42a7d5536081ddad9e7b05b566084675d8ab2d6daa7b9060283f"
    decision: same-version
```

<a id="compatibility"></a>
## Compatibility

Existing message roles and source alternatives remain readable. A user source may carry a client time zone without an RPC ID. Other new kinds are producer attribution; native V4 preserves an unfamiliar nonempty kind and its JSON fields. The previously acknowledged optional system-source fields have the same meaning when nested in a message. Title requests still require messages that represent their referenced human inputs. Readers without the required historical event discriminator refuse an affected log before adoption. The candidate preserves this event as historical data outside the model transcript; the distribution does not activate its former producer.

<a id="verification"></a>
## Verification

The candidate and v2026.11.24.3 independently restored a retained SDK title Session with six message-bearing event types. Plain user attribution, a user time zone and unfamiliar producer metadata produced matching hashes for the retained payloads and derived roles and content. Both readers rejected invalid title attribution. An inert historical event was preserved without changing the candidate transcript and was refused by the older reader. The source admission, open vocabulary, relationships and title provider suites passed 93 tests.

<a id="dev-note"></a>
## Dev Note

None.
