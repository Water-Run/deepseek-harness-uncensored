# DSHU 费用面板左右两栏改造方案（已确认）

左栏是可拖动、可删除、可手动添加的费用组件网格，顶部一条时间条决定采样范围；右栏是实时滚动的计费流，原明细表并入右栏。本文件登记组件清单、预设、统一采样与聚合架构、实时机制、性能约束与验收口径。实现另起。相关登记见 [TODO 15](../TODO.md#下一版) 与 [新功能与实现状态](../../发布稿/下一版新功能与实现状态.md)。

## 已确认决定（2026-12-24）

- 实时机制：宿主账本补变更通知，`spend-limit` 新增流式 `watch()`，客户端用 `cost-stream` 资源按帧增量；尾部增量重取只作宿主流式不可用时的兜底。
- 布局持久化：新增 `configForms` 命名空间 `costs`，存 `preset`、`widgets` 与 `range`。
- 首版范围：25 个费用组件加 5 套预设。
- 明细表：按会话、按轮次、按时间、按请求的明细并入右栏流，右栏是唯一明细入口，CSV 导出随之移入。
- 采样架构统一：全部组件、右栏与导出共用一份增量账本与一次聚合索引，组件不各自拉取或各自聚合。
- 性能：聚合与渲染有预算与上限，见[性能约束](#性能约束)。

## 目标

- 左栏：费用组件网格，支持拖动排序、删除、手动添加与多套预设，顶部时间条统一决定采样范围。
- 右栏：实时滚动的计费流，形态参考会话轨迹的分组流（时间分隔、步骤小标题、行内代码片、在途行、回到底部），并承载原明细表的分组、搜索、过滤、分批与导出。
- 采样与聚合只有一套实现：同一窗口、同一账本、同一份索引，任何组件的数值与右栏、导出逐项一致。

## 现状

| 能力 | 位置 | 现状 |
| --- | --- | --- |
| 时间档位 | `Costs.tsx` 的 `ranges` 与 `balance.*` 文案键 | 「全部」加半天、一天、一周、半个月、一个月；会话视图另有「今天」且只保留一周与一个月 |
| 双滑块时间窗 | `CostRange.tsx`、`range-window.ts` | 百分比窗口，指针与键盘可调，`fullRange` 表示整段 |
| 账本行 | `cost-report.ts` 的 `Charge` | 含 `sessionId`、`billingId`、`seq`、`turn`、`step`、`kind`、`provider`、`model`、`input`、`cacheRead`、`cacheWrite`、`output`、`searches`、`firstTokenMs`、`durationMs`、`parts`、`cost`、`origin` |
| 聚合与格式化 | `cost-report.ts` | `chargesOf`、`sum`、`rank`、`buckets`、`metrics`、`balances`、`reconcile`、`money`、`briefMoney`、`briefCount`、`percent`、`costCsv` |
| 维度 | `cost-report.ts` | `origins`（main、side、btw）、`components`（input、cacheRead、cacheWrite、output、search）、`activities`（answer、retry、title、summary、prediction、memory、search）、`auxiliary` |
| 图表 | `CostPlot.tsx` | 只有 `stack`（堆叠柱）、`line`、`step`（阶梯面积），含次轴与键盘点位读数 |
| 环形占比 | `CostAnalysis.tsx` 的 `Routes` 与 `.ring` | 单段 `conic-gradient`，固定 76px |
| 在途读数 | `SpendLive`（`packages/guard/spend-limit/src/types.ts`） | `sessionId`、`time`、`tokensPerSecond`、`costPerMinute` |
| 额度窗口 | `SpendSnapshot.windows` 与 `window-history` 资源 | 六档 `15m`、`1h`、`5h`、`1d`、`7d`、`30d`，含 `spent`、`reserved`、`uncertain`、`remaining` |
| 暂停会话 | `SpendSnapshot.pausedSessions` | `state`（waiting、blocked）、`requiresManualResume`、`exceedsLimit`、`resumeAt` |
| 不可用会话 | `SpendReport.unavailable` | 读不到账本的会话标识 |
| 余额采样 | `balances()` | 每个 CNY 钱包的 `toppedUp` 与 `granted` |
| 拖动排序 | `packages/client/ui-agent-preset/src/client/use-mode-card-order.ts` | 指针 6px 阈值、键盘方向键、FLIP 归位、写入失败回滚 |
| 设置写入 | `ctx.configForms.get(命名空间)` | `set`、`unset`、`mutate` 带修订栅栏；余额用 `balance`，模式顺序用 `agent-preset-registry` |
| 客户端消费宿主流 | `packages/client/ui-user-questions/src/client/index.ts` | `for await (const frame of ctx.remote.userQuestions.watchTimeout(...))` |
| 资源推送 | `packages/client/resources` 的 `ResourceProvider` | `open` 先给当前内容，之后每次变更一帧；失败是 `ok: false` 帧 |

缺口：

- 账本没有变更通知。`packages/guard/spend-limit/src/ledger.ts` 只在 `snapshot()` 暴露 `historyRevision`，`reserve`、`settle`、`usage.record`、`reset` 与暂停状态迁移都不发事件。
- `spend-limit` 服务没有流式方法，只有 `get`、`windowHistory`、`sessionUsage`、`costPage`、`configure`、`configureWindow`、`setAutoResume`、`disableAll`、`resume`、`reset`。
- 客户端整页重取。`Costs.tsx` 通过 `dsh-resource://cost-history/all` 拉全部分页，另有 1.5 秒截止时间节流与 1 秒时钟。
- 聚合分散。`CostOverview`、`CostAnalysis`、`CostLedger` 各自对同一批行做分组与求和，窗口变化时重复扫描。
- 没有多段圆环、饼图、堆叠面积与热力图原语，`ui-primitives` 也不含图表组件。

## 统一采样与聚合架构

- 单一数据源：客户端一个增量账本 store，保存按 `seq` 排序的 `Charge` 行与在途 `SpendLive`。组件、右栏流与导出都从它读取；组件不各自订阅账本历史。余额采样与额度窗口历史仍由各自资源提供，但只经 store 缓存一次。
- 统一时间窗：时间条的档位与双滑块解析成一个起止毫秒窗口，组件、右栏与导出共用；会话视图的收窄规则只在解析层处理一次。
- 一次聚合：聚合器对窗口内的行做一次扫描，产出一份索引，包含：
  - 时间桶（按小时与按日）；
  - 维度分组（模型、类别、来源、计费组成、会话、轮次）；
  - 派生序列（累计金额、token 构成、命中率、上下文、速率、首字与耗时）；
  - 分布（每请求金额直方图、二十四小时分布、周几乘小时矩阵、模型乘类别矩阵）；
  - 汇总（总额、请求数、未定价数、token、缓存命中率、耗时）。
- 组件只读索引：每个组件通过 selector 读取自己那一片，结果未变时不重渲染；组件不持有自己的聚合状态，也不自己调 `buckets`、`metrics`。
- 增量更新：增量帧只把新增或更新的行合并进受影响的桶与分组，不重建整份索引；只有时间窗变化、历史补齐或账本重置时才整体重建。
- 帧合并：同一事件循环内的多帧合并为一次索引更新与一次渲染；在途读数与时钟刷新走同一通道，不各自起定时器。
- 口径一致：金额一律用整数微元累加，格式化只在展示层；比例与均值的分母在聚合器里定义一次。

## 左栏

### 时间条

- 档位沿用现有文案键；左右两栏共用一套档位，是否保留会话视图的收窄在解析层决定。
- 档位之下接 `CostRange` 双滑块，在档位窗口内再收窄；组件与右栏都按收窄后的窗口取数。
- 组件跟随全局窗口，自身不带时间控件。

### 组件网格

- 尺寸档位：`S`（四分之一宽）、`M`（半宽）、`L`（整行或两行高）。每个组件声明支持的档位，默认档位可改。
- 拖动：沿用 `use-mode-card-order.ts` 的阈值、键盘与回滚做法，命中判定改为网格矩形，落点按主轴决定前插或后插。
- 删除：组件头部菜单移除；网格清空时显示添加入口。
- 添加：组件库面板按分类列出全部组件，已在网格中的标注为已添加。
- 预设：切换预设替换整套布局；自定义后保留自定义状态，可恢复任一预设。
- 持久化：`configForms` 命名空间 `costs`，字段为 `preset`、`widgets`（`{ id, size }` 数组，顺序即显示顺序）与 `range`；写入带修订栅栏，冲突保留草稿。

### 组件清单

| 组件 | 图表 | 尺寸 | 数据来源 |
| --- | --- | --- | --- |
| 余额与对账 | 阶梯面积加三个数字（账面减少、已计价、差额） | L | `balances` 与 `reconcile` |
| 余额构成 | 充值与赠额的堆叠面积 | M | 余额采样的 `toppedUp` 与 `granted` |
| 累计费用趋势 | 按来源堆叠的面积图 | L | 时间桶与 `sum` |
| 费用热力图 | 周几或日期乘小时的网格 | L | 时间桶二次分桶 |
| 时段分布 | 二十四小时柱状 | M | 按本地小时分桶 |
| 按模型计费 | 多段圆环加排行 | M | 模型分组 |
| 按类别计费 | 饼图（七种 `activities`） | M | 类别分组 |
| 按计费组成 | 堆叠条或环形（五种 `components`） | M | `row.parts` |
| 上下文构成 | 按 token 的环形（input、cacheRead、cacheWrite、output） | M | 请求的 token 计数 |
| 按来源 | 小环加三个数字 | S | 来源分组 |
| 模型与类别交叉 | 模型乘类别的热力矩阵 | L | 模型分组与 `kind` |
| 排行 | 表格，可切模型、会话、轮次 | M | 维度分组 |
| 有效单价 | 每百万 token 均价，按模型 | M | 金额与 token 汇总 |
| 每请求费用分布 | 直方图 | M | `row.cost` |
| 每轮费用 | 分页表加条形 | M | 轮次分组 |
| 缓存命中与上下文 | 折线，命中率走次轴 | M | 派生序列 |
| 首字与耗时 | 折线或分布条 | S | `firstTokenMs` 与 `durationMs` |
| 逐请求速率 | 折线（token 每秒） | M | token 与 `durationMs` |
| 搜索次数 | 数字加小条 | S | `searches` |
| 未定价请求 | 数字加占比 | S | `cost === null` |
| 额度占用 | 六档进度加阶梯历史 | M | `SpendSnapshot.windows` 与 `window-history` |
| 预留与结算 | 在途、已结算与不确定金额 | S | `spent`、`reserved`、`uncertain` |
| 实时速率 | 数字（在途 tokens/s 与 ¥/min） | S | `SpendLive` |
| 暂停与等待会话 | 列表（等待、阻塞、预计恢复时间） | S | `SpendSnapshot.pausedSessions` |
| 不可用会话 | 数量与列表 | S | `SpendReport.unavailable` |

新增图表原语：多段圆环与饼图（SVG 弧）、堆叠面积、热力图网格。配色沿用 `paint(index)` 与 `--cost-*` 变量，保留键盘可读点位与无障碍读数。

### 预设

| 预设 | 组件 |
| --- | --- |
| 总览 | 余额与对账、累计费用趋势、按模型计费、按类别计费、额度占用、预留与结算、实时速率 |
| 模型与路由 | 按模型计费、按计费组成、有效单价、模型与类别交叉、排行、缓存命中与上下文、上下文构成 |
| 时间与强度 | 费用热力图、时段分布、累计费用趋势、每轮费用、逐请求速率、首字与耗时 |
| 会话与额度 | 额度占用、余额与对账、余额构成、暂停与等待会话、不可用会话、排行 |
| 构成与分布 | 按来源、每请求费用分布、未定价请求、搜索次数、按计费组成、上下文构成 |

## 右栏：实时计费流（含明细）

- 行粒度：一次预留、一次结算、一次重试、一次旁问、一次搜索各占一行，归属到会话与轮次。
- 分组小标题：按轮次或时间桶给出一行汇总（请求数、token、金额、耗时），可折叠。
- 在途行：`SpendLive` 的在途请求显示速率与预估，结算后原地替换为结算行。
- 明细视图：原明细表的按会话、按轮次、按时间、按请求四种分组、关键词搜索、来源与类别与未定价过滤、精确分批与 CSV 导出都并入右栏；右栏是唯一明细入口。
- 滚动：已在底部时跟随新行；上滚后停止跟随，显示未读条数与回到底部。
- 性能：虚拟滚动，只渲染可视区行，行高固定。

## 数据源与实时机制

1. 宿主账本在 `reserve`、`settle`、`usage.record`、`reset` 与暂停状态迁移处发出变更通知。
2. `spend-limit` 服务新增 `@Remote({ mode: 'stream' })` 的 `watch()`，按变更推送增量帧：新增或更新的 `SpendRequest`、新的 `historyRevision`、在途 `SpendLive`。
3. 客户端新增 `cost-stream` 资源协议：`open` 先给当前窗口内容，之后每次变更一帧；断线后按 `seq` 补齐缺口，不重复计费。
4. 增量帧进入统一 store 与聚合索引，左栏组件与右栏流共用。

兜底：宿主流式不可用时保留 `cost-history` 全量资源，按 `sessionSpendRevision` 变化只重取尾部页，节流间隔不变。

第一步已验证（2026-12-24）：

- 权限：`spending/sessionCost` 与 `spending/watch` 归为 `owner-only`，非所有者调用得到 `spending/owner-required`。
- 取消：客户端流取消与服务卸载走同一个 `finally`，释放账本订阅、变更监听与在途读数定时器；用例以 `return()` 收尾，未单独断言清理结果。
- 账本变更通知落在账本事务内：提交后发一次，只读不发；`watch()` 用版本计数合并变更，脏会话在出帧前取走。

第二步已实现（2026-12-24）：

- `packages/client/ui-settings-account/src/client/cost-ledger.ts` 提供 `CostLedgerStore`（按会话保存行、合并帧、计划整页重读）与 `CostIndex`（一次扫描产出时间桶、七种维度分组、派生汇总与每请求金额直方图，行可逐条折入折出）。
- `cost-stream.ts` 注册 `cost-stream` 资源协议：先取流的首帧作基线，再分页读全量历史，之后按帧只重取被点名的会话；持久修订变化而未点名会话时整页重读。
- `register-costs.ts` 在访问授权内创建账本、注册该资源，并把 `ledger` 注入组件钩子；组件与右栏改读这份账本属于第四到六步。

第三步已实现（2026-12-24）：

- `CostArcs.tsx` 提供多段圆环与饼图，`CostAreas.tsx` 提供堆叠面积，`CostHeatmap.tsx` 提供热力图网格；三者共用 `CostCharts.module.css`，配色沿用 `paint(index)` 与 `--cost-*`。
- 绘制规模有上限：圆环与饼图最多六个命名段，面积最多六条序列与一百二十个桶（超出按步长抽稀并保留最新桶），热力图最多十二行与二十四列；超出的部分并入一个汇总段、行或列。
- 三个原语都能用键盘取到数值：圆环与饼图逐段读数，面积读出聚焦桶的每条序列，热力图逐格可达。

第四步已实现（2026-12-24）：

- 宿主包 `packages/settings/costs` 提供 `configForms` 命名空间 `costs`，字段为 `preset`、`widgets` 与 `range`，组件、预设与档位词汇由客户端拥有；`docs/config-catalog.md` 与其中文版已登记。
- 客户端 `cost-layout.ts` 负责命名空间归一、纯编辑与写入队列；`CostGrid.tsx` 提供预设切换、指针与键盘排序、删除、尺寸与组件库面板；`CostTimeBar.tsx` 与 `cost-window.ts` 把档位与双滑块解析成组件、右栏与导出共用的一个窗口。

第五步已实现（2026-12-24）：

- 25 个组件按分类落在 `cost-widget-balance.tsx`、`cost-widget-models.tsx`、`cost-widget-time.tsx`、`cost-widget-sessions.tsx` 与 `cost-widget-mix.tsx`；目录、尺寸档位与五套预设（总览、模型与路由、时间与强度、会话与额度、构成与分布）在 `cost-widgets.ts`。
- 组件经 `cost-widget-props.ts` 读取共享账本索引与最新帧，不各自聚合，也不各自保存聚合状态。

第六步已实现（2026-12-24）：

- 右栏改为 `CostStream.tsx` 与 `cost-stream-model.ts`：四种分组、关键词与来源、类别、未定价过滤、精确分批、虚拟滚动（行高固定）、底部跟随与未读回到底部、在途行与 CSV 导出；右栏始终打开 `cost-stream`，只有流不可用时才读 `cost-history` 兜底。
- 删除 `CostLedger.tsx`、`CostDetails.tsx`、`CostAnalysis.tsx`、`CostOverview.tsx` 与 `tests/cost-views.client.spec.tsx`，`Costs.module.css` 随之裁剪；`CostSegments.tsx` 留作分段控件。
- `CostLedgerStore.replaceAll` 改为按会话累加各页再排序，同一会话的多页不再后页覆盖前页。
- 八语文案补 `cost.stream`、`cost.loaded`、`cost.loadEarlier`、`cost.unread`、`cost.backToBottom`。

## 性能约束

- 聚合预算：万笔记录下，一次窗口聚合与首帧渲染的耗时要实测并登记为门槛；建议聚合不超过 50 毫秒、单个增量帧处理不超过 16 毫秒，实测后校准。
- 增量不重建：单帧只更新受影响的桶与分组；窗口未变时不重新扫描历史。
- 渲染上限：趋势图超过点数上限时降采样；热力图固定为周几乘小时或模型乘类别的有限网格；直方图桶数固定。
- 右栏虚拟滚动：只渲染可视区行，行高固定，避免布局抖动；上滚时不跟随。
- 组件同时挂载：窗口变化只触发一次聚合；折叠或不可见的组件不渲染图表。
- 单一时钟：全局一个时钟源，按在途与运行状态决定刷新频率，不再每个组件各自计时。
- 导出：CSV 直接从 store 与当前窗口生成，不经过组件。

## 与工作区未提交改动的关系

明细表并入右栏后，工作区未提交的 `CostLedger.tsx`、`CostSegments.tsx` 与「轨迹／分析」双页签成为过渡实现。第六步重写右栏，删除 `CostLedger.tsx`、`CostDetails.tsx`、`CostAnalysis.tsx`、`CostOverview.tsx` 与双页签；`CostSegments.tsx` 保留为分段控件。

## 验收口径

- 流式回合中新产生的预留与结算在不手动刷新的情况下 1 秒内出现在右栏。
- 断线重连后补齐缺口，不重复计费。
- 全部组件、右栏与 CSV 导出共用同一份账本与同一份聚合索引，数值逐项一致。
- 万笔记录下切换时间档位与拖动滑块不卡死；单帧增量不触发全量重建；右栏只渲染可视行。
- 右栏能完成原有四种分组、关键词搜索、来源与类别与未定价过滤、精确分批与 CSV 导出。
- 组件可拖动、删除、手动添加；切换预设后布局正确；重启后布局与自定义状态保留。
- 时间档位与双滑块同时驱动全部组件与右栏。
- 圆环、饼图、面积与热力图在各自尺寸下可读，键盘与读屏可取到数值。
- 样式使用自己的视觉语言，不复用轨迹的表格与时间线。
- 八种界面语言齐全。

## 实现顺序

1. 账本变更通知与 `watch()` 流式方法，先验证权限与取消语义。（已完成）
2. 客户端增量账本 store、`cost-stream` 资源与统一聚合索引。（已完成）
3. 图表原语：多段圆环、饼图、堆叠面积、热力图。（已完成）
4. `costs` 设置命名空间、组件网格与时间条。（已完成）
5. 25 个组件。（已完成）
6. 右栏实时流与明细视图并入，CSV 导出移入。（已完成）

## 后续整理（future 分支）

- `cost-report.ts` 删除已无源码引用的 `chargesOf` 与 `rank`，连同 `tests/cost-report.client.spec.ts` 中只覆盖这两个导出的用例；`sum`、`buckets`、`metrics` 等其余导出不变。
