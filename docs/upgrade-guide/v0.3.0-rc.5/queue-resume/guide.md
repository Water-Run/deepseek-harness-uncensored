---
kind: upgrade-guide
description: "Custom Agent and client Session implementations must support resuming an existing queue."
---

# Resume a stopped queue

English | [中文](guide.zh.md)

## Change

`Agent` requires `wake(): void`. The built-in driver can start pending work without inserting a new message. Web clients call `session/resumeQueue` with `sessionId`. The call acknowledges admission, even if the queue is already empty. It does not report that a turn completed.

## Migration

1. Implement `wake()` on custom Agents. Preserve inbox order, allow one driver at a time, and ignore calls when disposed or empty. Recheck pending work after a cancellation or maintenance operation.
2. Update client Session implementations with `resumeQueue()` and supply the corresponding composer action. A composer without a Session receives `undefined`. Check `session/resumeQueue` access separately from sending a new prompt. LiveShare keeps resumption owner-only.
3. Run `pnpm run typecheck`. Stop a turn while two messages are queued. With an empty draft, click **Resume queue** and confirm that both messages appear once, in order.
