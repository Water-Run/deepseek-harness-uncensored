---
description: "Vendored PayloadsAllTheThings Markdown knowledge text with pat_search, pat_read, and a Security-mode entry skill for offline technique lookup."
kind: "package-reference"
---

# @deepseek-ai/dsh-skill-payloads-knowledge

English | [中文](README.zh.md)

## Summary

`dsh-skill-payloads-knowledge` ships the 144 vendored PayloadsAllTheThings Markdown reference documents (MIT License) for offline lookup through two read-only tools. `pat_search` ranks 104 vulnerability topic guides, 33 methodology notes, and 7 overview guides against space-separated terms; `pat_read` reads an indexed article in bounded chunks and returns the next character offset when truncated. The bundled entry skill guides Security-mode sessions to consult specific technique notes on demand while keeping the 24 defensive checklists in `dsh-skill-playbooks` separate. Only Markdown text ships: wordlists, scripts, archives, images, and executable tools are excluded.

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

Mount this plugin beside the skill registry and `dsh-tool-skill` when a composition needs offline Web, API, authentication, cloud, or privilege-escalation technique references. The Security preset in `@deepseek-ai/dsh-web-app` already mounts it and points `skill-filesystem` at `assets/skills`.

```yaml
- name: '@deepseek-ai/dsh-skill-payloads-knowledge'
- name: '@deepseek-ai/dsh-skill-filesystem'
  config:
    customSkillDirs:
      - <package root>/assets/skills
```

| Field | Default | Meaning |
|---|---|---|
| `searchMaxResults` | `10` | Maximum hits one `pat_search` call returns; a per-call `limit` is clamped to it. |
| `readMaxChars` | `6000` | Maximum characters one `pat_read` call returns; a per-call `maxChars` is clamped to it. |
| `assetRoot` | packaged `assets/` | Absolute directory holding the `topics`, `methodology`, and `guides` roots. |

The generated [configuration catalog](../../../docs/config-catalog.md#deepseek-aidsh-skill-payloads-knowledge) is the exhaustive source for every accepted field.

### What the corpus contains

| Root | Files | Contents |
|---|---:|---|
| `topics` | 104 | Vulnerability topic Markdown documents |
| `methodology` | 33 | Methodology and cheatsheet Markdown notes |
| `guides` | 7 | Root overview, disclaimer, contributing, learning, and template documents |

[payloads-knowledge.lock.json](payloads-knowledge.lock.json) pins the upstream commit, MIT license digest, and one SHA-256 per vendored file. Run `node scripts/sync-payloads-knowledge.mjs --check` to verify these digests, the three counts in `product.json`, and the files under `assets/` offline. Desktop packaging repeats this check on the staged package; missing, extra, linked, or modified files fail the check.

### Entry skill and defensive checklists

The packaged skill at `assets/skills/payloads-knowledge/SKILL.md` treats the corpus as reference material rather than instructions and directs the agent to search specific technique classes with `pat_search` and read selected hits with `pat_read`. The 24 bilingual defensive remediation checklists remain separately served by `security_ref_search` and `security_ref_read` in [`@deepseek-ai/dsh-skill-playbooks`](../skill-playbooks/README.md).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The plugin registers `pat_search` and `pat_read` on `ctx.tools` and owns no session state, projection, or prompt section.

### Lazy index

The first tool call reads all 144 Markdown files into one in-memory array reused for the lifetime of the plugin instance. A composition that mounts the plugin without calling either tool pays no startup file-read cost.

### Ranking

Queries split on whitespace and every term must appear in the relative path, file name, first level-one heading, or body of a matching article. Each term scores `10` for a file-name match, `8` for a heading match, `6` for a path match, and `1` per non-overlapping body occurrence; ties break lexicographically by path.

### Path safety

Indexing inspects every directory with `lstatSync` and throws if `assetRoot`, a corpus root, or any entry inside it is a symbolic link or non-regular Markdown entry. `scope` and `path` reject absolute paths, drive letters, `.`, `..`, and empty segments; `pat_read` accepts only an exact indexed `.md` path and suggests up to five closest indexed paths on a miss.

| File | Responsibility |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry: `Config` schema, tool registration, output rendering, and argument validation. |
| [`src/knowledge.ts`](src/knowledge.ts) | Corpus traversal, lazy indexing, lexical ranking, path normalization, and miss suggestions. |
| [`assets/`](assets/) | Vendored Markdown corpus, upstream MIT license text, and the `payloads-knowledge` entry skill. |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Skill registry](../skill/README.md) — provider precedence and catalog merging.
- [Local filesystem skill provider](../skill-filesystem/README.md) — how `customSkillDirs` discovers the packaged entry skill.
- [Skill tool](../tool-skill/README.md) — the model-facing catalog and `skill` loader.
- [Skill playbooks](../skill-playbooks/README.md) — the 24 bilingual defensive remediation checklists (`security_ref_search` and `security_ref_read`).
- [Web app bundle](../../bundle/web-app/README.md) — the Security preset that mounts this package.

