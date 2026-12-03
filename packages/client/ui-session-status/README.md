---
kind: package-reference
description: "Session reading reminders held in Host memory and shared over the sessionStatus Remote namespace."
---

# @deepseek-ai/dsh-client-ui-session-status

English | [中文](README.zh.md)

## Summary

This package tracks read positions and manual unread marks for Sessions in the Web Host. Subscribers receive an access-filtered baseline and subsequent changes. Reading records are shared while the Host runs and reset when the service reloads. They leave Session history and model requests alone.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

<a id="use-this-package"></a>
## Use this package

Use **Mark as read** or **Mark as unread** from a Session row’s context menu. Connected browser pages share the result. Refreshing the page restores the Host’s current reading state. The visible, focused main view acknowledges a completed turn once its content has arrived. A failed mark leaves the previous state visible.
The Web bundle mounts `ctx.sessionStatus`. The `sessionStatus/follow` stream opens with a complete baseline for the Sessions the caller can access. Invoke `sessionStatus/mark` with the Session ID and the desired action. The Host checks Session access before looking up a cold Session and again before changing its record. A subscriber starts a new stream after a change in access.

<a id="understand-the-implementation"></a>
## Understand the implementation

Client plugins read running state, the highest-priority pending interaction and unread completions through `ctx.uiSession.sessionStatus` or the `useSessionStatus` hook. An unread completion carries its failure status until acknowledged. Revoking reading access clears the browser’s copy of the Host records.

The Host records turns completed while the service is active. Older history starts read. The `read` action clears a manual mark and acknowledges through the supplied turn. The `acknowledge` action advances the read position and preserves the manual mark. The `unread` action sets the manual mark and preserves the read position.

<a id="model-experience"></a>
## Model Experience

Reading records add no tools, prompts, or Session events.

#### KV Cache effect

None. The model request stays independent of reading state.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Reading state lives in Host memory. Permanent Session deletion clears its reading record for connected browsers and future connections. Restarting the Host or reloading the service resets its records. Archived rows omit the reading action.

### Dev Note

See [Host protocol tests](tests/status.host.spec.ts).
