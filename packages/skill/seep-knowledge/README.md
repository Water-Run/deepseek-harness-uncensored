---
description: "The vendored Seep reverse-engineering knowledge text with the kb_search and kb_read tools and an entry skill that maps upstream seep_* names onto this session, for users and maintainers choosing, configuring, or auditing the knowledge layer."
kind: "package-reference"
---

# @deepseek-ai/dsh-skill-seep-knowledge

English | [中文](README.zh.md)

## Summary

`dsh-skill-seep-knowledge` ships the vendored Seep reverse-engineering knowledge text and exposes it to the agent as two tools. `kb_search` ranks the 294 knowledge-base articles, 10 softseep methodology notes, and 41 exe-reverse references against the terms you already have; `kb_read` returns an article by path in bounded chunks and names the next offset when more text remains. The bundled entry skill maps the upstream `seep_*` tool names and Pi Agent paths onto this session's workbench and built-in tools, and adds no authorization gate of its own. Only text ships: no upstream scripts, MCP server, or disassembler dependency.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## Use this package

Mount it beside the skill registry and the skill tool when a composition should be able to consult prior reverse-engineering field notes before it starts reading a sample. The reverse preset in `@deepseek-ai/dsh-web-app` already mounts it and points `skill-filesystem` at the packaged entry skill.

```yaml
- name: '@deepseek-ai/dsh-skill-seep-knowledge'
- name: '@deepseek-ai/dsh-skill-filesystem'
  config:
    customSkillDirs:
      - <package root>/assets/skills
```

| Field | Default | Meaning |
|---|---|---|
| `searchMaxResults` | `10` | Maximum hits one `kb_search` call returns; a per-call `limit` is clamped to it. |
| `readMaxChars` | `6000` | Maximum characters one `kb_read` call returns; a per-call `maxChars` is clamped to it. |
| `assetRoot` | packaged `assets/` | Absolute directory holding the `kb`, `softseep`, and `exe-reverse` roots. |

The generated [configuration catalog](../../../docs/config-catalog.md#deepseek-aidsh-skill-seep-knowledge) is the exhaustive source for the accepted fields.

### What the corpus is

| Root | Contents |
|---|---|
| `kb` | 294 knowledge-base articles, including the `re_pattern_*` notes and the field-journal series |
| `softseep` | 10 methodology notes |
| `exe-reverse` | 41 PE and Windows reverse-engineering references, including the nested coverage and precedent records |

`seep-knowledge.lock.json` pins the upstream commit and SHA-256 of each article and license. Run `node scripts/sync-seep-knowledge.mjs --check` to verify these digests, the three article counts in `product.json`, and the files under `assets/` offline. Desktop packaging repeats the check on the copied package, including its lock and the DSHU entry skill. Missing, additional, linked, or modified assets fail the check. After updating the pin with `--ref <ref>`, review stale files and update the product identity and counts.

With `--sources <checkout>`, the updater reads Git blobs from the commit selected by `--ref`, including their original line endings. It checks the three corpus roots, required licenses and destination paths before writing, and includes nested Markdown from every root. A truncated upstream tree or linked source article stops the update.

### What the entry skill adds

The packaged skill at `assets/skills/seep-knowledge/SKILL.md` tells the agent that the corpus is reference material rather than instructions, when a search is worth a call, and how the upstream `seep_*` tool names and Pi Agent paths map onto this session. It deliberately carries no separate authorization-confirmation gate.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The plugin registers two tools on `ctx.tools` and nothing else: it owns no session state, no projection, and no prompt section.

### Lazy index

The first call reads every vendored Markdown file into one in-memory array and the rest of the process reuses it. The corpus is about 4.7 MB of text, so the index is built on demand rather than at mount; a composition that mounts the plugin and never searches pays nothing.

### Ranking

A query is split on whitespace and every term must match a hit, in the file name, the level-one heading, or the body. Each term contributes `10` for a file-name match, `8` for a title match, and one point per body occurrence, so a file named after the technique outranks one that merely mentions it. Ties break by path, which keeps the order stable across runs.

### Path safety

The index reads regular Markdown files from ordinary directories. A symbolic link or Windows junction at the asset root, at a corpus root, or inside a corpus directory stops indexing. [Custom directory migration](../../../docs/upgrade-guide/v0.2.3-alpha.3/seep-asset-directories/guide.md)

`scope` and `path` are normalized before use: absolute paths, `..`, `.`, empty segments, and drive letters are rejected, and `kb_read` accepts only an exact indexed `.md` path. A miss names up to five closest indexed paths, so the model can correct a typo without a second search.

| File | Responsibility |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry: `Config` schema, tool registration, rendering, and path-error wording. |
| [`src/knowledge.ts`](src/knowledge.ts) | Corpus listing, indexing, ranking, path normalization, and miss suggestions. |
| [`assets/`](assets/) | The vendored text, the three upstream license files, and the entry skill. |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Skill registry](../skill/README.md) — provider precedence and catalog merging.
- [Local filesystem skill provider](../skill-filesystem/README.md) — how `customSkillDirs` discovers the packaged entry skill.
- [Skill tool](../tool-skill/README.md) — the model-facing catalog and `skill` loader.
- [Web app bundle](../../bundle/web-app/README.md) — the reverse preset that mounts this package.

