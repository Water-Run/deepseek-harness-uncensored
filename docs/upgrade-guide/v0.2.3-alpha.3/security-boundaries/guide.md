---
kind: upgrade-guide
description: "Session references, settings responses, OAuth origins, snapshots, and proxy clients use narrower permissions."
---

# Session, settings, and network permissions

English | [中文](guide.zh.md)

## Change

Only the host owner receives Session reference candidates, and a message that carries a principal is not expanded into references to other Sessions. Settings responses report whether secret fields are configured instead of returning their values.

MCP OAuth sends requests only to the configured server origin. Workspace snapshots read Git metadata from the installation and ignore the checkout's own Git configuration. Desktop image reads in the main process resolve public addresses. Session proxy clients authenticate with their assigned credential, and remote pairing reserves part of its capacity for other connection IPs.

## Migration

1. For a separate MCP authorization server, add its origin, such as `https://login.example.com`, to the entry's `oauth.additionalOrigins` list and authorize again.
2. Write settings through `settings.mutate` so secret fields absent from a form keep their stored values.
3. Configure clients that connect to a session proxy with the complete `HTTP_PROXY` value, including its credentials, and choose a client that supports proxy authentication.
