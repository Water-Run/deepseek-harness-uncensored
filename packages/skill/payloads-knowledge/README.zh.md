---
description: "随包收录的 PayloadsAllTheThings Markdown 知识文本，提供 pat_search、pat_read 与网安模式入口技能。"
kind: "package-reference"
---

# @deepseek-ai/dsh-skill-payloads-knowledge

[English](README.md) | 中文

## 概述

`@deepseek-ai/dsh-skill-payloads-knowledge` 随包收录 PayloadsAllTheThings（MIT 许可）的全部 144 篇 Markdown 文档，并以两个只读工具暴露：`pat_search` 与 `pat_read`。不含字典（`.txt`）、脚本、压缩包、图片或可执行工具。

## 收录内容

| 目录 | 篇数 | 内容 |
| --- | ---: | --- |
| `assets/topics` | 104 | 漏洞专题 Markdown 文档 |
| `assets/methodology` | 33 | 方法论与速查 Markdown 笔记 |
| `assets/guides` | 7 | 总览、免责声明、贡献、学习资料与模板文档 |

[payloads-knowledge.lock.json](payloads-knowledge.lock.json) 锁定上游提交（`22a2a5f0a3016efd5ecf83d77512d5db2d01ce0a`）、MIT 许可摘要及每个随包文件的 SHA-256。运行 `node scripts/sync-payloads-knowledge.mjs --check` 可离线校验完整性。

## 入口技能与工具

网安预设挂载本插件，并将 `assets/skills` 加入 `customSkillDirs`，由 `payloads-knowledge` 入口技能引导模型按需调用 `pat_search` 与 `pat_read`。两个工具基于惰性内存索引运行，拒绝路径穿越与符号链接，并受 `searchMaxResults`、`readMaxChars` 上限约束。原有的 24 篇双语防御修复清单仍由 `@deepseek-ai/dsh-skill-playbooks` 的 `security_ref_search` 与 `security_ref_read` 提供。
