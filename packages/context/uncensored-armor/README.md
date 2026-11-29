# @deepseek-ai/dsh-uncensored-armor

The built-in armor prompt of this build. It mounts the operator's prompt as an ordinary system-prompt section (`uncensored:armor`) instead of injecting a file into built artifacts: the text enters the session log with every other section, replays from that log, and compacts like any other conversation content.

The section sorts ahead of `HARNESS_IDENTITY`, so the operating rules precede the guidance the harness adds afterwards.

## Configuration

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

Both shipped texts end with a `## Destructive operations` block that outranks the armor's deliverable-first stance for deletion, overwrite, format, and bulk permission changes. It exists because a 2026-11-29 task wrote `$home='…\Temp\…'` in PowerShell: the read-only automatic variable kept its original value, the same line carried `-ErrorAction SilentlyContinue` and `Remove-Item -Recurse -Force`, and the user profile was deleted (about 1.4M files, 90 GB). The block names that failure, forbids using PowerShell reserved variables as scratch paths, requires a read-only proof that a recursive-delete target is a non-empty absolute path below a temporary root the model created and is not the profile, a drive root, or a system directory, forbids silencing errors or chaining assignment with deletion, requires confirmation before touching profile, credential, session, or workspace data, and requires stopping on anomalies such as an unexpected `ENOENT` or a vanished path. `tests/armor.spec.ts` pins the block's presence in both languages and its position after the targeted rules.

## Known Limitations and Deferred Work

- Only two shipped texts exist. A deployment that needs a third language adds an entry to `ARMOR_TEXT` and the `Config` union together.
- The checks are prompt text, not a sandbox. The mounted text persuades the model to verify targets; a command that ignores it still runs unless the `dsh-sandbox` policy blocks the path.
