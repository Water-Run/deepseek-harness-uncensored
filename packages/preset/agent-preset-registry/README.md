---
description: "Choose an Agent’s tools, prompt sections and skills through declarative presets. One process can run several compositions. Failed definitions remain visible, while existing Agents retain the composition they already use."
kind: "package-reference"
---

# @deepseek-ai/dsh-agent-preset-registry

English | [中文](README.zh.md)

## Summary

Choose an Agent’s tools, prompt sections and skills through declarative presets. One process can run several compositions. Failed definitions remain visible, while existing Agents retain the composition they already use.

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

The Host trims surrounding whitespace and compares NFKC-normalized declarations. Full-width and half-width forms are equivalent.

The public selection roster omits definitions marked `hidden`. Historical resolution and mounting still use their own compositions, so removing an old choice from the picker does not replace its tool set with another mode.

### Minimal configuration

```yaml
- id: agent-preset-registry
  name: '@deepseek-ai/dsh-agent-preset-registry'
  config:
    default: standard
- id: preset-standard
  name: '@deepseek-ai/dsh-agent-preset'
  config:
    id: standard
    plugins: []
```

| Field | Default | Meaning |
|---|---|---|
| `default` | required | Preset ID used when none is requested |
| `securityEntryPreset` | `security` | Preset that carries the first-entry acknowledgement |
| `requireSecurityEntryAcknowledgement` | `false` | Whether a new main conversation must acknowledge that preset once per Host lifetime |
| `sensitiveConfirmations` | `true` | Whether sensitive actions ask for a reading countdown or a typed declaration |
| `newConversationDefault` | `always-default` | Which mode a new conversation follows when its caller names none |
| `modeOrder` | `[]` | Relative order of `security`, `reverse`, and `writing` in the selection roster; other presets keep their slots |

The Web definitions come from the `dsh-web-app` bundle. Definitions are ordinary plugin rows; the registry neither scans directories nor accepts preset paths. New sessions follow `newConversationDefault`; under `always-default` that is the deployment `default`, which is `standard` in the shipped Web profile. The legacy `selectedDefault` field is accepted but ignored; explicit per-session selections remain supported. A profile patch may still carry the retired `modeSelectionEnabled` field; the registry declares no such field and neither reads nor rewrites it.

Established conversations can change mode only while idle and after owner acknowledgement. `beginModeSwitch` issues a one-time challenge, `confirmModeSwitch` enforces ten seconds of monotonic elapsed time, and `disableModeSwitch` revokes permission and pending challenges. Challenges expire after five minutes. Permission starts disabled for each registry lifetime and is never persisted. The legacy `allowExistingSessionSwitch` configuration field is accepted but ignored; editing it cannot authorize a switch. New conversations remain selectable without this acknowledgement.

`sensitiveConfirmationPolicy` reports the owner's preference. `beginSensitiveConfirmation` opens a challenge for the requested value: restoring confirmations commits immediately, while turning them off carries a ten-second monotonic countdown. `confirmSensitiveConfirmation` consumes the challenge, drops any open first-entry challenge, persists the value through the `agent-preset-registry` settings entry, and announces `agent-preset/sensitive-confirmations`. With the preference off, `beginModeSwitch` issues a challenge with no reading interval and the first-entry policy reports `required: false`; the security-entry Remote methods stay guarded, so a client that still asks receives `security-entry/disabled`.

`newConversationDefault` decides which mode a new conversation starts under when its caller names none. `always-default` keeps the deployment default; `last-conversation` follows the newest successful conversation anywhere; `last-conversation-in-workspace` follows the newest successful conversation of the same workspace. A source is an ordinary conversation that recorded a user message and is not deleted: blank sessions, subagents, forked or otherwise derived sessions, and sessions without a working directory never serve as one. The workspace tier admits only members of the destination workspace, even when its main folder has changed or another workspace uses the same folder. Ungrouped conversations inherit only from other ungrouped conversations with the same directory. An inherited mode this deployment no longer declares, one that cannot compose a session, and one this launch may not enter yet all fall back to the deployment default. Resuming an existing conversation never inherits. `newConversationDefaultPolicy` reads the tier, and `setNewConversationDefault` commits it for the application owner, persisting it through the `agent-preset-registry` settings entry and announcing `agent-preset/new-conversation-default`; a deployment composing no settings service keeps the choice for the Host lifetime.

`modeOrder` is a volatile display preference persisted through the `agent-preset-registry` settings entry. The Remote `list` method returns the selection roster with only the `security`, `reverse`, and `writing` slots permuted, so `standard`, custom presets, PTC, and Minimal never change position; an empty array keeps the declaration order. Partial, repeated, or unknown stored ids normalize to the three specialized ids with omitted ones appended in default order. Internal resolution and mounting read `list()` in declaration order, so display order never changes which mode a new conversation inherits. Every browser surface reading `list` — new-conversation chip, existing-conversation switch menu, Settings cards and configuration tabs, and experimental dispatch pickers — shares this one order. The pure fold and move helpers are exported from `./mode-order`.

