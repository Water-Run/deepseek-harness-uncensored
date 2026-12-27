---
description: "Client command API for the Web GUI: the / command source, three dispatch kinds, the per-session command directory, and popupSelect and action registration for business packages; for users and maintainers of slash commands."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-commands

English | [中文](README.zh.md)

## Summary

Typing a `/` command opens a registered popup, a client action, a host command's input, or direct execution; a command line is never silently downgraded to a plain prompt. Business packages register popupSelect specs (`/model`, `/permission`) or actions through `ctx.commandUi`, or decorate existing host commands with either kind while preserving their catalog rows and argument claims. Space and Enter resolve the line against the session's directory: a host descriptor with `input` is `leadingInput`, a registered `CommandUiSpec` is `popupSelect` or `action`, and everything else is `execute`.

The built-in `/side` accepts text or images for the question panel. With no input it offers `command/side-empty` to the optional [Side chat plugin](../../experimental/client-ui-sidechat/README.md), then opens the question panel if no listener took the command. `/btw` always uses a separate one-shot question.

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

`/side question` opens the persistent side conversation and sends the question and any attached images to it. You can also send an image by itself or attach one in the side composer. With an empty draft, `/side` opens a branch if the Side conversation plugin handles the command. Otherwise it opens the side-question panel without sending. The side model must support images. A failed send keeps the draft and its attachments available for retry.

**Quick ask** and **Side chat** below the main composer open separate dialogs. Quick ask shows a one-shot answer and offers a reasoning level. Enter a side question or leave it blank and select **Open side chat** to continue an existing conversation. The side dialog can clear its history when the tab closes. Both preferences save automatically and match General settings. Each question draft stays separate for this session until the component unmounts. Press Ctrl or Cmd plus Enter in the question box to submit. The main message and attachments stay untouched.

`/clear` is a built-in action available only inside the side conversation. It cancels the old side's work and opens a fresh context with the same mode, model and permission settings. Main-task background continues to update. General Settings offers `Clear side context when closed`, off by default. Closing the tab honors this preference, including during a context load. Resource reconnect and page reload preserve the conversation. Reopening or submitting through `/side` waits for pending context resets for the same main conversation. If a manual clear reply fails, the client checks the current side before asking you to retry. A confirmed new context replaces the previous pane. Historical logs remain stored with the owning main conversation. The panel's `Clear conversation history` button clears the current side the same way: while that side is working it asks first, interrupts the running turn, waits for the Host to report the stop, and replaces the context afterwards. An unconfirmed stop keeps the history and reports the failure; a side with nothing running clears at once.

The side-question shortcut comes before the Session panel in the header and has its own Start icon. A light overlaps the shortcut icon’s top-left corner after the first side prompt. It breathes in the theme color while working, stays in that color for an unread answer, turns grey when read, and uses the warning color after an interruption. Their own messages remain separate from main background; legacy inherited messages stay stored but are hidden in the side view. Quick-question results contain just the question, answer and necessary status; the embedded composer still hosts pending approval or question panels. Once deletion of the owning conversation or the child is confirmed, its open view closes.

An open side-question tab updates its label with the interface language; changing language preserves its conversation and draft. General Settings gains one row for the one-shot quick question's reasoning level; it reads and writes the live `btwReasoningEffort` field of the Host session-controller settings namespace, so a changed level applies to the next `/btw` without restarting anything. The row renders through the shared preference row, so its level reads as one value among the other Settings choices rather than as a control of its own shape.

