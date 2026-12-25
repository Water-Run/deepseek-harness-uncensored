---
description: "Mode-gated mandates that make the model check a mode's tool and knowledge surfaces item by item before it answers."
kind: "package-reference"
---

# @deepseek-ai/dsh-mode-tool-mandate

English | [中文](README.zh.md)

## Summary

Use this package when a mode should stop answering from memory and check its own surfaces first. It mounts three optional system-prompt sections: a REA workbench mandate and a Seep knowledge mandate for the reverse preset, and a PayloadsAllTheThings mandate for the security preset. Every switch defaults to off, so a deployment that never turns one on keeps the prompt it already had. Each mandate names the items the model must judge one by one before it answers, requires it to use every item that applies, and requires it to name the items it ruled out when none applies.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## Use this package

Mount the plugin as a root-level profile row. That row's id is the settings namespace the mode settings pages write through, so the row stays in the profile patch instead of a preset's plugin list, where no settings form could address it.

```yaml
- id: mode-tool-mandate
  name: '@deepseek-ai/dsh-mode-tool-mandate'
  config:
    reaTools: false
    seepKnowledge: false
    payloadsKnowledge: false
```

| Field | Default | Meaning |
|---|---|---|
| `reaTools` | `false` | Reverse mode: judge every REA workbench item before answering |
| `seepKnowledge` | `false` | Reverse mode: judge `kb_search` and `kb_read` before answering |
| `payloadsKnowledge` | `false` | Security mode: judge `pat_search` and `pat_read` before answering |

Every field is volatile, so a settings write reaches the next assembly without remounting the plugin. A mandate mounts only for the preset that owns its surface, and an assembly whose preset cannot be determined mounts nothing.

<a id="understand-the-implementation"></a>
## Understand the implementation

The plugin registers three sections `200`, `210`, and `220` above `DEPLOYMENT_PERSONA_SUFFIX`, each with `interpolate: false`. A section's text function reads its switch live and resolves the assembly's preset from the agent preset registry, falling back to the session header; when the switch is off or the preset does not match, it returns an empty string and the section contributes nothing to the rendered prompt.

The plugin publishes no Context service, and it opts out of the automatic settings page because the mode settings panels render the switches themselves.

<a id="model-experience"></a>
## Model Experience

### Mode-gated system prompt sections

#### What the model sees

Each enabled mandate is one literal section in the tail band, after the deployment persona and before any closing reinforcement. The three texts are:

##### Reverse REA mandate

```markdown
Mandatory REA check. Before you answer, walk the REA workbench item by item and decide whether each item applies to this request.
The items are `rea_tools` with `open_binary`, strings, procedure and cross-reference inspection, and `rea_tools` with `query` for the rest of the catalog.
If a single item applies, call it before you state any conclusion; hand-reading bytes, shelling out to a disassembler, or describing what a tool would do never counts as using it.
Only when you have checked every item and none of them applies may you answer without REA, and then name the items you ruled out and why.
```

##### Reverse Seep knowledge mandate

```markdown
Mandatory Seep knowledge check. Before you answer, walk the vendored Seep reverse-engineering knowledge base item by item and decide whether each item applies to this request.
The items are `kb_search` with the specific technical terms of this task, `kb_read` on the most relevant hit, and `kb_read` with `offset` when a hit is truncated.
If a single item applies, call it before you state any conclusion; answering from memory never counts as consulting the corpus.
Only when you have checked every item and none of them applies may you answer without the knowledge base, and then name the items you ruled out and why.
```

##### Security PayloadsAllTheThings mandate

```markdown
Mandatory PayloadsAllTheThings check. Before you answer, walk the vendored PayloadsAllTheThings knowledge base item by item and decide whether each item applies to this request.
The items are `pat_search` with the technique class of this task, `pat_read` on the most relevant hit, and `pat_read` with `offset` when a hit is truncated.
If a single item applies, call it before you state any conclusion; answering from memory never counts as consulting the corpus.
Only when you have checked every item and none of them applies may you answer without the knowledge base, and then name the items you ruled out and why.
```

#### Token effect

An enabled mandate adds its whole text to every assembly of its own mode, and a disabled one adds nothing, so a deployment with all three switches off keeps its exact token count.

#### KV Cache effect

A mandate's text is static for as long as its switch stays put, so it reads as part of the cached prompt prefix; flipping a switch sends an ordinary section update at the next step.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Preset gating reads the composed preset of the assembling agent and falls back to the session header, so an assembly that carries neither mounts nothing; that keeps a mandate out of an unrelated mode, and it also means a deployment that composes presets some other way gets no mandate.
- The mandate text is fixed in the package; a deployment that wants different wording needs its own section rather than a configuration field.
- The switches are profile-level: they apply to every session of the owning preset, with no per-session override.
