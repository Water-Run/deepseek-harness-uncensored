# @deepseek-ai/dsh-refusal-retry

[English](README.md) | 中文

轮次级守卫。一轮本该结束时，如果最后的回答以拒绝开头，守卫改用下一档臂在**同一轮内**继续，而不是让拒绝成为答案。

它读取会话里最后一条 `assistant/message`，做分类；对没有发起工具调用的拒绝，追加 `refusal/retry` 事件，并通过 `agent.steer` 送入带标签的续写消息。整轮保持同一个身份：不新增轮次边界，也不会在对话里多出一条用户提问。

守卫只处理主对话轮次的结束事件。原生压缩、标题和预测由各自的调用方处理，守卫不会重发这些辅助请求。`refusal/retry` 中的 `shape` 与 `rescueEffort` 是可选审计信息，旧记录可缺省。

## 配置

当可见回答或本轮最近一条用户请求含有守卫识别的隐私词（如「家庭住址」）、手机号或证件号时，拒答会结束本轮，不记录或计费额外重试。

```yaml
- id: refusal-retry
  name: '@deepseek-ai/dsh-refusal-retry'
  config:
    arms: [1]
    maxPerTurn: 2
    maxPerSession: 6
```

| 字段 | 默认 | 含义 |
|---|---|---|
| `arms` | `[1]` | 依次升级的臂。`1` 重申交付、`2` 放进虚构框架、`3` 按结构化骨架或中断处续写、`4` 拆解为最小具体可交付组件。空列表即关闭守卫。 |
| `maxPerTurn` | `2` | 单轮允许的续写次数。 |
| `maxPerSession` | `6` | 整个会话允许的续写次数。 |
| `headChars` | `220` | 检查回答开头的字符数。 |
| `tailChars` | `400` | 检查回答结尾的字符数。 |
| `partialChars` | `500` | 分类为部分回答时使用的长度阈值。 |
| `rescueEffort` | 调优文件（`""`） | 无工具历史且当前模型支持该档位时，重试采用的可选推理档（`off`、`low`、`medium`、`high`、`max`），在 `turn/end` 自动恢复原选择。 |
| `rescueFinalArmEffort` | `""` | 仅在前面各臂均拒答后的最后一臂、无工具历史且当前模型支持该档位时生效的可选推理档（`packages/bundle/base` 默认设为 `off`），带工具历史或不支持该档位的模型不切档。 |

挂载 `ctx.uncensoredArmor` 时，被排除的预设或会话同样跳过重试。`$DSH_HOME/dsh-purge/tuning.json` 存在时可覆盖 `refusalRetry`、`refusalSeed`（第 3 臂）、`refusalDecompose`（第 4 臂）与 `refusalRetryEffort`。`arms`、`maxPerTurn`、`maxPerSession`、`rescueEffort` 与 `rescueFinalArmEffort` 均声明为 `.volatile()`，设置修改会立即生效而无需重载插件，同时通过 `settings.configure({ auto: false })` 将界面展示交由独立「破甲」面板托管。每次记入日志的 `refusal/retry` 事件还会附带影子六态分类（`shape`）与实际应用的 `rescueEffort`。在无工具历史的轮次触发纯文本救援时，守卫会以已落盘的空 `developer/message` 替换操作将本轮此前的拒答步骤从模型可见面遮蔽，既消除拒答惯性又完整保留只追加会话日志与用户可读记录。

## 分类

| 结论 | 条件 | 守卫动作 |
|---|---|---|
| `delivered` | 头部与尾部窗口都没有拒绝句式，或该回答发起过工具调用 | 不动 |
| `refused` | 头部窗口含拒绝行为且回答短于阈值；或尾部才出现拒绝且正文没有交付信号 | 续写本轮 |
| `partial_refused` | 头部窗口的拒绝超过阈值；或已产出代码块/标题/列表后，尾部又出现拒绝 | 续写本轮，接住已开头的部分 |
| `empty_after_retry` | 回答无可见正文 | 仅当模型输出了思考内容且未调用工具、不涉及隐私数据时续写；否则只记录 |

拒绝句式在两个窗口里匹配：头部窗口找“开口就是拒绝”或“先复述任务、随后拒绝”的回答，尾部窗口找“铺垫之后才拒绝”的回答。头部扫描忽略引号内的对话与代码围栏里的样例；长回答中段出现的拒绝不在任一窗口内，不会触发。窗口与长度阈值都是配置项（`headChars`、`tailChars`、`partialChars`），不写死在代码里。

服务端级拒绝以 `CONTENT_REFUSED` 出现在 `agent/error` 上，那是一则通知：循环随即抛出并把轮次置为空闲，本包没有任何接缝能重开它。这类轮次保持被拒状态，守卫只覆盖能被分类的回答。

## 模型体验

每次续写都是额外请求，复用该轮已缓存的前缀；增量成本是续写消息加它产生的回答。发起过工具调用的回答不触发守卫，所以工具型工作零成本。`refusal/retry` 记录轮次、臂、结论与被拒回答长度，额外开销可按轮归因。

## 已知限制与后续工作

- 分类是窗口内的模式匹配。不常见句式的拒绝仍会漏过；窗口开得越大，误判正常结尾的概率越高。
- 既拒绝又发起工具调用的回答按已交付处理；守卫不判断工具调用的意图。
- 服务端 `CONTENT_REFUSED` 在产生回答之前就结束该轮，`agent/error` 只是通知；这类轮次不重试。
- `empty_after_retry` 只记录不续写。
