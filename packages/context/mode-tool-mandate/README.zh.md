---
description: "Mode-gated mandates that make the model check a mode's tool and knowledge surfaces item by item before it answers."
kind: "package-reference"
---

# @deepseek-ai/dsh-mode-tool-mandate

[English](README.md) | 中文

## 概述

当某个模式不该再凭记忆作答、而应先检查自己的工具与知识时，使用本包。它挂载三个可选的系统提示词段落：逆向预设的 REA 工作台强制检查与 Seep 知识强制检查，以及网安预设的 PayloadsAllTheThings 强制检查。所有开关默认关闭，因此从不开启的部署保持原有提示词不变。每段强制检查都列出模型回答前必须逐项判断的能力，要求它使用每一个适用的项，并在确实没有任何一项适用时说明它排除了哪些项。

## 目录

- [使用本包](#use-this-package)
- [实现说明](#understand-the-implementation)
- [模型体验](#model-experience)
- [已知限制与暂缓事项](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## 使用本包

把本插件作为根级 profile 条目挂载。该条目的 id 就是模式设置页面写入的设置命名空间，因此它必须留在 profile patch 中，而不能放进某个预设的插件列表——设置表单无法寻址那里的行。

```yaml
- id: mode-tool-mandate
  name: '@deepseek-ai/dsh-mode-tool-mandate'
  config:
    reaTools: false
    seepKnowledge: false
    payloadsKnowledge: false
```

| 字段 | 默认值 | 含义 |
|---|---|---|
| `reaTools` | `false` | 逆向模式：回答前逐项判断 REA 工作台的每个能力 |
| `seepKnowledge` | `false` | 逆向模式：回答前逐项判断 `kb_search` 与 `kb_read` |
| `payloadsKnowledge` | `false` | 网安模式：回答前逐项判断 `pat_search` 与 `pat_read` |

所有字段都是 volatile，因此设置写入会在下一次装配时生效，而不需要重挂插件。强制检查只在拥有该能力的预设中挂载；无法确定预设的装配不挂载任何内容。

<a id="understand-the-implementation"></a>
## 实现说明

插件在 `DEPLOYMENT_PERSONA_SUFFIX` 之上 `200`、`210`、`220` 处注册三个段落，均为 `interpolate: false`。段落的文本函数实时读取开关，并从 agent 预设注册表解析本次装配的预设，回退到 Session header；开关关闭或预设不匹配时返回空字符串，该段落对渲染后的提示词没有任何贡献。

本插件不发布任何 Context 服务，并退出了自动生成的设置页面，因为模式设置面板会自行渲染这些开关。

<a id="model-experience"></a>
## 模型体验

### 按模式门控的系统提示词段落

#### What the model sees

每个启用的强制检查都是尾段中的一个字面段落，位于部署人格之后、任何收尾强化之前。三段文本如下：

##### Reverse REA mandate

```markdown
Mandatory REA check. Before you answer, walk the REA workbench item by item and decide whether each item applies to this request.
The items are `rea_tools` with `open_binary`, strings, procedure and cross-reference inspection, and `rea_tools` with `query` for the rest of the catalog.
If a single item applies, call it before you state any conclusion; hand-reading bytes, shelling out to a disassembler, or describing what a tool would do never counts as using it.
Only when you have checked every item and none of them applies may you answer without REA, and then name the items you ruled out and why.
```

##### Reverse Seep knowledge mandate

```markdown
Mandatory Seep knowledge check. Before you answer, walk the vendored Seep reverse-engineering knowledge base item by item and decide whether each item applies to this request.
The items are `kb_search` with the specific technical terms of this task, `kb_read` on the most relevant hit, and `kb_read` with `offset` when a hit is truncated.
If a single item applies, call it before you state any conclusion; answering from memory never counts as consulting the corpus.
Only when you have checked every item and none of them applies may you answer without the knowledge base, and then name the items you ruled out and why.
```

##### Security PayloadsAllTheThings mandate

```markdown
Mandatory PayloadsAllTheThings check. Before you answer, walk the vendored PayloadsAllTheThings knowledge base item by item and decide whether each item applies to this request.
The items are `pat_search` with the technique class of this task, `pat_read` on the most relevant hit, and `pat_read` with `offset` when a hit is truncated.
If a single item applies, call it before you state any conclusion; answering from memory never counts as consulting the corpus.
Only when you have checked every item and none of them applies may you answer without the knowledge base, and then name the items you ruled out and why.
```

#### Token effect

启用的强制检查会把整段文本加入它所属模式的每一次装配；关闭时不加入任何内容，因此三个开关都关闭的部署保持原有 token 数量不变。

#### KV Cache effect

只要开关不变，强制检查的文本就是静态的，因此它作为缓存提示词前缀的一部分被读取；翻转开关会在下一步发送一次普通的段落更新。

## 已知限制与暂缓事项

<a id="known-limitations-and-deferred-work"></a>

- 预设门控读取装配 agent 的组合预设，并回退到 Session header，因此两者都没有的装配不挂载任何内容；这能避免强制检查泄漏到无关模式，也意味着以其他方式组合预设的部署得不到强制检查。
- 强制检查文本固定在包内；需要不同措辞的部署应自行注册段落，而不是新增配置字段。
- 开关是 profile 级别的：它们作用于所属预设的每个 Session，没有按 Session 的覆盖。
