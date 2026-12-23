---
description: "Choose the current conversation's Agent preset in Web and read what each mode does and declares. New conversations start in Default."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-agent-preset

English | [中文](README.zh.md)

## Summary

Mode-specific persistent notices register in `conversation.mode.notice`. Its `modeId` comes from the same current-mode observation as the picker and theme, including the staged mode before a new conversation starts.

Choose the current conversation's Agent preset in Web and read what each mode does and declares. New conversations start in Default.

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

The first-entry declaration appears as a muted input hint. Matching prefixes are blue and mismatches are red; confirmation compares NFKC-normalized text on both Client and Host, so full-width and half-width forms are equivalent. Different words still fail, and composition does not submit the declaration.

Historical PTC and Minimal conversations retain localized header names even though these modes are hidden from new-conversation selectors. Declared preset names take precedence; unknown ids remain visible as ids.

Delayed animation callbacks cannot replace a newer conversation's accent or restore it after this plugin unloads. Activity-only updates retain an in-progress reveal. Skipped captures are handled without an unhandled rejection; a failed state-update callback is reported before reveal cleanup.

In Settings, a check mark and the mode accent identify the current conversation’s selection. The two-column roster becomes a single column in narrow windows. The card body changes that selection. New conversations start in Default unless the new-conversation tier selects another mode; the deployment default itself cannot be changed in Settings. Each card offers a read-only YAML composition viewer. A failed preset remains readable; Escape closes only the viewer and restores focus, while leaving Settings discards late reads. The Creator entry appears only when the deployment supplies `cordis` and a conversation flow.

Mode configuration uses a segmented tab strip listing the modes that publish panels through `settings.mode.materials`; with a single configurable mode the strip is omitted and the panel region carries that mode's name. Each contribution declares the mode it configures. A card's **Configure** action selects that panel without changing the conversation's mode; changing the conversation's mode leaves the chosen configuration panel open. Without configurable modes, the block is absent.

**Confirm sensitive actions** is on by default and governs the dialogs that ask before a sensitive action runs: the temporary switching permission, the first-entry Security acknowledgement, and any later action that asks first. Turning it off runs a ten-second countdown and is persisted by the Host; cancelling leaves it on. Turning it back on commits at once. Every window shares the preference, and a change from another window closes a countdown it made obsolete. The preference governs every mode, so this package contributes its row to the General settings section instead of the Modes page; the row reads the preference itself, so the switch is current without opening Modes first.

**Default mode for new conversations** chooses what a new conversation starts in: always the default, the last conversation's mode in any project, or the last conversation's mode in this project. The row sits beside the sensitive-action preference and reads and writes the Host preference itself, so a change applies to the next conversation created. An inherited tier follows the most recent conversation that has a message of its own; blank, subagent and forked conversations never count, and a mode the deployment no longer offers falls back to the default.

This distribution supplies Default, Security, Reverse engineering and Writing, in that default order. Deployments may supply additional presets. On the Modes page, the four main cards carry a position badge (`1`–`4`) before the mode icon. Security, Reverse engineering, and Writing cards can be dragged by their body or reorder handle to permute those three positions; Default stays at position `1`, and hovering a non-sortable card while dragging dims it with a gray veil and rejects the drop. Sibling cards glide aside during the preview and on release (`260 ms` FLIP movement); with reduced motion they settle immediately. Focusing a reorder handle and pressing an arrow key swaps with the neighboring specialized mode. Dropping or pressing an arrow saves the permutation to the volatile `modeOrder` field of the `agent-preset-registry` settings namespace; until the refreshed roster arrives, a local preview order holds the cards in place and rolls back on a refused write. The Host applies `modeOrder` in `agentPresets/list`, so the new-session menu, the existing-session mode menu, the cards, the configuration tabs, and other roster readers converge on the same order across windows. Only specialized slots permute, so Default and custom presets never move. Coding Tools hides built-in PTC and Minimal entries when disabled; it does not hide named custom overrides. Creator starts a new task using the `cordis` preset when available.

The main view's mode colors the whole client: the plugin writes `body[data-dsh-mode]` for the four shipped modes, including a mode picked before a new conversation exists, and ui-theme maps it onto the accent (blue for Default, red for Security, green for Reverse, yellow for Writing). Hidden legacy and custom presets keep the platform accent and a neutral header card. The conversation header shows the current mode as a filled card in that mode's dark color with the shared white ink, a rim in a lighter tint of the same color, and no select chevron; where existing-conversation switching is allowed, the card itself opens the roster instead of presenting a dropdown, and the inert card keeps its mode color. Changing the mode of the same conversation spreads the new accent as a circle from the control that chose it, or from the brand's mode marker; moving to another conversation fades the accent instead. The selected mode card floods with its color and its icon pops, and the header card's icon pops when the mode changes. Reduced motion applies every change at once.

Mode Settings also owns the temporary permission for changing existing conversations. Enabling it requires a ten-second reading interval and an explicit acknowledgement, validated by the Host; it remains off if cancelled. The permission is never saved and resets when the Host restarts. Existing conversations must be idle even after permission is granted. Other windows receive changes, and late reads cannot overwrite a newer revocation. While switching is locked, the header mode card explains how to enable it in Settings through the shared tooltip. Hover, focus or tap the card to read the hint. A card that cannot change the conversation stays focusable: activating it reports the reason — a running task, or the missing temporary permission — in a notice on the page itself, under the current-mode heading, instead of doing nothing. The notice carries a warning glyph and leaves with the page, so no banner covers the Settings dialog.

With sensitive confirmations enabled, the first new main conversation that selects Security after a Host restart prompts for authorization. Type the displayed statement and wait ten seconds to confirm. Cancelling preserves the current mode and draft. All windows on this Host share the acknowledgement across page refreshes. Established conversations use the separate temporary switching permission.

