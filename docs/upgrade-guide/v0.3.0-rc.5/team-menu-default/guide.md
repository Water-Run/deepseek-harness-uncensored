---
kind: upgrade-guide
description: "The model menu saves a teamwork preference for eligible new conversations."
---

# Choose the default teamwork mode for new conversations

English | [中文](guide.zh.md)

## Change

The model menu saves the active Session’s team mode, then writes `agent-team.defaultEnabled` in the profile. New roots with delegation tools read the setting before their first step. Existing conversations keep their own selection. The switch warns separately if only the preference write fails.

## Migration

1. To keep teamwork on in just one conversation, enable it there and switch it off in a new root. Check the original conversation and another new root after restarting.
2. For raw options use `Config` from `@deepseek-ai/dsh-agent-team`. The constructor and `ctx.plugin` still accept `defaultEnabled?: boolean`.
3. Infer the output of `TeamService.Config(options)` or use `ReturnType<typeof TeamService.Config>`. Read the live value with `resolved.defaultEnabled.get()`. Direct calls to `agentTeams.setEnabled` still affect only the current tree.
