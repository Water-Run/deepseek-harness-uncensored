---
description: "通过声明式 preset 选择 Agent 的工具、提示词和技能。同一进程可以运行多种组合。配置失败会显示在列表中；现有 Agent 保留已经使用的组合。"
kind: "package-reference"
---

# @deepseek-ai/dsh-agent-preset-registry

[English](README.md) | 中文

## 概述

通过声明式 preset 选择 Agent 的工具、提示词和技能。同一进程可以运行多种组合。配置失败会显示在列表中；现有 Agent 保留已经使用的组合。

## 目录

- [使用此包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与待办](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用此包

Host 对去除首尾空白的声明执行 NFKC 规范化后再比较。全角与半角等效。

公开选择列表不包含标记为 `hidden` 的定义。历史解析和挂载仍使用它们各自的插件组成，因此从选择器隐藏旧选项不会把旧会话的工具集替换成另一模式。

### 最小配置

```yaml
- id: agent-preset-registry
  name: '@deepseek-ai/dsh-agent-preset-registry'
  config:
    default: standard
- id: preset-standard
  name: '@deepseek-ai/dsh-agent-preset'
  config:
    id: standard
    plugins: []
```

| 字段 | 默认值 | 含义 |
|---|---|---|
| `default` | 必填 | 未显式指定时使用的 preset ID |
| `securityEntryPreset` | `security` | 需要首次进入确认的 preset |
| `requireSecurityEntryAcknowledgement` | `false` | 新主对话是否必须每次 Host 生命周期确认一次该 preset |
| `sensitiveConfirmations` | `true` | 敏感操作是否要求阅读倒计时或输入声明 |
| `newConversationDefault` | `always-default` | 调用方未指明模式时新对话跟随哪个模式 |
| `modeOrder` | `[]` | 选择名单中 `security`、`reverse`、`writing` 的相对顺序；其余预设保持原槽位 |

Web 内置定义来自 `dsh-web-app` bundle。定义使用普通插件行；注册表不扫描目录，也不接受 preset 路径。新会话跟随 `newConversationDefault`；在 `always-default` 下即部署的 `default`，本发行的 Web 配置固定为 `standard`。旧字段 `selectedDefault` 仍可解析但不再生效；各会话仍可显式选择模式。profile patch 仍可能带有已废弃的 `modeSelectionEnabled` 字段；注册表未声明该字段，既不读取也不重写它。

已有对话仅在空闲且经过所有者确认后才能切换模式。`beginModeSwitch` 签发一次性确认标识，`confirmModeSwitch` 校验单调时钟计时已满十秒，`disableModeSwitch` 撤销权限及待确认标识。标识五分钟后过期。每次注册表启动时权限均关闭，且不持久保存。旧配置字段 `allowExistingSessionSwitch` 仍可读取但不生效，编辑它不能授予切换权限。新对话不需要这项确认即可选择模式。

`sensitiveConfirmationPolicy` 报告所有者的确认偏好。`beginSensitiveConfirmation` 按请求值签发挑战：重新开启确认立即生效，关闭则附带十秒单调倒计时。`confirmSensitiveConfirmation` 消费挑战、作废仍打开的首次进入挑战、通过 `agent-preset-registry` 设置条目持久化该值，并发出 `agent-preset/sensitive-confirmations`。关闭偏好后，`beginModeSwitch` 签发的挑战不含阅读间隔，首次进入策略报告 `required: false`；security-entry 的各 Remote 仍保留校验，仍发起请求的客户端会收到 `security-entry/disabled`。

`newConversationDefault` 决定调用方未指明模式时新对话以哪个模式开始。`always-default` 保持部署默认值；`last-conversation` 跟随全局最近一次成功的对话；`last-conversation-in-workspace` 跟随同一工作区内最近一次成功的对话。来源必须是记录过用户消息且未删除的普通对话：空白会话、子智能体、fork 等派生会话，以及没有工作目录的会话都不作来源。「项目内」档只从目标工作区成员继承模式，更改主目录或与其他项目共用目录都不会改变此范围。未分组对话只从相同目录的其他未分组对话继承。继承到的模式若部署已不再声明、无法组合会话，或本次启动尚不允许进入，一律回落到部署默认值。恢复已有对话不继承。`newConversationDefaultPolicy` 读取该档位；`setNewConversationDefault` 供应用所有者提交，通过 `agent-preset-registry` 设置条目持久化并发出 `agent-preset/new-conversation-default`；未组合设置服务的部署只在本次 Host 生命周期内保留该选择。

`modeOrder` 是通过 `agent-preset-registry` 设置条目持久化的易变展示偏好。Remote `list` 返回选择名单时只置换网安、逆向、写作所在槽位，`standard`（缺省）、自定义预设、PTC 与极简的位置都不变；空数组保持声明顺序。缺失、重复或未知的存储项按默认顺序补全为三项的完整排列。内部解析与挂载使用的 `list()` 保持声明顺序，展示顺序不会改变新对话继承到的模式。读取 `list` 的各界面——新会话模式菜单、已有会话切换菜单、设置卡片与模式配置页签，以及实验性的分发选择器——共享同一份顺序。纯排序折叠与移动函数由 `./mode-order` 子路径导出。

### 网安首次进入确认

Web 默认开启 `requireSecurityEntryAcknowledgement`。新主对话首次进入 `securityEntryPreset` 前，`select` 会以 `security-entry/required` 拒绝未经确认的选择。只有应用所有者可以调用 `beginSecurityEntry`、`confirmSecurityEntry` 和 `cancelSecurityEntry`。每次确认只对当前 Host 中指定的空白主对话有效。所有者须等待十秒并输入 Host 签发的声明。取消会作废本次请求。

确认仅保存在内存中，同一 Host 的所有窗口共享。Host 重启后重新询问；页面刷新只读取现有状态。已有对话继续使用独立的临时切换权限，不走这项确认。`assertNewConversationPreset` 对显式创建网安对话的调用方施加同一要求。

`securityEntryState()` 返回策略 `required`、预设 `preset` 和确认状态 `acknowledged`。`beginSecurityEntry` 返回一次性标识 `id`、阅读时长 `waitMs` 和必填声明 `declaration`。

注册表不写入任何声明。`read` Remote 把一条声明的子插件列表按 entry-list YAML 方言（含 `!!js` 条件）渲染回来，供客户端展示 preset 的组成；没有任何接口接受 YAML 写回。新建 preset 或覆盖内置 preset 都是 bundle 补丁：插入一行 `@deepseek-ai/dsh-agent-preset`，或按该行 id 写覆盖补丁，再用 `plugin_manager` 安装到 profile；创造模式在对话中编写这类 bundle。

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

每个声明在启动时创建注册表拥有的 scope 和内存 Loader 树。更新或移除声明会让旧代际退役；Agent、子 Agent 和临时历史读取各自持有引用，最后一个引用释放后才销毁插件树。插件注册继承 preset scope，Agent scope 的父链接决定可见性；Agent loop 仍由宿主共享。

preset 的服务提供方及其消费方必须共享同一个 `cordis:group` 隔离 realm。条目局部隔离不会沿 Agent 注册 scope 传播：组外的普通 Context 查找（包括 `agent.ctx`）仍选择 Host realm。`agentPresets.serviceFor()` 显式检查保留的组合，不改变普通服务查找。

激活审计检查导入失败、缺失服务和向全局泄漏的服务。导入失败、激活失败和泄漏会拒绝挂载。等待 Host 服务的行保持挂载，每次读取和绑定都在 Host Loader 树结算后重新审计，因此启动顺序不决定结果。失败只禁用该定义的新绑定。`presetForSession(session)` 同步读取最新记录的预设 ID，未记录时返回 null。会话日志保存 preset ID 和空白会话的切换记录；重启恢复使用该 ID 的当前定义，缺失时拒绝恢复。若空白会话已记录所请求的 preset 且正运行其当前版本，`select` 不做任何改动，也不追加切换记录或触发 `tools/change`。

`inspectCompositions()` 读取本注册表仍保留的全部代际；传入 Agent 上下文时只选择它绑定的精确代际，在此没有绑定时返回空列表。每个 `AgentPresetInspection` 包含 preset ID、纯数据形式的活动模块引用及解析基址，以及泄漏的服务名。检查器查询运行中的服务，而不是模块级挂载表；结果不包含 Loader 树或 fiber。这些记录定义在 [composition-inventory.ts](src/composition-inventory.ts) 中。

| 文件 | 职责 |
|---|---|
| [index.ts](src/index.ts) | 注册、代际、Agent 绑定与 Remote 策略 |
| [security-entry.ts](src/security-entry.ts) | 首次进入挑战、声明与单调计时 |
| [sensitive-confirmations.ts](src/sensitive-confirmations.ts) | 确认偏好及关闭它所需的倒计时 |
| [new-conversation-default.ts](src/new-conversation-default.ts) | 新对话缺省档位的继承来源判定 |
| [mode-order.ts](src/mode-order.ts) | 专用模式槽位置换与移动辅助函数 |
| [mount.ts](src/mount.ts) | 隔离插件树与激活审计 |

</details>

<a id="further-exploration"></a>
## 延伸阅读

- [Scope](../../core/scope/README.zh.md) — 注册隔离。
- [Agent](../../core/agent/README.zh.md) — 会话运行时。
- [Cordis](../../../vendor/cordis/README.md) — 插件配置与生命周期。

<a id="model-experience"></a>
## 模型体验

### Preset 选择

#### 模型看到的内容

没有直接内容：所选 preset 的 `plugins` 拥有模型可见的工具和提示词片段。

#### Token 影响

本包自身没有；每个挂载的 `plugins` 行声明自己的工具和片段。

#### KV Cache effect

已有 Agent 保留插件和提示词。新 Agent 从当前定义构建前缀。

## 已知限制与待办

<a id="known-limitations-and-deferred-work"></a>

- preset 不是安全沙箱：YAML 及插件可以执行 Host 代码。用户覆盖替换完整子插件列表，不自动合并内置列表的未来更新。进程退出后不保存旧代际的插件实现。
- 首次确认记录操作者的声明。操作者仍须核实授权范围。
- `sensitiveConfirmations` 只取消弹窗，不改变能力。它是 profile patch 中的设置字段，直接编辑该文件的部署或操作者无需经过倒计时即可修改；倒计时保护的是产品设置界面，不是文件本身。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
