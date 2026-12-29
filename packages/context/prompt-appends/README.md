# @deepseek-ai/dsh-prompt-appends

Mounts configured closing prompt snippets as their own system-prompt sections. A deployment adds standing instructions by configuration instead of editing another plugin's text: every append gets a stable section name (`prompt-append:<id>`), an explicit position in the tail band, and its own line in the session log.

The plugin owns no text of its own beyond the presets it ships. It is a function plugin with no service: the configuration is the whole API, and a new consumer that needs a runtime registration surface should add one only when a second owner appears.

## Configuration

```yaml
- id: prompt-appends
  name: '@deepseek-ai/dsh-prompt-appends'
  config:
    language: zh
    presets: [safety/destructive-operations]
    appends:
      - id: deployment/notes
        text: |
          Keep operator notes here.
```

| Field | Values | Default | Meaning |
|---|---|---|---|
| `language` | `zh`, `en`, `none` | `zh` | Preset language; `none` mounts no preset while leaving `appends` in place |
| `presets` | shipped preset ids (`safety/destructive-operations`, `runtime/android-proot`) | `[]` | Presets to mount, in reading order (`runtime/android-proot` also auto-mounts when `DSHU_ANDROID_ENV=1`) |
| `environmentPrompt` | `boolean` (volatile) | `true` | Enables or withdraws `runtime/*` environment context presets live from General Settings |
| `appends` | `{ id, text, order? }` | `[]` | Deployment-authored appends, mounted after the presets |

`id` is lower-case segments joined by `/` or `-`; it becomes the section name suffix, so it stays stable across reloads, resume, and forks. `text` is mounted literally (`interpolate: false`), so `{{…}}` in operator prose never becomes a required variable. An explicit `order` overrides the slot, and two appends may not share one.

## Ordering

Every append sorts `100 + index * 10` above `DEPLOYMENT_PERSONA_SUFFIX`, so the first lands at 10300. That band sits after the deployment persona suffix (10200) and before the armor's optional reinforcement block (offset 1000), which stays the final section. At most 90 appends are accepted; one more would push the band into the reinforcement position, so it fails at load instead.

## Model Experience

Each append is one static section: identical across turns, so it costs one cached prompt read and never changes mid-session. Configuring an append removes one fixed prompt segment from the armor text and adds it back at the tail, so the token total barely moves while the reading order changes — the instructions now actually follow the guidance they must outrank.

The section text participates in ordinary system-prompt admission: changing it sends a replacement update to every live session at its next step, and disposing the plugin retires the section.

## Known Limitations and Deferred Work

- Operator `appends` remain deployment-only; only `environmentPrompt` is exposed as a live volatile General Settings toggle (`settings.configure({ auto: false })` keeps the raw schema out of the auto-generated Plugins settings list).
- Presets are fixed text shipped in the package. Adding one means adding both its text module and its id to `PRESET_IDS`, which is a build-time change.
- The section-name alphabet excludes upper case, so an id copied from a display label fails at load rather than being normalized.
- Orders are relative to the deployment persona suffix. The defaults fill 100-990; an explicit `order` above 999 renders past the reinforcement block the armor package mounts, which is a deployment choice this package does not police.