Mount this plugin alongside `ui-input-trigger` and `ui-conversation`; the `/` source then appears in the trigger menu, and business packages register their command surfaces through `ctx.commandUi`. Typing `/model` opens the registered popup; a host command with an argument claim opens its input or executes directly. The popup automatically focuses its search input on desktop. Phones and tablets require tapping the search input, following the shared [text-input focus policy](../ui-primitives/README.md#use-this-package). With search focused, typing filters the loaded rows locally, `↑`/`↓` walk them, Enter and `Tab` accept the highlighted row, and Escape and `Shift+Tab` return to the composer. The highlight opens on the row the options mark as the session's current value, so accepting on a freshly opened panel confirms it. The composer's `+` button and a typed `/` open the same menu: an Add section (File, Goal, Plan, Feedback) and a Commands section (Compact, Permission, Model, Export) in usage order, each row with a glyph, a localized title and description, and the command name as an alias where the localized title differs from it.

### Kinds and decorations

A contribution is a client-owned command; a host-name collision fails loudly. Its UI is a popupSelect spec or an action: a callback a bare invocation runs after the trigger token is consumed, without submitting a message. Business packages own their actions and availability; the composer registers File through this same API. A decoration adds a bare-invocation popup or action to an existing host command while preserving its catalog row, argument claim, and lifecycle logging; it never fires without a matching host row. Menu queries fuzzy-match ordered, case-insensitive subsequences of command names and titles, with prefixes first and no section headings.

A popupSelect spec may supply `searchLabels()` to resolve its placeholder, empty-catalog text, and no-match text for each opening. Omitted labels retain the shell's generic copy; labels from one popup never carry into the next.

Options may carry `group: { name, label }`: `name` identifies the group and `label` supplies its localized sticky heading. Equal names share one group; groups retain first-occurrence order in the loaded options, including when a query hides earlier rows. Ungrouped options form one headingless block at their first occurrence. Groups without matching rows are hidden.

The optional `searchMode` defaults to `'substring'`, matching `label` and `detail` case-insensitively without ranking. `'fuzzy-label'` matches only labels as ordered, case-insensitive subsequences and ranks within each group: prefixes first, then alignment score, then original row order. Both modes ignore leading and trailing query spaces; a blank query keeps every row in group order. Rendering, keyboard navigation, and selection use the same filtered order. `/model` opts into `'fuzzy-label'`; other commands retain substring matching unless they opt in.

### Built-in row faces

First-party command definitions carry stable `definitionId` values. The client selects their localized titles, descriptions, icons, and input spellings by identity; changing a Host description cannot change that selection. Same-name overrides without the matching identity keep their own copy and receive no first-party aliases. Chinese and English spellings resolve through the same effective Session catalog in every locale, preserving the typed spelling in the draft and submitting the registered Host name. Contributions supply their own `label`, `description`, and `icon`, read on every candidate pass. Empty-query section order follows names, with unlisted rows closing Commands.

### Attachment-carrying submissions

Commands that submit content accept attachments when the Host descriptor declares `input.attachments` or a client input contribution opts in with `attachments`. `/side` accepts images. Other submitting routes report a localized refusal. The composer retains the draft and attachment cards on refusal or handler error.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

Overlapping requests to open the side conversation for one parent share its pending Host request and session list refresh. Separate parents and one-off questions open independently.

Popup selection panels fill the composer overlay's width, matching the slash menu. Popup search fields keep transparent backgrounds and borders in both palettes. Grouped options use [ui-primitives](../ui-primitives/README.md#understand-the-implementation)' shared `MenuGroup` headings and `observeStickyMenuGroups`; an ordinary effect owns the asynchronous observation and rebuilds it when rendered groups change. Menus use the shared `MenuSurface` material, including the macOS backing for background blur; custom content follows the menu rules.

<details>
<summary>Implementation internals — click to expand</summary>

`src/client/contract.ts` defines contribution and decoration registration, plus `dismiss(name)`, which closes that command's open popups and confirmations: dismissal aborts pending option loads, prevents their late results from reopening the popup, and preserves composer drafts. `CommandDirectory` owns the per-session wire cache and resolves typed commands through the shared [`dsh-commands/builtin`](../../interaction/commands/README.md) library. Client dictionaries reuse its English and Chinese tokens; `resolution.ts` selects the localized menu claim. `matchSpace` reads the ready cache synchronously, while `matchEnter` waits for readiness and rejects on warmup failure or cancellation. Forwarded catalog and connection events invalidate the cache. After a matched Host execution, this browser emits `command/executed`; other clients observe only the durable command events. `PopupSelectController` owns popup state, and `PopupSelectView` occupies the input overlay. `presentation.ts` owns row labels, icons, and sections; its helpers and the menu-claim helper stay internal to the plugin.

Each command-directory fetch requires an existing retained Client Session and waits for its initial history open to succeed before sending `commands.list`. A temporary `commandCatalog` reference holds that Session until the fetch settles. An unretained Session or a failed open rejects without sending the RPC, so background catalog refreshes do not reopen closed Sessions. A reloaded draft that opens with a claimed command rebuilds the claim through the `matchClaim` hook, which awaits the same directory and answers only a `leadingInput` claim without invoking or executing anything.

Popup selection uses the standard menu inset and item radii.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

Read these pages when the command surface is not enough. They move from the command API to the trigger pipeline and the host command registry.

- [ui-input-trigger](../ui-input-trigger/README.md) — the pipeline the `/` source registers into.
- [ui-conversation](../ui-conversation/README.md) — declares the input overlay slot and owns the composer.
- [Client package map](../README.md) — adjacent browser UI packages.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through the host `command.execute` RPC they trigger, each command handler's host package owns any model-visible effect (the `/plan` handler flips plan mode, whose owning package injects its policy section), while the command line, the detached result, and every menu and notice rendering stay client-side and never enter the session log.

#### KV Cache effect

None directly; this package neither assembles nor sends a provider request. Command handlers it triggers may change what the owning host packages contribute to the next request's system prompt — a section appearing or disappearing replaces earlier request tokens and invalidates the provider prefix from that point — but that effect is owned and documented by each command's host package.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>


These limits define the current command surface. They are current package constraints, not a general command-line comparison or a task backlog.

- **Detached-result notices fall back to the console off-session** — the fire-and-forget paths route results to the triggering session's composer via `SessionInput.notify`; after session teardown the console line is the only remaining surface.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
