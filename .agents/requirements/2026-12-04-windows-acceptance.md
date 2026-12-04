# DSHU 2026.12.04.0 Windows x64 验收清单

本版把四个产品模式全部接回发行组合，并恢复逆向模式使用的内置 REA 引擎。安装包为未签名构建，对应 `product.json` 的 `2026.12.04.0` 与内核 `0.2.3-alpha.3`。

> 2026-12-04 下午的逐项功能检查与两轮修复共替换了四个构建。**以 `2026.12.04.4`（SHA-256 `35bd36d3…`）为准**，它是唯一一个已修完登记缺口的构建，详见[逐项功能检查](2026-12-04-release-feature-check.md)。

## 打包前的门禁

| 检查 | 结果 |
| --- | --- |
| `pnpm run verify:dshu-primary-modes` | 通过：可见 `standard, security, reverse, writing`，隐藏 `ptc, minimal`，无缺失、无多余 |
| `pnpm run verify-runtime-closure` | 通过：6 个 agent 预设、204 个工作区包构成闭合运行时图 |
| `verify-cordis-config` | 通过：475 个配置文件 |
| `verify-default-product-isolation` | 通过：400 个 Web 组合插件，无实验包泄漏 |
| `verify-package-dependencies` | 通过：115 个包符合发布依赖策略 |
| `check-workspace-constraints` | 通过 |
| `pnpm run typecheck` | 通过：5 项 |
| `pnpm run build` | 通过：11 项 |

打包自身还会运行打包运行时烟测：读取 Host 注册表与新会话选择名单，要求四个产品模式齐备、默认项为缺省、`ptc`/`minimal` 只注册不可选，并断言 `nativeAnalysis` 为真（REA 服务已挂载）。

## 安装验收

1. 在干净的 Windows Sandbox 或独立资料目录安装，记录安装包路径、SHA-256 与安装时间。
2. 启动后确认窗口可见、可交互，无启动错误页；关于页显示的 DSHU 版本为 `2026.12.04.0`，内核来源为 `0.2.3-alpha.3`。
3. 与官方 DSH 同机并存：两个产品的程序标识、CLI、用户目录互不覆盖。

## 模式验收

1. 新会话的模式菜单依次为缺省、网安、逆向、写作，默认缺省；菜单里不出现 PTC 与极简。
2. 每条模式各发一条消息确认可用，再确认发出后模式锁定、设置里的「允许已有会话切换模式」行为不变。
3. 历史兼容：打开一条预设 ID 为 `ptc` 或 `minimal` 的旧会话，确认仍能启动且不被提升到主菜单。

## 网安模式

1. 每次启动后首次选择网安会先要求确认责任说明；未确认时选择被拒绝，确认后可进入。
2. 会话内可用攻防手册技能、全量工具、独立代理设置页与 `.security/` 案件记录。
3. 案件记录可生成 Markdown 报告，审阅过的备注能存进记忆。

## 逆向模式

1. 设置 → 模式 → 逆向：连接检查能启动临时 REA 进程并报告版本与工具数，随后关闭。
2. 会话内 `rea_tools` 能按关键词发现工具；启用具体名字后，这些工具进入本轮的工具目录。
3. 该会话必须为完全访问权限，否则 `rea_tools` 直接说明原因而不启动进程。
4. 关闭 REA 后，已启用的 `mcp__rea__*` 工具从后续请求中消失。
5. 打开一个真实样本，确认 REA 引擎实际执行的路径为安装目录下 `app.asar.unpacked/dsh/node_modules/rea-agents/scripts/rea.mjs`。

## 其余既有功能

1. Office：三种调用（渲染、转换、表格重算）显示专用工具行，带文件入口与可展开结果。
2. 旁问与随问：底栏在首个回答前显示零值；清空与恢复可用。
3. 余额与额度：充值/增额在曲线上是一次垂直跳变；额度提示、暂停与恢复跨窗口可用。
4. 记忆与预测：范围与删除、预测的接受与取消。
5. 写作资料：选择、修改、重开，以及压缩后仍能读回。
6. 插件、语音、关于与更新：插件设置在设置内集中入口；更新走本仓 Release。

## 本轮未覆盖、留待后续的部分

合并时保留旧版内容的逐路径核对已完成，未修的缺口列在[逐路径核对](2026-12-04-retained-source-audit.md#待处置缺口)。其中与本次安装验收直接相关的是两项：桌面帧转发链路（`apps/desktop-host/src/index.ts` 未解析 `--frame-receiver-path`）与桌面更新渠道解锁（设置文档缺 `channelUnlocked`，渠道选择行不显示）。这两项不影响四模式与 REA 的使用。

已知既有测试失败（与四模式无关）：`packages/bundle/web-app` 32 项、`packages/preset/agent-preset-registry` 4 项，以及 `plugin-manager`、`workspace-files`、`ssh`、`session-log-export`、`liveshare` 共 25 项，对应[逐路径核对](2026-12-04-retained-source-audit.md#已知的既有测试失败)。

## 安装包

| 项 | 值 |
| --- | --- |
| 文件 | `apps/desktop/.desktop-build/targets/win-x64/unsigned-artifacts/runs/2026-12-04T04-27-32.534Z-pJk880/deepseek-harness-uncensored-2026.12.04.0-win-x64-unsigned.exe` |
| 大小 | 452,344,522 字节 |
| SHA-256 | `c957299ef389e1e7e8833e6c6944cab9ce2b019d4f5fadc513e5fb9a7e1fb922` |
| 签名 | 未签名（`--unsigned`） |
| 随包 | `latest.yml`、`.exe.blockmap` |
| 打包记录 | `apps/desktop/.desktop-build/packaging-runs/2026-12-04T04-27-32.534Z-pJk880` |
| 打包耗时 | 1,620 秒（26 个阶段全部成功） |

打包过程自带的验收：

| 阶段 | 结果 |
| --- | --- |
| `runtime:smoke` | 通过。新会话选择名单 `standard, security, reverse, writing`；`ptc`、`minimal` 只注册不可选；默认项为缺省；`nativeAnalysis` 为真；Office 技能加载与 DOCX/XLSX/PPTX 转 PDF、图像渲染、转换、重算全部通过 |
| `verify-windows-installer-blockmap` | 通过 |
| `smoke-packaged-runtime` | 通过 |
| `windows-sandbox-acceptance` | 通过（Windows Sandbox，安装返回 0、启动器存在、启动成功、窗口可见且可响应）。无障碍树含“新建会话”“选择工作区”“缺省”“完全权限”“DeepSeek-V4.1-Flash / Max” |

安装包为本轮源码产出的第一个 `2026.12.04.*` 构建。打包时工作树含未提交改动，打包记录里 `dirty` 为 `true`。