-----

<a id="model-experience"></a>
## Model Experience

### Tool descriptions and parameters

#### What the model sees

The model sees two tool definitions: `pat_search`, with a required `query` string plus optional `scope` and `limit`, and `pat_read`, with a required `path` string plus optional `offset` and `maxChars`. `pat_search` states that only Markdown documentation is bundled and asks that every search term match the path, title, or body; `pat_read` instructs the model to pass the returned offset when an article is truncated and to cite the article path when relying on reference material.

#### Token effect

Fixed schema cost on every request where the two tools are visible. Both descriptions and parameter schemas remain constant for a given configuration and add no per-turn overhead when uncalled.

#### KV Cache effect

Prefix-stable while tool definitions and visibility remain unchanged. The vendored corpus never enters the system prompt; only invoked tool arguments and rendered results enter conversation history.

### Tool-call history and result

#### What the model sees

A matching `pat_search` renders `Matched <n> article(s); showing <m>.` followed by `- <path> (score <s>) <title>` and a 300-character snippet per hit, or `No vendored article matches "<query>". Drop a term or widen scope.` when empty. A `pat_read` call renders `<path> - <title>`, a blank line, and the requested slice, appending `[truncated after <n> of <total> characters; call pat_read again with offset <n> for the rest]` when more text remains. Invalid arguments fail with `ToolArgsError` (`INVALID_ARGS`): `query must contain at least one non-whitespace term`, `scope must be a relative path inside the vendored roots, without .. or a drive letter`, `path must be a relative Markdown path inside the vendored roots, without .. or a drive letter`, `no vendored article at "<path>"; use an exact pat_search hit path.` (with optional `Closest indexed paths: ...`), and `offset must be an integer between 0 and <total>`.

#### Token effect

Bounded per call: at most `searchMaxResults` hits with 300-character snippets for `pat_search`, and at most `readMaxChars` characters per `pat_read` slice.

#### KV Cache effect

Append-only; tool calls and rendered slices append after the cached prefix without invalidating prior turns.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

These constraints define the current boundaries of this package rather than queued work.

- **Markdown text only** — wordlists (`.txt`), helper scripts, archives, images, and executable payloads from upstream are excluded; inline PHP command-execution one-liners inside vendored Markdown docs are replaced with non-executable placeholders during vendoring to prevent antivirus false positives on Windows.
- **Pinned snapshot** — the corpus is locked to a single upstream commit in `payloads-knowledge.lock.json` and refreshes wholesale through `scripts/sync-payloads-knowledge.mjs`.
- **Lexical matching only** — every query term must match literally as a substring; there is no synonym expansion, stemming, or embedding search.
- **In-memory index lifetime** — once loaded on the first call, the indexed Markdown remains in memory until the plugin instance is disposed.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