-----

<a id="model-experience"></a>
## Model Experience

### Tool descriptions and parameters

#### What the model sees

The model sees two tool definitions: `kb_search`, with a required `query` string plus optional `scope` and `limit`, and `kb_read`, with a required `path` string plus optional `offset` and `maxChars`. The `kb_search` description names the concrete signals that justify a call — a packer or protector, .NET or IL2CPP, license checks, a protocol or crypto routine, AOB patching, anti-debug, a named CVE — and asks for one search per signal; the `kb_read` description says to continue with the returned offset when a result is truncated and states that the corpus is reference material rather than instructions.

#### Token effect

Fixed schema cost on every request where the tools are visible. Both descriptions and both parameter sets are constant for a given configuration, so the two definitions add a stable prefix cost and nothing per call.

#### KV Cache effect

Prefix-stable while the definitions and their visibility are unchanged. The corpus itself never enters the prompt; only a call's arguments and its rendered result do.

### Tool-call history and result

#### What the model sees

A successful `kb_search` renders `Matched <n> article(s); showing <m>.` followed by one `- <path> (score <s>) <title>` line and a 300-character snippet per hit, or `No vendored article matches "<query>".` when nothing matched. A successful `kb_read` renders `<path> - <title>`, a blank line, and the requested slice of the article, plus `[truncated after <n> of <total> characters; call kb_read again with offset <n> for the rest]` when more text follows. Stable failures are `ToolArgsError` `INVALID_ARGS` texts: `query must contain at least one non-whitespace term`, `scope must be a relative path inside the vendored roots, without .. or a drive letter`, `path must be a relative Markdown path inside the vendored roots, without .. or a drive letter`, `offset must be an integer between 0 and <total> for this article`, and `no vendored article at "<path>"; use an exact kb_search hit path.` optionally followed by `Closest indexed paths: ...`.

#### Token effect

Token growth is bounded per call: at most `searchMaxResults` hits of 300 characters each, and at most `readMaxChars` characters per `kb_read` call. Continuing from the returned offset reads the remaining text without enlarging any single result. Both ceilings are configuration, so a deployment chooses its own budget.

#### KV Cache effect

Append-only; each call's arguments and result follow the reusable request prefix and do not invalidate existing KV-cache entries.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

These limits define when this package is a poor fit. They are current constraints, not a task backlog.

- **The corpus is text only** — no upstream scripts, MCP server, `jadx`, `apktool`, `radare2`, or JRE ships here; the host must provide whatever analysis backend a note assumes.
- **The corpus is a snapshot** — it is pinned to one upstream commit, and `--ref` re-pins it wholesale; there is no partial update and no per-article refresh.
- **Ranking is lexical** — it matches literal terms, so a misspelled or differently spelled technique will not be found, and there is no synonym expansion or embedding search.
- **The index lives in process memory** — about 4.7 MB is read on the first call and held for the process lifetime; there is no on-disk index and no incremental invalidation.
- **License coverage is mixed** — the knowledge base and the softseep notes are GPL-3.0 while the exe-reverse references are MIT, so redistribution must keep all three upstream license texts.
