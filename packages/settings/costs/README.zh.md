---
description: "费用面板的实时设置命名空间：所选预设、已放置的组件，以及时间条采样窗口。"
kind: "package-reference"
---

# @deepseek-ai/dsh-costs

[English](README.md) | 中文

## 概述

以实时设置保存费用面板的布局：所选预设、按显示顺序放置的组件，以及每个组件与计费流共同采样的时间条选择。该插件不注册服务，也不注册任何面向模型的内容；面板的浏览器半边写入该命名空间并读回。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

组合一行条目 id 为 `costs` 的行，因为条目 id 就是浏览器半边读写的设置命名空间：

```yaml
- id: costs
  name: '@deepseek-ai/dsh-costs'
```

### 命名空间存什么

| 字段 | 含义 |
|---|---|
| `preset` | 布局遵循的预设；用户改动放置列表后为 `custom`。 |
| `widgets` | 按显示顺序放置的组件，每项为 `{ id, size }`。 |
| `range` | 时间条选择 `{ tier, start, end }`；`start` 与 `end` 是档位窗口内的整数百分比。 |

三个字段都是实时字段：经设置命名空间写入会更新运行中的条目而不重新挂载它，且该插件把自己排除在自动设置页之外。

### 词汇由谁拥有

宿主原样保存 `preset`、组件 id、尺寸与档位。浏览器半边拥有它们的词汇并规范化读到的值，因此新增组件或预设无需改动宿主，未知 id 也绝不会让条目失败。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

### 设计理念

该插件是函数插件，其 `Config` 只声明三个 volatile 字段。设置服务正是把 volatile 字段投影为可编辑表单，因此命名空间仅在条目存活期间存在。`apply` 解析设置服务并把该实例的页面策略登记为 `auto: false`，从而让命名空间可由费用面板编辑而不为它生成设置页。

### 源码地图

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `Config` 接口与 schema、`name` 与 `apply` |
| [`src/types.ts`](src/types.ts) | 客户端安全的布局类型：`CostLayout`、`CostWidgetPlacement`、`CostRangePreference` |

</details>

-----

<a id="model-experience"></a>
## 模型体验

无。该命名空间只保存浏览器面板的布局，不注册任何面向模型的内容。

#### KV Cache 影响

无；该包既不组装也不发送提供方请求。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>


这些限制说明该命名空间刻意不决定什么。它们是当前包约束，不是任务积压。

- **宿主只校验形状，不校验含义**——组件 id、尺寸、预设 id 与档位都以字符串保存，因此未知值会一直保留，直到浏览器规范化它。
- **整个面板共用一个命名空间**——账号报表与会话费用页签共用同一份布局，因此按会话区分布局需要第二个条目 id。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

无。

</details>
