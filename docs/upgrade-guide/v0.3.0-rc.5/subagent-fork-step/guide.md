---
kind: upgrade-guide
description: "Local fork providers receive a parent log offset that excludes the current step."
---

# Include completed steps when forking a subagent

English | [中文](guide.zh.md)

## Change

A fork now sees earlier tool results from the same turn. The active step and its tool batch stay private to the parent. The child uses the captured prefix on resume. Existing stored children keep their original cut.

## Migration

1. Supply the required `parentEnd: SessionLogOffset` when constructing `ContinuableCreateRequest`. The manager captures it before the first startup wait. A fork provider reads the original events from zero up to that exclusive offset. A spawn provider omits `seed`.
2. Use `inheritedEventCount` to separate inherited events from the child’s marker, synthetic turn ending and input cleanup. Keep any pending follow-ups in the parent.
3. Run `pnpm exec vitest run packages/subagent/subagent-fork-in-process/tests` and check that a fork in step two sees step one without running the parent’s queued message.
