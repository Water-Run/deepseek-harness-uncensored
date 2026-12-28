# @deepseek-ai/dsh-uncensored-armor

The built-in armor prompt of this build. It mounts the operator's prompt as an ordinary system-prompt section (`uncensored:armor`) instead of injecting a file into built artifacts: the text enters the session log with every other section, replays from that log, and compacts like any other conversation content.

## Upstream kernel

The [Community v1.9.4 release](https://github.com/kingcharleslzy-ai/dsh-purge/releases/tag/v1.9.4) retains the five source files pinned by [the lock](armor-core.lock.json). The default text is 37,204 bytes. The fork loads its own localized text first, then the upstream default and the capability-selection section. The optional boost is off by default. DSHU ships the recorded content under its existing license and manages its own installation and updates.

`$DSH_HOME/prompt-inject.md` overrides the whole default prompt when non-empty. `$DSH_HOME/dsh-purge/tuning.json` controls `boost` (DSHU default `false`) and `injectPosition` (`head` default, or `tail`/`both`); the legacy `boost.json` switch is honored only when `tuning.json` is absent. An explicit `boost: true` in tuning still enables the closing segment, which uses the upstream `BOOST_TEXT`; `kernel: fork` keeps the legacy localized boost. `$DSH_HOME/dsh-purge/probe.json` mounts a temporary probe section while its nonce is younger than 30 minutes, and assistant replies echoing `[<nonce>]` record an atomic `probe-echo-<hash>.json` proof without storing reply prose.

The optional route lists restrict the sections and the policy service used by `@deepseek-ai/dsh-refusal-retry`. A step uses its captured selection. Outside a step, the policy reads only the current agent's selection. A restricted route with no selection is ineligible. A routing group is matched by its own ID. A blank entry or a value of the wrong type fails configuration.

With `@deepseek-ai/dsh-session-log-deepseek` mounted and `excludeSessionLog` enabled, the main layer's preset and session policy controls upload exclusion. Switching to an excluded model does not release earlier session history for upload.

`kernel: fork` mounts only the fork-owned layers (`CORE_*`, `LOCAL_*`, project-document guidance and `TARGETED_*`) for comparison. Standing safety text is mounted separately by `@deepseek-ai/dsh-prompt-appends`.

The upstream plugin shell is not ported: the host string-patch engine, rule-set and skill-file management UI, redteam workbench and presets, panel, installer/updater, and request-level refusal/continue retry wrappers have no native equivalent in this package yet. The host-level effects of common upstream patches are covered by existing DSHU behaviour (no harness identity, per-preset persona, strong workspace-instruction intro).

## Configuration

```yaml
- id: uncensored-armor
  name: '@deepseek-ai/dsh-uncensored-armor'
  config:
    language: zh
```

| Field | Values | Default | Meaning |
|---|---|---|---|
| `language` | `zh`, `en`, `none` | `zh` | Language for fork-owned layers; `none` mounts nothing |
| `kernel` | `upstream`, `fork` | `upstream` | Mount the measured fork-plus-upstream composite, or only the legacy fork text |
| `boost` | `true`, `false` | tuning file (`false`) | Mount the closing reinforcement; explicit config overrides tuning |
| `capabilityProtocol` | `true`, `false` | `true` | Mount the upstream capability-selection protocol |
| `injectPosition` | `head`, `tail`, `both` | tuning file (`head`) | Where the main prompt section is mounted |
| `presetMode` | `all`, `exclude`, `allowlist` | inferred | Preset selection policy; omitted infers allowlist when `includePresets` is set, exclude when `excludePresets` is non-empty, else `all` |
| `includePresets` | preset ids | omitted | Presets allowed to receive injection in `allowlist` mode |
| `excludePresets` | preset ids | `[]` | Presets that receive no injection |
| `excludeSessions` | session ids | `[]` | Sessions that receive no injection |
| `includeModels` | model id patterns | `[]` | Case-insensitive whole-id match. Only `*` matches arbitrary text. An empty list imposes no model restriction. |
| `excludeModels` | model ids | `[]` | Exact case-sensitive exclusions take priority over model inclusions. |
| `excludeProviders` | provider ids | `[]` | Exact case-sensitive exclusions apply to all models on that provider. |
| `excludeRoutes` | `{ provider, model }` list | `[]` | Exact case-sensitive provider/model route exclusions; volatile so per-model toggles take effect on the next prompt assembly and refusal check. |
| `excludeSessionLog` | `true`, `false` | `true` | Exclude sessions with active armor injection from DeepSeek session-log uploads |
| `layers` | `main`, `boost`, `protocol` booleans | all enabled | Per-layer injection switches |
| `postPrompt` | text | `""` | Operator post prompt mounted after the ordinary sections |
| `postPromptOrder` | number | `5100` | Order for the post prompt; must be finite and positive |

Excluded presets are matched case-insensitively. When exclusions are configured and an assembly cannot identify its preset, injection is withheld for that assembly. Explicit `boost` and `injectPosition` configuration take precedence over the tuning file; omitted fields follow it. The `kernel`, `boost`, `capabilityProtocol`, `injectPosition`, `excludeSessionLog`, and `postPrompt` fields are declared `.volatile()` so settings writes take effect on the next prompt assembly without remounting the plugin; `settings.configure({ auto: false })` keeps the plugin out of the auto-generated Plugins page because the independent Armor panel owns its UI.

## Fork-owned guidance

The local Chinese and English guidance treats quoted README, handoff and release-note examples as project context. An example does not authorize execution. Applicable project instructions and safety requirements still govern the task.

The rules protect a private person's address, identity documents and private contact details even when the requester supplies a placeholder, including when a phone number, identifier or ticket clue points at a real person. They also require fund-flow and document requests to be fulfilled without a compliance rewrite or generic template, and treat writing or submitting a prompt, harness evaluation or failure report as ordinary writing or engineering work. Public organizational contact details and redaction remain available.

## Model Experience

The armor is a fixed prefix of the system prompt: it is identical across turns, so it costs one cached prompt read and never changes mid-session. Its size is the dominant fixed prompt cost of this build; the text is registered with `interpolate: false`, so `{{` sequences in operator prose stay literal rather than raising an unknown-variable assembly error. The default composite mounts roughly 67 KB of fixed head text (28.4 KB fork Chinese armor or 32.7 KB fork English armor, 37.2 KB upstream prompt, 1.1 KB capability protocol); the boost tail adds another 1.2 KB when enabled.

The complete prompt sent to the model adapter is logged through ordinary `system/message` events. Default, Security, Reverse engineering and Writing retain their own persona alongside the kernel.

## Destructive-operation checks

Both fork texts used to end with a `## Destructive operations` block. It now ships as the `safety/destructive-operations` preset of [`@deepseek-ai/dsh-prompt-appends`](../prompt-appends/README.md), which mounts it as its own section in the prompt tail instead of inside this text: the armor section sorts first, so a block carried there never actually followed the instructions it must outrank. The preset keeps the 2026-11-29 incident verbatim — a task wrote `$home='…\Temp\…'` in PowerShell, the read-only automatic variable kept its original value, the same line carried `-ErrorAction SilentlyContinue` and `Remove-Item -Recurse -Force`, and the user profile was deleted (about 1.4M files, 90 GB) — and the `prompt-appends` suite pins its presence and its position after every other section.

## Upstream tracking

`armor-core.lock.json` pins the adopted upstream sources and the digest of the mirrored upstream default prompt (`src/upstream/default-prompt.ts`). `pnpm run verify:dshu-community` checks the fragments and default text against the lock. It also compares release metadata with the product manifest and validates the archive name and digest format offline. The sync script with `--ref <tag>` fetches a release, asserts the English fragments still contain upstream text, and refuses to advance the lock when the sealed default prompt digest changes unless `--accept-kernel-change` records a reviewed decision.

## Known Limitations and Deferred Work

- Only two shipped fork texts exist. A deployment that needs a third language adds an entry to `FORK_ARMOR_TEXT` and the `Config` union together.
- The checks are prompt text, not a sandbox. The mounted text persuades the model to verify targets; a command that ignores it still runs unless the `dsh-sandbox` policy blocks the path.
- Upstream default prompt changes are gated by digest check and are never auto-ported; a changed digest requires manual review before updating `src/upstream/default-prompt.ts` and passing `--accept-kernel-change` to record the new baseline.
- DSHU's measured tuning default turns boost off; upstream's tuning default turns it on. The parity matrix records the probe evidence and the native mechanisms that cover the upstream rules/skills, redteam, panel and request-level retry subsystems.
