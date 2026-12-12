---
description: "Connect Feishu/Lark and QQ chats to agent sessions through bots created on the Bots page, with chat slash commands."
kind: "package-bundle"
---

# @deepseek-ai/dsh-im-bundle

English | [中文](README.zh.md)

## Summary

DSHU ships this experimental bundle disabled. It provides separate credentials, access rules and Agent Sessions for Feishu, Lark and QQ bots.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Enable IM under Plugins → More. Each bot starts separately. Turning off the bundle stops all adapters.

### Create bots

Create, edit, check and remove bots on the Bots page in the sidebar, which this bundle's page in the plugin manager also links to, served by [`@deepseek-ai/dsh-client-ui-im-connector`](../client-ui-im-connector/README.md), or through `ctx.imConnector`. With [`@deepseek-ai/dsh-im-connector-lark`](../im-connector-lark/README.md), scanning a QR code with the Feishu or Lark app creates a new application; with [`@deepseek-ai/dsh-im-connector-qq`](../im-connector-qq/README.md), scanning with mobile QQ binds a QQ bot. A bot whose credentials already exist is created from its application id and secret. The secret is stored in the profile's credential store.

Bind a preset, model and absolute working directory on the Bots page. Only the scanning user or the platform user ID supplied with manual credentials is admitted initially. Check setup and enable the bot separately. Incoming messages may then incur model charges.

### Converse in a chat

Each message delivered to a dispatcher session carries an `<im-chat key="…" />` header naming its chat, and the session answers in that chat with `im_reply` or `im_send`. The session publishes nothing else: no turn renderer is mounted, so a user sees an answer only when the agent calls `im_send`, `im_reply`, or `im_send_file`. `delivery: steer` (the default) delivers messages that arrive during a running turn into that turn's next step, `followup` queues a new turn, and `inject` adds context without waking an idle session. Users in the chat can send `/stop` to cancel the running turn, `/clear` or `/new` to reset the session from its home chat, `/status` to inspect session state, `/help` to list commands, and `/compact` to compact the session history (all handled by [`session-commands`](../im-session-commands/README.md)).

Keep `$DSH_HOME` on persistent storage across restarts so Session logs, bot records and the `im_*` storage domains recover together. The profile's sandbox and approval policies apply to every dispatcher session; an approval request waits for the profile's own approval surface. When the `im` row activates, it recovers pending deliveries from its storage domains before it admits new messages. Disposing the profile shuts down the adapters, agents, and storage domains.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The [bundle patch](cordis.patch.yml) inserts HTTP (`im-http`), Satori core (`im-core`), the plugin that renders the `<markdown>` element every answer is written as (`im-markdown`), the IM host (`im`), slash commands (`im-session-commands`), the connector (`im-connector`), its Bots page (`im-connector-ui`) and its platforms (`im-connector-lark`, `im-connector-qq`). `im-http`, the IM rows, the connector and its platforms isolate `http` under `isolate: { http: im }`, so the bundle's transport does not collide with another `http` service on the profile, and every adapter a platform starts uses it. It declares no application entry and overrides no row of the profile. A platform runs no adapter until a bot of it exists; the connector runs one adapter per enabled bot under the platform's row. Because `dsh-im` registers the `im_*` tools globally, a dispatcher session's preset needs no plugin rows of its own.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [IM connector](../im-connector/README.md) — bot records, provisioning, readiness and admission rules.
- [IM host service](../im/README.md) — admission rules, hosted sessions, dispatchers, and `im_*` tools.
- [IM subsystem](../../../docs/subsystems/im.md) — public types, storage domains, and Cordis API catalog.
- [Experimental group](../README.md) — experimental status and the other experimental packages.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through the [IM service](../../../docs/subsystems/im.md) and the `im_*` tools it mounts.

#### KV Cache effect

The bundle adds no text of its own; the mounted services and preset own request content and prefix reuse.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

The following constraints apply to this bundle:

- **WebSocket long connections only** — the bundle does not include an incoming webhook server or automatic history backfill.
- **Single-process ownership** — each `$DSH_HOME`, its bots and its IM storage domains must be used by one process at a time; two processes would split each bot's events between their connections.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
