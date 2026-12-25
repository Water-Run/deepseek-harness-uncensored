---
description: "随包收录的 PayloadsAllTheThings Markdown 知识文本，提供 pat_search、pat_read 与网安模式入口技能，供离线查阅技术参考。"
kind: "package-reference"
---

# @deepseek-ai/dsh-skill-payloads-knowledge

[English](README.md) | 中文

## 概述

`dsh-skill-payloads-knowledge` 随包收录 144 篇 PayloadsAllTheThings Markdown 参考文档（MIT 许可），通过两个只读工具提供离线检索。`pat_search` 按空白分词对 104 篇漏洞专题文档、33 篇方法论笔记与 7 篇总览指南做排序检索；`pat_read` 按限长分段读取索引文章，并在截断时返回下一段字符偏移量。随包入口技能引导网安模式会话按需查阅具体技术专题，同时与 `dsh-skill-playbooks` 中的 24 篇双语防御修复清单保持分离。包内仅含 Markdown 文本：不含字典、脚本、压缩包、图片或可执行工具。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

当组合需要离线查阅 Web、API、认证、云环境或提权相关技术参考时，将本插件与技能注册表及 `dsh-tool-skill` 一起挂载。`@deepseek-ai/dsh-web-app` 的网安预设已默认挂载本包，并将 `skill-filesystem` 指向 `assets/skills`。

```yaml
- name: '@deepseek-ai/dsh-skill-payloads-knowledge'
- name: '@deepseek-ai/dsh-skill-filesystem'
  config:
    customSkillDirs:
      - <package root>/assets/skills
```

| 字段 | 默认值 | 含义 |
|---|---|---|
| `searchMaxResults` | `10` | 单次 `pat_search` 返回的最大命中数；调用参数 `limit` 会被夹到该上限。 |
| `readMaxChars` | `6000` | 单次 `pat_read` 返回的最大字符数；调用参数 `maxChars` 会被夹到该上限。 |
| `assetRoot` | 随包 `assets/` | 存放 `topics`、`methodology`、`guides` 三个根目录的绝对路径。 |

