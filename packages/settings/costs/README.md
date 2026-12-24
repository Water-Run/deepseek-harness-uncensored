---
description: "Live settings namespace for the cost panel: the selected preset, the placed widgets, and the time-bar sampling window."
kind: "package-reference"
---

# @deepseek-ai/dsh-costs

English | [中文](README.zh.md)

## Summary

Stores the cost panel's layout as live settings: the selected preset, the placed widgets in display order, and the time-bar selection every widget and the billing stream sample. The plugin registers no service and nothing model-facing; the browser half of the panel writes the namespace and reads it back.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Compose one row whose entry id is `costs`, because the entry id is the settings namespace the browser half reads and writes:

```yaml
- id: costs
  name: '@deepseek-ai/dsh-costs'
```

### What the namespace stores

| Field | Meaning |
|---|---|
| `preset` | Preset the layout follows; `custom` once the user edits the placement list. |
| `widgets` | Placed widgets in display order, each `{ id, size }`. |
| `range` | Time-bar selection `{ tier, start, end }`; `start` and `end` are whole percentages of the tier window. |

All three fields are live: a write through the settings namespace updates the running entry without remounting it, and the plugin keeps itself out of the automatic settings pages.

### Who owns the vocabulary

The Host stores `preset`, widget ids, sizes and tiers verbatim. The browser half owns their vocabulary and normalizes what it reads, so adding a widget or a preset needs no Host change and an unknown id never fails the entry.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Design concept

The plugin is a function plugin whose `Config` declares three volatile fields and nothing else. Volatile fields are what the settings service projects into an editable form, so the namespace exists exactly while the entry is active. `apply` resolves the settings service and registers the instance's page policy as `auto: false`, which keeps the namespace editable from the cost panel without generating a settings page for it.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `Config` interface and schema, `name`, and `apply` |
| [`src/types.ts`](src/types.ts) | Client-safe layout types: `CostLayout`, `CostWidgetPlacement`, `CostRangePreference` |

</details>

-----

<a id="model-experience"></a>
## Model Experience

None, as the namespace stores a browser panel's layout and registers nothing model-facing.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>


These limits define what the namespace deliberately does not decide. They are current package constraints, not a task backlog.

- **The Host validates shape, not meaning** — widget ids, sizes, preset ids and tiers are stored as strings, so an unknown value persists until the browser normalizes it.
- **One namespace for the whole panel** — the account report and a conversation's cost tab share one layout, so a per-conversation layout would need a second entry id.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