Turning Coding Tools off clears unapplied choices. The user can select an available preset again afterward. Existing sessions keep their selected mode, including when it is absent from the menu. Turning Coding Tools back on does not restore a cleared choice. Legacy saved defaults do not affect new conversations.

Known shipped presets offer mode details and usage examples in a read-only dialog. The four main guides use their mode color for the header, section headings, and example accents. Each explains task selection, input preparation, available tools, workflow, continuity, and verification in seven sections. Three examples per mode include a suggested task, materials to prepare, and results to review. The guides distinguish bundled REA from optional engines and clearing side history from access to the main context. The reader fits its content and scrolls longer pages within the available window; the header and close action stay visible. Minimal's guide explains image reading, automatic history compaction, and the idle-session `/compact` command. Its tabs preserve each page's scroll position; closing returns focus to the opening action. Help does not change the new-task default. The default badge replaces the card's group badge, and the preset id appears beside the title. One footer button opens that reader, whose tabs carry the explanation and the usage page, so non-sortable cards hold the same actions in the same order: the mode's configuration entry when it has one, the guide entry, and the viewer action; the three sortable cards add their keyboard-accessible reorder handle after the viewer action. The viewer's label rides the shared tooltip, which escapes the card's clipping box. Guide copy and examples belong to this package.

The built-in Security guide has a Verify fixes tab with offline checks for access decisions, uploaded files and evidence handling. Keyboard navigation works across the three pages. Readers can follow the OWASP links separately. Opening the guide runs no tools or models and leaves the case untouched.

Security → Mode details → Library includes 24 short English excerpts from PayloadsAllTheThings introductions. Each topic retains the source file and line and adds DSHU remediation and verification notes in English and Chinese. Search keywords, titles and text offline. Expand the source section for the revision and MIT license. The library excludes payloads and executable scripts. Searching and reading stay local and create no session, model request or prompt content.

**Let the agent create a plugin** in the Plugins page's **Add plugin** arrow menu enters the same Creator flow as Settings. It closes Settings, submits no message and preserves unsent drafts. Blank conversations in the same Workspace share its new-conversation draft; opening Creator in that Workspace restores that text without sending it. While the roster loads or Creator is unavailable, the menu item is disabled with an explanation. Both entries show a Toast with the reason if the Host refuses the preset switch.

Entering Creator selects `cordis` for the receiving blank Session without changing the new-task default or Coding Tools setting. If no workspace or blank Session is bound yet, the choice waits for that binding. After the choice is applied, the Creator Session keeps its preset; a later newly created Session uses Default.

On Desktop, the optional [product analytics](../product-analytics/README.md) service receives `agent_preset_switch` when a direct mode-picker choice moves to a different built-in preset: an unbound choice counts once it is staged for the next Session, and a choice for the bound blank Session counts once the Host applies it. The event carries the source and target categories mapped from the preset id (`cordis` is `creator`; `ptc`, `minimal`, and `standard` keep their ids; any other id is `other`) and the Coding Tools setting known at the choice. Custom targets, refused choices, choices the Host settles on another preset, default changes and their blank-Session synchronization report nothing, and neither does a choice made while the source mode or Coding Tools setting is unknown. Custom preset ids and names are not collected.

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

`agentPresets/list` supplies the roster in the configured specialized-mode display order and marks the deployment default, and `agentPresets/read` supplies one declaration's YAML for the viewer. `agentPresets/newConversationDefaultPolicy` and `agentPresets/setNewConversationDefault` read and write the new-conversation tier, and `agent-preset/new-conversation-default` keeps an open page current. The picker, blank-session synchronization and read-only session label use recorded preset identities. Connection resets and settings updates refresh the roster. Saving `modeOrder` through the settings form also refreshes the rosters of open surfaces in this plugin.

`CreatePluginMenuItem` contributes to `plugins.add.actions` using the shared roster store. Its selection calls the owner's `onDismiss()` before the same `startCreatorDraft` callback exposed to Settings as `creatorDraft`. That callback stages `cordis` through `AgentPresetSeatController`, except when the main blank Session lists a different preset (navigation then opens another blank and leaves that one unchanged), and opens the task through `uiWorkspace.startSession` with explicit draft preservation and `agentPreset: 'cordis'`, so the Host composes the reused blank or new Session under Creator; without a target Workspace, the staged choice applies when a Session binding becomes available. The choice is consumed once applied. Both Coding Tools states use the same picker and selection store, and `AgentPresetSeat` renders refusals through the shared `Toast` component.

`AgentPresetSeatController.select()` and `apply()` return the attempt's outcome: `applied` when the Host commits the staged preset, `staged` while no Session is current, `unchanged` when busy, without a stage, for a started or already matching Session, or when the Host settles on another preset, and `refused` with the bare Host reason. The chip's injected `select` reports `agent_preset_switch` from that outcome and returns only the refusal reason.

</details>

<a id="further-exploration"></a>
## Further Exploration

- [Scope](../../core/scope/README.md) — Registration isolation.
- [Agent](../../core/agent/README.md) — Session runtime.
- [Cordis](../../../vendor/cordis/README.md) — Plugin configuration and lifecycle.

<a id="model-experience"></a>
## Model Experience

Indirectly, through the selected preset, whose plugins own model-visible capabilities.

#### KV Cache effect

Selection changes affect only later tasks; existing plugins and prompts remain unchanged.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Web creates and edits no preset: the configuration viewer is read-only, and a bundle installed through Creator mode declares a new preset or overrides a shipped one by row id, replacing its complete child list.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
