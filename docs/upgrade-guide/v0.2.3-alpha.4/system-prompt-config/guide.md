---
kind: upgrade-guide
description: "The system prompt plugin now receives live persona fields in its resolved TypeScript configuration."
---

# Read the current persona from the resolved configuration

English | [中文](guide.zh.md)

## Change

In `@deepseek-ai/dsh-system-prompt`, the exported `Config` type now describes resolved `personaPrefix` and `personaSuffix` values as `Volatile<string>`. Direct TypeScript callers that used this type to hold plain input strings need to change their annotations. Existing YAML values remain strings. With live configuration enabled, changing either field updates the next prompt in the current Session.

## Migration

1. In a TypeScript profile builder, type raw configuration as `NonNullable<Parameters<typeof SystemPrompt.Config>[0]>`. Keep the existing string values.
2. For callers constructing the service directly, pass the result of `SystemPrompt.Config(input)`. Code reading a resolved field should use `config.personaPrefix.get()` or `config.personaSuffix.get()` at assembly time.
3. Type-check the caller, then edit either field in a running profile. Confirm that the next turn receives the new text and the SDK connection stays open.
