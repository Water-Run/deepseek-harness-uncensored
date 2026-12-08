---
description: "Settings panels for the specialized modes: security and reverse-engineering case ledgers, the writing registry and its selection, and read-only sample inventory, all under the mode cards."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-mode-materials

English | [中文](README.zh.md)

## Summary

Use this package to manage the files the specialized modes keep, from Settings → Modes. It registers one panel per mode into `settings.mode.materials`, the slot the mode section renders below its cards, and reads and writes everything through the Host's `modeDossiers` Remote namespace. Only the panel that owns the current mode renders; the others stay mounted and render nothing, so switching modes never closes an open dialog or discards typed text.

Each panel can open the shared memory manager with its mode filter selected. New records inherit that mode; the workspace and sharing scope remain visible in the editor.

For a Security case note, **Save to memory** opens the shared editor with the note text and its case label. Review the text before saving. The draft starts in the case workspace and Security mode, with global sharing off. The saved memory is independent of the case file.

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

Mount the package in the browser roster beside `@deepseek-ai/dsh-api-mode-dossiers`. It requires the mode section's slot declaration (owned by `@deepseek-ai/dsh-client-ui-agent-preset`), the Workspace UI service for the workspace picker, and the Remote namespace.

The workspace bar shows the loaded directory path. Before a workspace is selected, it shows one selection hint and keeps workspace-dependent actions disabled.

| Panel | Mode | Content |
|---|---|---|
| `SecurityMaterials` | `security` | Case list, a new-case dialog, the open ledger with objective, targets, evidence, findings and notes, and the rendered report |
| `ReverseMaterials` | `reverse` | The same case workbench for `.reverse/`, the tool status this Host actually reaches, and a read-only sample inventory form |
| `WritingMaterials` | `writing` | `story/style` and `story/bible` materials, a reader and an editor for their Markdown, the selection writing requests receive, and adoption of unregistered documents |

The scope bar names the workspace the panels manage, its Host path, and the entry that opens the directory picker. With no workspace, or with a workspace whose directory disappeared, the panel states the condition instead of writing anywhere.

### Working with a case

The list names every ledger it could not read and says when a directory holds more cases than the listing cap returned. A new case name is checked before the request, so a name the Host would refuse cannot be submitted. Inside a finding, the evidence it relies on is picked from the evidence already recorded instead of typed as ids. The report dialog copies its Markdown, and after a conflict **Read again** reloads the stored case while the typed objective and any open record dialog stay as the user left them.

### Reading and editing a material

Each row opens its document in a reader that renders the Markdown or shows the source; the editor keeps the same switch over the text it edits, with source, preview and split views. A section header selects or clears every usable material of that section at once, and an empty section offers its own new-material action.

### Editing and conflicts

Every editor dialog captures the workspace it was opened from, so a later workspace change cannot route its save into another workspace. A save carries the version the document was opened at; when the file changed meanwhile, the dialog stays open with its text and reports the conflict, and overwriting on purpose takes a second, explicit action in the writing editor.

### Deleting

Deleting a case record removes that record from `case.json` and says so; samples and evidence files are untouched. Deleting a whole case asks first, names the directory, and removes only its `case.json`, so the samples, evidence files and notes kept beside it stay in the workspace. Deleting a writing record removes the registry entry and the selection, and the dialog states that the document under `story/` stays in the workspace.

<a id="understand-the-implementation"></a>
## Understand the implementation

`src/client/index.ts` owns the Remote calls, the inventory store, and the three registrations; `src/client/contract.ts` is the injected face the panels receive; `ModeMaterials.tsx` is the per-mode dispatcher; `CaseWorkbench.tsx`, `ReversePanel.tsx`, and `WritingPanel.tsx` are the panels; `ui.tsx` and `scope.tsx` are the shared modal and workspace pieces. Components never see `ctx`: they receive plain data, callbacks, and the bound inventory hook.

<a id="further-exploration"></a>
## Further Exploration

- [Mode dossier storage](../../api/mode-dossiers/README.md) — the Host service, file formats, and failure codes this surface renders.
- [Mode settings section](../ui-agent-preset/README.md) — the owner of the slot this package contributes to.

<a id="model-experience"></a>
## Model Experience

This package edits the files that the Host service uses. `@deepseek-ai/dsh-api-mode-dossiers` owns how selected writing materials reach a request. The memory service owns retrieval and Session logging for a case note the user saves.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

- The target-protection and proxy panels own their respective rules and connection settings.
- The Reverse panel uses bundled REA by default, persists revision-checked settings, and checks a temporary connection. Optional executable overrides are collapsed under Custom runtime. Tool search lists the checked catalog; optional engine paths remain distinct from actual analysis readiness.
- The inventory is reloaded on demand and after each save; there is no filesystem watcher, so a change made by another process appears after the next reload.
- The selection is a checkbox per material plus one control per section; there is no drag ordering, and the Host renders materials in registry order.

<a id="dev-note"></a>
## Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

Each panel is one list entry in `settings.mode.materials` and returns `null` for any other mode. That is what keeps a dialog's state alive across a mode switch: unmounting the entry would discard it. The owner passes `modeId`; the panel does not read the mode roster itself.

</details>
