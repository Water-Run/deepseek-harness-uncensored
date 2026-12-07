---
kind: upgrade-guide
description: "Session references, elevation, workspace writes, OAuth, and proxy clients use narrower permissions."
---

# Session, file, and network permissions

English | [中文](guide.zh.md)

## Change

Only the owner can reference other Sessions. Settings responses report whether secret fields are configured. Workspace writes require sandbox and subprocess providers. Temporary elevation requires operating-system process tree management. Shell and terminal processes inherit basic environment variables and accept explicitly supplied values.

MCP OAuth uses the configured server origin by default. Session proxy clients authenticate to their assigned proxy. Desktop main-process image reads use public addresses. Remote pairing reserves part of its capacity for other connection IPs.

## Migration

1. In a custom workspace-write profile, mount `dsh-sandbox-local` and `dsh-subprocess-local`. Create a file inside the workspace to check the profile.
2. For a separate MCP authorization server, place its origin, such as `https://login.example.com`, in the entry's `oauth.additionalOrigins` list and authorize again.
3. Use the complete `HTTP_PROXY` value with a client that supports proxy authentication. Edit settings with `settings.mutate` to preserve secret fields absent from the form.
