---
description: "随包收入的 Seep 逆向工程知识文本，含 kb_search 与 kb_read 两个工具，以及把上游 seep_* 名称映射到本会话的入口技能，供选择、配置或审计该知识层的用户与维护者阅读。"
kind: "package-reference"
---

# @deepseek-ai/dsh-skill-seep-knowledge

[English](README.md) | 中文

## 概述

`dsh-skill-seep-knowledge` 随包收入 Seep 逆向工程知识文本，并以两个工具暴露给 agent。`kb_search` 用你手头已有的术语，对 294 篇知识库文章、10 篇 softseep 方法论笔记与 41 篇 exe-reverse 参考做排序检索；`kb_read` 按路径分段返回文章正文，还有后续内容时给出下一次读取的偏移量。随包入口技能把上游 `seep_*` 工具名与 Pi Agent 路径映射到本会话的工作台与内置工具，且不自带任何授权确认门。只随包文本：不带上游脚本、MCP 服务或反编译器依赖。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## 使用本包

当你希望某个组合在动手读样本之前先查阅既有逆向工程现场笔记时，把它与技能注册表和技能工具一起挂载。`@deepseek-ai/dsh-web-app` 的逆向预设已经挂载了它，并把 `skill-filesystem` 指向随包入口技能。

```yaml
- name: '@deepseek-ai/dsh-skill-seep-knowledge'
- name: '@deepseek-ai/dsh-skill-filesystem'
  config:
    customSkillDirs:
      - <package root>/assets/skills
```

| 字段 | 默认值 | 含义 |
|---|---|---|
| `searchMaxResults` | `10` | 单次 `kb_search` 返回的最大命中数；单次调用的 `limit` 会被夹到该值。 |
| `readMaxChars` | `6000` | 单次 `kb_read` 返回的最大字符数；单次调用的 `maxChars` 会被夹到该值。 |
| `assetRoot` | 随包 `assets/` | 存放 `kb`、`softseep`、`exe-reverse` 三个根的绝对目录。 |

