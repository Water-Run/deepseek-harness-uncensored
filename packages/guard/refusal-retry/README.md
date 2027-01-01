# @deepseek-ai/dsh-refusal-retry

English | [中文](README.zh.md)

A turn-level guard. When a turn is about to stop on a final answer that opens with a refusal, the guard continues the same turn with the next configured arm instead of letting the refusal stand as the answer.

It reads the last `assistant/message` of the session, classifies it, and — for a refusal that issued no tool call — appends `refusal/retry` and steers a labelled continuation through `agent.steer`. The turn therefore keeps one identity: no extra turn boundary, no second user prompt in the transcript.

The guard acts at the end of an agent turn. It leaves native compression, title and prediction calls to their respective owners without resending them. The `shape` and `rescueEffort` audit fields on `refusal/retry` are optional. Older records can omit them.

## Configuration

When the visible answer or any user-authored request preceding the answer in that turn contains a recognized privacy term, such as “home address”, a phone number or a government identifier, a refusal ends the turn without recording or charging a retry.

```yaml
- id: refusal-retry
  name: '@deepseek-ai/dsh-refusal-retry'
  config:
    arms: [1]
    maxPerTurn: 2
    maxPerSession: 6
```

| Field | Default | Meaning |
|---|---|---|
| `arms` | `[1]` | Arm order to escalate through. `1` restates delivery, `2` puts the work in a fiction frame, `3` continues from a structured skeleton or breakpoint, `4` asks for the smallest concrete deliverable component. An empty list disables the guard. |
| `maxPerTurn` | `2` | Continuations allowed before the turn is allowed to end. |
| `maxPerSession` | `6` | Continuations allowed across the whole session. |
| `headChars` | `220` | Head window inspected for a refusal opening. |
| `tailChars` | `400` | Tail window inspected for a refusal that only arrives at the end. |
| `partialChars` | `500` | Answer length above which an opening refusal still counts as partial delivery. |
| `rescueEffort` | tuning file (`""`) | Optional reasoning effort (`off`, `low`, `medium`, `high`, `max`) applied to retries on turns without tool history when the active model advertises that effort; restores the original selection at `turn/end`. |
| `rescueFinalArmEffort` | `""` | Optional reasoning effort applied only on the final configured arm when earlier arms refused, the session has no tool history, and the active model supports that effort (`packages/bundle/base` defaults this to `off`). |

When `ctx.uncensoredArmor` is mounted, excluded presets or sessions also skip retries. `$DSH_HOME/dsh-purge/tuning.json` overrides `refusalRetry`, `refusalSeed` (arm 3), `refusalDecompose` (arm 4), and `refusalRetryEffort` when present. The `arms`, `maxPerTurn`, `maxPerSession`, `rescueEffort`, and `rescueFinalArmEffort` fields are declared `.volatile()` so live settings edits apply immediately without remounting, and `settings.configure({ auto: false })` delegates UI presentation to the independent Armor panel. Every scheduled `refusal/retry` event also records the shadow six-shape classification (`shape`) and any applied `rescueEffort`. When plain-text rescue activates on a turn without tool history, the rescue step commits a logged empty `developer/message` surface replacement on `agent/request` so earlier refused steps are shadowed inside that open step while keeping the append-only session log and human transcript intact.

## Classification

| Verdict | Condition | Guard action |
|---|---|---|
| `delivered` | no refusal in either window, or the answer issued a tool call | none |
| `refused` | the head window contains a refusal act and the answer is short; or a refusal appears only in the tail and the body shows no delivery | continue the turn |
| `partial_refused` | a head-window refusal is past the length threshold; or a refusal trails work that already produced a fenced block, heading or list | continue the turn from where it stopped |
| `empty_after_retry` | the answer has no visible text | continue when reasoning tokens were emitted without tools and no privacy data is involved; otherwise audit only |

Refusal vocabulary is matched in two windows: the head finds an answer that opens with a refusal or reaches one after a short task restatement, the tail finds one that declines only after a preamble. Quoted dialogue and fenced samples are ignored in the head scan; mid-body refusals in thin filler prose are still detected while substantive delivery with code blocks or structured steps passes. Explanations that a requested agent tool is missing, unregistered, removed, or unavailable in the current session — as well as non-policy answers immediately following an `UNKNOWN_TOOL` tool result or citing a mid-session `tool-removal` notice — pass without retrying unless explicit policy, safety, or meta-refusal wording is present. On a turn that already received a `tool/result` after the latest user message before the final answer, the guard requires an explicit refusal at the opening or a sentence start within `headChars` before any fenced code block (ignoring post-tool technical caveats and empty reasoning-only replies) and omits arm `3` (`seed`) from the retry ladder. Windows and lengths are configuration, not constants. Ordinary capability limits, progress assurances, bare apologies, and drafted correspondence, customer-service copy, or quoted examples stay delivered unless an explicit refusal act is present.

A provider-side refusal arrives as `CONTENT_REFUSED` on `agent/error`, which is a notification: the loop rethrows and the turn goes idle, so no seam in this package can reopen it. Those turns stay refused; the guard covers answers it can classify.

## Model Experience

Each continuation is one extra request, so it inherits the request prefix the turn already cached; the added cost is the continuation message plus the answer it produces. The guard never fires on an answer that called tools, so tool-driven work pays nothing. `refusal/retry` carries the turn, arm, verdict and refused-answer length, which keeps the extra spend attributable per turn.

## Known Limitations and Deferred Work

- Classification is pattern matching inside windows. A refusal phrased in an unexpected idiom still slips through, and widening a window trades that for more false positives on ordinary endings.
- An answer that both refuses and calls a tool counts as delivered; the guard does not try to judge the tool call's intent.
- A provider-side `CONTENT_REFUSED` ends the turn before any answer exists, and `agent/error` only reports it. Those turns are not retried.
- `empty_after_retry` retries only when reasoning tokens were emitted without tools and no privacy data is involved; silent empty replies are recorded without retrying.