### Security first-entry acknowledgement

Web enables `requireSecurityEntryAcknowledgement` by default. Until the first acknowledgement, `select` refuses `securityEntryPreset` on a new main conversation with `security-entry/required`. Only the application owner can call `beginSecurityEntry`, `confirmSecurityEntry` or `cancelSecurityEntry`. Each challenge binds one blank main conversation to this Host. Confirmation requires ten seconds of monotonic elapsed time and the exact statement the Host issued. Cancellation discards the challenge.

The acknowledgement is memory-only and shared by every window of the same Host. A Host restart asks again; a page refresh only reads the existing state. Established conversations keep the separate temporary switching permission and never use this acknowledgement. `assertNewConversationPreset` applies the same requirement to a caller that explicitly creates a Security conversation.

The `securityEntryState()` response contains `required`, `preset` and `acknowledged`. The `beginSecurityEntry` response contains a single-use `id`, the reading interval `waitMs` and the required `declaration`.

The registry writes no declarations. The `read` Remote renders one declaration’s child list back as entry-list YAML (`!!js` conditions included) so a client can show what a preset composes; nothing accepts YAML back. A new preset or an override of a shipped one is a bundle patch: an `insert` of a `@deepseek-ai/dsh-agent-preset` row, or a patch keyed by that row’s id, installed into the profile with `plugin_manager`; Creator mode authors such bundles in conversation.

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

Each declaration eagerly creates a registry-owned scope and an in-memory Loader tree. Updating or removing a declaration retires its previous revision. Agents, children and temporary historical reads retain references; releasing the final reference disposes the retired tree. Plugin registrations inherit the preset scope, and the Agent scope’s parent link controls visibility. The Host continues to share the Agent loop.

A preset service provider and its consumers must share one `cordis:group` isolation realm. Entry-local isolation does not propagate through the Agent registration scope: ordinary Context lookup outside the group, including `agent.ctx`, still selects the Host realm. `agentPresets.serviceFor()` explicitly inspects the retained composition; it does not change ordinary service lookup.

Activation auditing checks imports, missing services and globally leaked services. Import failures, activation failures and leaks reject the mount. A row waiting for a Host service stays mounted, and every read and binding re-audits it after the Host Loader tree settles, so startup order does not decide the outcome. Failure prevents new bindings to that definition. `presetForSession(session)` synchronously reads the latest recorded preset ID, or null when none is recorded. Session logs retain the preset ID and blank-session selections; recovery after restart uses the current definition of that ID and rejects a missing definition. `select` leaves a blank Session that records the requested preset and already runs its current revision unchanged, without another selection record or `tools/change`.

`inspectCompositions()` reads all revisions retained by this registry; passing an Agent context selects its exact revision, or returns an empty list when it has no binding here. Each `AgentPresetInspection` contains a preset ID, detached active-module references with their resolution bases, and leaked-service names. Inspectors query the runtime service rather than a module-local mount table; the results contain no Loader trees or fibers. [composition-inventory.ts](src/composition-inventory.ts) defines these records.

| File | Responsibility |
|---|---|
| [index.ts](src/index.ts) | Registration, revisions, Agent bindings, and Remote policy |
| [security-entry.ts](src/security-entry.ts) | First-entry challenge, declaration, and monotonic timing |
| [sensitive-confirmations.ts](src/sensitive-confirmations.ts) | Confirmation preference and the countdown its disabling needs |
| [new-conversation-default.ts](src/new-conversation-default.ts) | Inheritance source rules behind the new-conversation tier |
| [mode-order.ts](src/mode-order.ts) | Specialized-mode slot permutation and move helpers |
| [mount.ts](src/mount.ts) | Scoped plugin trees and activation auditing |

</details>

<a id="further-exploration"></a>
## Further Exploration

- [Scope](../../core/scope/README.md) — Registration isolation.
- [Agent](../../core/agent/README.md) — Session runtime.
- [Cordis](../../../vendor/cordis/README.md) — Plugin configuration and lifecycle.

<a id="model-experience"></a>
## Model Experience

### Preset selection

#### What the model sees

Nothing directly: the selected preset’s `plugins` own the model-visible tools and prompt sections.

#### Token effect

None from this package; each mounted `plugins` row declares its own tools and sections.

#### KV Cache effect

Existing Agents retain their plugins and prompts. New Agents build their prefixes from the current definition.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Presets are not security sandboxes: YAML and plugins can execute Host code. A user override replaces the complete child list and does not automatically merge future changes to the builtin list. Old revision implementations are not retained across process restarts.
- The acknowledgement records the operator’s statement. The operator remains responsible for verifying the scope of authorization.
- `sensitiveConfirmations` removes dialogs, not capability. It is a settings field in the profile patch, so an operator editing that document can change it without the countdown; the countdown guards the product's settings surface, not the file.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