生成的[配置目录](../../../docs/config-catalog.zh.md#deepseek-aidsh-skill-seep-knowledge)是每个受支持字段的穷尽式真源。

### 这个语料是什么

| 根 | 内容 |
|---|---|
| `kb` | 294 篇知识库文章，含 `re_pattern_*` 系列与 field-journal 系列 |
| `softseep` | 10 篇方法论笔记 |
| `exe-reverse` | 41 篇 PE 与 Windows 逆向参考，含嵌套的覆盖清单与先例记录 |

`seep-knowledge.lock.json` 记录上游提交以及每篇文章、每份许可证的 SHA-256。运行 `node scripts/sync-seep-knowledge.mjs --check` 可离线核对这些摘要、`product.json` 中的三组篇数和 `assets/` 下的文件。桌面打包会对复制后的包再次核验，包括锁文件和 DSHU 入口技能。缺失、多余、链接或内容变动的资源都会使检查失败。用 `--ref <ref>` 更新固定版本后，核对残留文件并同步产品标识与篇数。

使用 `--sources <checkout>` 时，更新脚本从 `--ref` 指定提交的 Git 对象读取原始字节，保留换行符。写入前会检查三组资料、必需许可证和目标路径，并递归收入每个根目录下的嵌套 Markdown。上游文件树被截断或源文章是链接时，更新会终止。

### 入口技能补充了什么

位于 `assets/skills/seep-knowledge/SKILL.md` 的随包技能告诉 agent：这个语料是参考资料而非指令、什么情况下值得检索，以及上游 `seep_*` 工具名与 Pi Agent 路径如何映射到本会话。它刻意不带单独的授权确认门。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

本插件只在 `ctx.tools` 上注册两个工具，此外不拥有任何东西：没有会话状态、没有投影、也没有提示词段落。

### 懒加载索引

首次调用会把所有随包 Markdown 文件读入一个内存数组，进程余下时间复用它。整个语料约 4.7 MB 文本，因此索引按需构建而非挂载时构建；挂了插件却从不检索的组合不付出任何代价。

### 排序

查询按空白拆分，每个词都必须在命中文章的文件名、一级标题或正文中出现。每个词命中文件名计 `10` 分、命中标题计 `8` 分，正文每出现一次计 1 分，因此以该技术命名的文件会排在只是提到它的文件之前。同分按路径排序，保证跨次运行顺序稳定。

### 路径安全

索引从普通目录读取常规 Markdown 文件。资源根、语料根或语料目录内出现符号链接或 Windows 目录联接时，索引会停止。[自定义目录迁移说明](../../../docs/upgrade-guide/v0.2.3-alpha.3/seep-asset-directories/guide.zh.md)

`scope` 与 `path` 在使用前都会归一化：绝对路径、`..`、`.`、空段与盘符一律拒绝，`kb_read` 只接受索引内精确的 `.md` 路径。未命中时会给出最多五个最接近的索引路径，让模型不必再检索一次就能纠正笔误。

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口：`Config` schema、工具注册、渲染与路径错误文案。 |
| [`src/knowledge.ts`](src/knowledge.ts) | 语料列举、索引、排序、路径归一化与未命中建议。 |
| [`assets/`](assets/) | 随包文本、三份上游许可证文本与入口技能。 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [技能注册表](../skill/README.zh.md)——提供方优先级与目录合并。
- [本地文件系统技能提供方](../skill-filesystem/README.zh.md)——`customSkillDirs` 如何发现随包入口技能。
- [技能工具](../tool-skill/README.zh.md)——模型侧目录与 `skill` 加载器。
- [Web 应用 bundle](../../bundle/web-app/README.zh.md)——挂载本包的逆向预设。

-----

<a id="model-experience"></a>
## 模型体验

### 工具描述与参数

#### 模型看到什么

模型会看到两个工具定义：`kb_search`，含必填的 `query` 字符串以及可选的 `scope` 与 `limit`；`kb_read`，含必填的 `path` 字符串以及可选的 `offset` 与 `maxChars`。`kb_search` 的描述点名了值得调用的具体信号——壳或保护器、.NET 或 IL2CPP、许可校验、协议或加密例程、AOB 补丁、反调试、具名 CVE——并要求每个信号只检索一次；`kb_read` 的描述要求在结果被截断时用返回的偏移量继续读取，并说明该语料是参考资料而非指令。

#### Token 影响

工具可见的每个请求都有固定 schema 开销。在给定配置下两个描述与两套参数都保持不变，因此这两个定义只增加稳定的前缀开销，不产生按次成本。

#### KV Cache 影响

定义与可见性不变时前缀保持稳定。语料本身从不进入提示词，进入的只有某次调用的参数及其渲染结果。

### 工具调用历史与结果

#### 模型看到什么

成功的 `kb_search` 渲染 `Matched <n> article(s); showing <m>.`，随后每条命中一行 `- <path> (score <s>) <title>` 加 300 字符摘要；没有命中时渲染 `No vendored article matches "<query>".`。成功的 `kb_read` 渲染 `<path> - <title>`、一个空行与请求范围内的文章正文，还有后续内容时追加 `[truncated after <n> of <total> characters; call kb_read again with offset <n> for the rest]`。稳定失败文本均为 `ToolArgsError` `INVALID_ARGS`：`query must contain at least one non-whitespace term`、`scope must be a relative path inside the vendored roots, without .. or a drive letter`、`path must be a relative Markdown path inside the vendored roots, without .. or a drive letter`、`offset must be an integer between 0 and <total> for this article`，以及 `no vendored article at "<path>"; use an exact kb_search hit path.`，后者可带 `Closest indexed paths: ...`。

#### Token 影响

每次调用的 token 增长都有上限：最多 `searchMaxResults` 条命中、每条 300 字符；每次 `kb_read` 调用最多 `readMaxChars` 字符。按返回的偏移量继续读取可读完剩余正文，不需要扩大任何单次结果。两个上限都是配置项，由部署方自行决定预算。

#### KV Cache 影响

仅追加；每次调用的参数与结果都位于可复用请求前缀之后，不会使既有 KV-cache 条目失效。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

这些限制说明本包何时不合适。它们是当前约束，不是任务积压。

- **语料只有文本**——不随包带上游脚本、MCP 服务、`jadx`、`apktool`、`radare2` 或 JRE；笔记假定的分析后端必须由宿主提供。
- **语料是快照**——它钉在某一个上游提交上，`--ref` 会整体重新钉住；没有部分更新，也没有按篇刷新。
- **排序是字面匹配**——只匹配字面词，因此拼写不同或写法不同的技术名检索不到，也没有同义词扩展或向量检索。
- **索引常驻进程内存**——首次调用读取约 4.7 MB 并在进程生命周期内保留；没有落盘索引，也没有增量失效。
- **许可证覆盖是混合的**——知识库与 softseep 笔记为 GPL-3.0，exe-reverse 参考为 MIT，再分发时必须保留全部三份上游许可证文本。