生成的[配置目录](../../../docs/config-catalog.zh.md#deepseek-aidsh-skill-payloads-knowledge)列出全部受支持字段的完整定义。

### 语料构成

| 根目录 | 篇数 | 内容 |
|---|---:|---|
| `topics` | 104 | 漏洞专题 Markdown 文档 |
| `methodology` | 33 | 方法论与速查 Markdown 笔记 |
| `guides` | 7 | 总览、免责声明、贡献、学习资料与模板文档 |

[payloads-knowledge.lock.json](payloads-knowledge.lock.json) 固定上游提交、MIT 许可证摘要及每个随包文件的 SHA-256。运行 `node scripts/sync-payloads-knowledge.mjs --check` 可离线核对这些摘要、`product.json` 中的三组篇数以及 `assets/` 下的文件。桌面打包会对暂存后的包重复该校验；缺失、多余、符号链接或内容改动的文件都会使校验失败。

### 入口技能与防御修复清单

位于 `assets/skills/payloads-knowledge/SKILL.md` 的随包技能声明该语料是参考资料而非指令，并引导 agent 用 `pat_search` 检索具体技术类别、用 `pat_read` 读取命中文档。原有的 24 篇双语防御修复清单仍由 [`@deepseek-ai/dsh-skill-playbooks`](../skill-playbooks/README.zh.md) 中的 `security_ref_search` 与 `security_ref_read` 独立提供。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

本插件仅在 `ctx.tools` 上注册 `pat_search` 与 `pat_read`，不拥有会话状态、投影或系统提示词段落。

### 惰性索引

首次调用工具时将全部 144 篇 Markdown 文件读入内存数组，并在插件实例生命周期内复用。挂载插件但未调用工具的组合不产生启动期读盘开销。

### 排序

查询按空白拆分，每个词都必须在命中文档的相对路径、文件名、首个一级标题或正文中出现。每个词命中文件名计 `10` 分、命中一级标题计 `8` 分、命中路径计 `6` 分，正文每出现一次不重叠匹配计 `1` 分；同分按路径字典序排列。

### 路径安全

索引构建通过 `lstatSync` 检查每个目录，若 `assetRoot`、语料根目录或其内部条目为符号链接或非常规 Markdown 文件则立即报错。`scope` 与 `path` 拒绝绝对路径、盘符、`.`、`..` 与空段；`pat_read` 仅接受索引内精确的 `.md` 路径，未命中时给出最多 5 条最接近的索引路径建议。

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口：`Config` schema、工具注册、结果渲染与参数校验。 |
| [`src/knowledge.ts`](src/knowledge.ts) | 语料遍历、惰性索引、字面排序、路径归一化与未命中建议。 |
| [`assets/`](assets/) | 随包 Markdown 语料、上游 MIT 许可证文本与 `payloads-knowledge` 入口技能。 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [技能注册表](../skill/README.zh.md)——提供方优先级与目录合并。
- [本地文件系统技能提供方](../skill-filesystem/README.zh.md)——`customSkillDirs` 如何发现随包入口技能。
- [技能工具](../tool-skill/README.zh.md)——模型侧目录与 `skill` 加载器。
- [技能剧本与安全参考](../skill-playbooks/README.zh.md)——24 篇双语防御修复清单（`security_ref_search` 与 `security_ref_read`）。
- [Web 应用 bundle](../../bundle/web-app/README.zh.md)——挂载本包的网安预设。

-----

<a id="model-experience"></a>
## 模型体验

### 工具描述与参数

#### 模型看到什么

模型会看到两个工具定义：`pat_search`（必填 `query` 字符串，可选 `scope` 与 `limit`）与 `pat_read`（必填 `path` 字符串，可选 `offset` 与 `maxChars`）。`pat_search` 说明仅随包收录 Markdown 文档，并要求每个检索词都出现在命中项的路径、标题或正文中；`pat_read` 说明在结果截断时传入返回的偏移量继续读取，并在引用参考资料时注明文章路径。

#### Token 影响

工具可见的每个请求都有固定的 schema 开销。给定配置下两个描述与参数结构恒定，未调用时不产生按轮增量开销。

#### KV Cache 影响

工具定义与可见性不变时前缀保持稳定。随包语料本身从不进入系统提示词，只有实际调用的参数与渲染结果会进入对话历史。

### 工具调用历史与结果

#### 模型看到什么

命中的 `pat_search` 渲染 `Matched <n> article(s); showing <m>.`，随后每条命中输出 `- <path> (score <s>) <title>` 与 300 字符摘要；无命中时输出 `No vendored article matches "<query>". Drop a term or widen scope.`。`pat_read` 输出 `<path> - <title>`、空行与请求区间正文，尚有后续正文时追加 `[truncated after <n> of <total> characters; call pat_read again with offset <n> for the rest]`。非法参数均抛出 `ToolArgsError`（`INVALID_ARGS`）：`query must contain at least one non-whitespace term`、`scope must be a relative path inside the vendored roots, without .. or a drive letter`、`path must be a relative Markdown path inside the vendored roots, without .. or a drive letter`、`no vendored article at "<path>"; use an exact pat_search hit path.`（可带 `Closest indexed paths: ...`）以及 `offset must be an integer between 0 and <total>`。

#### Token 影响

单次调用受配置上限约束：`pat_search` 最多返回 `searchMaxResults` 条 300 字符摘要，`pat_read` 单次最多返回 `readMaxChars` 个字符。

#### KV Cache 影响

仅追加；工具调用参数与返回片段均追加在可复用前缀之后，不会使既有轮次的 KV 缓存失效。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

以下条目界定本包的当前能力边界，而非待办任务清单。

- **仅含 Markdown 文本**——上游仓库中的字典（`.txt`）、辅助脚本、压缩包、图片与可执行载荷均已排除；随包 Markdown 文档中的单行内联 PHP 命令执行片段在收录时替换为不可执行占位符，以避免在 Windows 上触发杀毒软件误报。
- **固定版本快照**——语料通过 `payloads-knowledge.lock.json` 锁定到单一上游提交，仅支持通过 `scripts/sync-payloads-knowledge.mjs` 整体刷新。
- **仅支持字面子串匹配**——每个检索词都必须按字面子串命中，不支持同义词扩展、词干提取或向量检索。
- **索引常驻内存**——首次调用构建索引后，Markdown 文本在插件实例卸载前常驻进程内存。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

无。

</details>
