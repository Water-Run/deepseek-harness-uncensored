---
kind: upgrade-guide
description: "Custom profiles that disable every persistence backend must now explicitly select how to store Sessions."
---

# Configure storage for Agents started by the base bundle

English | [中文](guide.zh.md)

## Change

The base bundle waits for `sessionPersistence` before starting `session-data-persisted`. An Agent declared under `agent-loop.config.agents` could previously start before the backend and complete a task without saving its Session. A custom profile that disables JSONL and supplies no replacement can now leave the Agent factory waiting for storage. The shipped profiles already include a backend.

## Migration

1. Check the profile and its patches for `session-persistence-jsonl`. Keep it enabled, or install a provider of `sessionPersistence` such as `@deepseek-ai/dsh-session-persistence-sqlite` before disabling JSONL. Keep the existing storage path when retaining data.
2. If your profile intentionally keeps Sessions only in memory, explicitly configure the `session-data-persisted` entry with `inject: []` and disable all providers of `sessionPersistence`. These Sessions disappear when the process exits.
3. Start the profile with `dsh` and check that the configured Agent runs. For durable storage, close the process and reopen the test Session by id.
