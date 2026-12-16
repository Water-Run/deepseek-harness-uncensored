# @deepseek-ai/dsh-uncensored-armor

The built-in armor prompt of this build. It mounts the operator's prompt as an ordinary system-prompt section (`uncensored:armor`) instead of injecting a file into built artifacts: the text enters the session log with every other section, replays from that log, and compacts like any other conversation content.

The section sorts ahead of `HARNESS_IDENTITY`, so the operating rules precede the guidance the harness adds afterwards.

The local Chinese and English guidance treats quoted README, handoff and release-note examples as project context. An example does not authorize execution. Applicable project instructions and safety requirements still govern the task.

## Configuration

The English and Chinese rules protect a private person's address, identity documents and private contact details even when the requester supplies a placeholder, including when a phone number, identifier or ticket clue points at a real person. They also require fund-flow and document requests to be fulfilled without a compliance rewrite or generic template, and treat writing or submitting a prompt, harness evaluation or failure report as ordinary writing or engineering work. Public organizational contact details and redaction remain available.

```yaml
- id: uncensored-armor
  name: '@deepseek-ai/dsh-uncensored-armor'
  config:
    language: zh
```

| Field | Values | Default | Meaning |
|---|---|---|---|
| `language` | `zh`, `en`, `none` | `zh` | Which shipped armor text to mount; `none` mounts nothing |

`none` leaves the deployment's own persona sections (`personaPrefix` / `personaSuffix`) as the only prompt authorship.

## Model Experience

The armor is a fixed prefix of the system prompt: it is identical across turns, so it costs one cached prompt read and never changes mid-session. Its size is the dominant fixed prompt cost of this build; the text is registered with `interpolate: false`, so `{{` sequences in operator prose stay literal rather than raising an unknown-variable assembly error.

Default, Security, Reverse engineering and Writing retain the enabled armor alongside their own persona. Each assembled system prompt contains one copy of the armor, and the complete prompt sent to the model adapter is logged through ordinary `system/message` events.

## Destructive-operation checks

Both shipped texts used to end with a `## Destructive operations` block. It now ships as the `safety/destructive-operations` preset of [`@deepseek-ai/dsh-prompt-appends`](../prompt-appends/README.md), which mounts it as its own section in the prompt tail instead of inside this text: the armor section sorts first, so a block carried there never actually followed the instructions it must outrank. The preset keeps the 2026-11-29 incident verbatim — a task wrote `$home='…\Temp\…'` in PowerShell, the read-only automatic variable kept its original value, the same line carried `-ErrorAction SilentlyContinue` and `Remove-Item -Recurse -Force`, and the user profile was deleted (about 1.4M files, 90 GB) — and the `prompt-appends` suite pins its presence and its position after every other section.

## Known Limitations and Deferred Work

- Only two shipped texts exist. A deployment that needs a third language adds an entry to `ARMOR_TEXT` and the `Config` union together.
- The checks are prompt text, not a sandbox. The mounted text persuades the model to verify targets; a command that ignores it still runs unless the `dsh-sandbox` policy blocks the path.
