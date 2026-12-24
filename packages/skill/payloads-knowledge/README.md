---
description: "Vendored PayloadsAllTheThings Markdown knowledge text with pat_search, pat_read, and a Security-mode entry skill."
kind: "package-reference"
---

# @deepseek-ai/dsh-skill-payloads-knowledge

English | [中文](README.zh.md)

## Summary

`@deepseek-ai/dsh-skill-payloads-knowledge` vendors all 144 Markdown documents from PayloadsAllTheThings (MIT License) and exposes them as two read-only tools: `pat_search` and `pat_read`. Wordlists (`.txt`), scripts, archives, images, and executable tools are excluded.

## What ships

| Root | Files | Contents |
| --- | ---: | --- |
| `assets/topics` | 104 | Vulnerability topic Markdown documents |
| `assets/methodology` | 33 | Methodology and cheatsheet Markdown notes |
| `assets/guides` | 7 | Root overview, disclaimer, contributing, learning, and template documents |

[payloads-knowledge.lock.json](payloads-knowledge.lock.json) pins the upstream commit (`22a2a5f0a3016efd5ecf83d77512d5db2d01ce0a`), MIT license digest, and one SHA-256 per vendored file. Run `node scripts/sync-payloads-knowledge.mjs --check` to verify integrity offline.

## Entry skill and tools

The Security preset mounts this plugin and adds `assets/skills` to `customSkillDirs` so the `payloads-knowledge` entry skill guides the model to call `pat_search` and `pat_read`. Both tools read from a lazy in-memory index, validate relative paths against traversal and links, and cap result sizes (`searchMaxResults`, `readMaxChars`). The 24 reviewed bilingual defensive remediation checklists remain available through `security_ref_search` and `security_ref_read` in `@deepseek-ai/dsh-skill-playbooks`.
