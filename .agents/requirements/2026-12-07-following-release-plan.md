# 下一版（2026.12.07 之后）范围草案

本文件登记 2026-12-07 当期版本之后要做的五件事。当期版本的进度在[下一版 TODO](2026-12-07-next-release-todo.md)，打包操作见[远端打包手册](2026-12-07-remote-packaging-runbook.md)。

## 一、升级内核到 0.2.3-alpha.4

DSH 上游的 `0.2.3-alpha.4`。做法沿用[内核升级](2026-11-24-dsh-kernel-upgrade.md)与 alpha.3 的合并记录：核对上游 tag 与提交、按内核跟踪策略比对 `kernel/` 下的冻结记录、重打 `dshu.patch`、复核四模式与破甲正文是否随上游变化、重跑 `verify:dshu-primary-modes` 与产品行校验。

前置：先确认 alpha.4 是否已发布并读出提交；未发布前只登记，不开始合并。

## 二、新对话的缺省模式选项

现状：新对话默认固定为缺省（原始约束 00.01），已有会话按锁定规则临时允许切换。

要加的是「新对话的缺省模式」三档选择，放在设置 → 模式的模式配置里，与「允许已有会话切换模式」并列：

| 选项 | 含义 |
| --- | --- |
| 始终缺省 | 当前行为，保持不变，作为默认值 |
| 上个对话（全局） | 新对话沿用最近一次对话使用的模式，跨工作区生效 |
| 上个对话（项目内） | 新对话沿用同一工作区内最近一次对话的模式；没有可继承的对话时回到缺省 |

实现要点：

- 继承来源是最近一次**成功的对话**（有用户消息的会话），不是被删除或空会话。
- 三档都是设置项，要进 `docs/config-catalog.md` 的生成范围；文案走 locale 字典，中英同步。
- 已有会话的模式锁定规则不变：这个选项只决定新对话的初始模式，不改变「已有会话要先临时允许切换」。
- 「项目内」以工作区为界；子智能体与派生的子会话不参与继承来源。
- 验收：三档各建两次新对话（同工作区、跨工作区），并覆盖空会话、已删除会话不作为来源；设置页切换后立即生效。

## 三、接受 PR #44（安全加固）

[#44](https://github.com/Water-Run/deepseek-harness-uncensored/pull/44) 由外部作者提交、AI 生成、单条提交、83 个文件，针对当前 main。评估结论是**真补丁但不宜整包合入**，按下面顺序拆开处理。

先合的三块（不改变 DSHU 默认行为）：

1. `session-reference` 的所有者校验：被委托的 principal 不能引用会话、拿不到候选列表。
2. `settings-controller` 的密钥脱敏：回执只报「是否已配置」，写回时保留未提交的密钥字段。
3. MCP OAuth 默认只认配置的服务器 origin，其余要 `oauth.additionalOrigins`。

随后两批，各带行为回归：

- **git 快照**（`workspace-changes`）：系统/全局 git 配置关闭、`core.fsmonitor` 关闭、索引固定，快照配置从随包的 `snapshot-metadata/<sha1|sha256>` 读；新增 sha256 仓库支持。要确认 `snapshot-metadata` 进了每个平台的安装包 `files`。
- **文件系统写入与网络入口**（`fs-local`/`fs-sandbox`/`subprocess`/`shell`/桌面）：workspace-write 的写删改放进受操作系统限制的子进程；shell 只继承最小环境；提权要求受托管进程树；桌面图片只读公网地址；配对按 IP 预留额度。

合入前必须跑的三条回归（都能在本机完成）：

1. 默认 `danger-full-access` 下 pwsh/bash 正常，提权命令不报 `SUBPROCESS_SPAWN_FAILED`。
2. `workspace-write` 下写/删/改名正常，缺 `sandbox-local` 或 `subprocess-local` 时报出预期的错误。
3. shell 里的 `HTTP_PROXY`/`HTTPS_PROXY` 按我们的预期可见——需要决定是否把代理变量显式加进 `dshEnv`，否则国内用户会在 shell 里失去代理。

顺带确认：该 PR 里对 `tsconfig.base.json` 三个重复键的去重、以及 `subagent/activation-policy.spec.ts` 过期文案的修正可以照收（该用例在当前 main 上本来就是失败的）。

## 四、MiniMax 的新安装/卸载程序（只登记）

MiniMax 正在做一版新的安装/卸载程序。登记为线索，等对方给出可评审的实现与验收口径后再评估是否替换现有 NSIS 安装器；当前版本继续使用现有 DSHU NSIS 安装器（原始约束「全新独立安装器」列入后续版本）。

评估时要一并回答：Windows 静默升级、资料保留、同版修复、卸载清理选项、macOS/Linux 的对应形态，以及是否与 `verify:desktop-sandbox` 和 `scripts/acceptance/real-usage.mjs` 的验收口径兼容。

## 五、补齐 PowerShell 递归删除保护的缝隙

2026-12-07 的第四次事故走的是 `ssh host "…"`：脚本里的 `$home = '…'` 只读赋值失败后，`Remove-Item -Recurse -Force $home` 落在远端整个用户目录上。现有保护在 `packages/shell/pwsh-local/src/command-preflight.ts`，它解析 DSHU 自己执行的命令源码；删除语句写在字符串里再交给 `ssh`、`pwsh -Command`、`Invoke-Expression` 时，AST 里没有删除节点，保护不会触发。

设计原则：这几层必须是确定性的静态检查，不靠提示词约束模型自律。外部依据是微软 PSScriptAnalyzer 的 `PSAvoidAssignmentToAutomaticVariable`——2018 年 6 月加入、默认启用，专门检测对自动变量的非法赋值；变量表按它的范围核对，不另起一套。

按执行顺序做三层：

1. **默认注入 `$ErrorActionPreference = 'Stop'`**。包装脚本在 `& { param([string]$dshSource); …; $dshSource }` 里执行命令，把这一行放在 `$dshSource` 之前：自动变量赋值从非终止错误变成终止错误，后面的 `Remove-Item` 不会继续执行。这次事故就是「赋值静默失败、脚本继续」造成的，这一层直接堵住错误传播。兼容性代价要单独核：依赖非终止错误继续的脚本会提前停下；现有用例 `continues after a script handles an expected error` 走 try/catch，Stop 语义下仍通过。README 与工具描述要写明这条默认值。
2. **自动变量赋值静态检查**。沿用 `command-preflight.ts` 已有的 AST 赋值扫描（`FindAll` 找 `AssignmentStatementAst`），把变量表扩到 PSScriptAnalyzer 覆盖的自动变量：`$HOME`、`$PSItem`、`$args`、`$input`、`$this`、`$Matches`、`$PSScriptRoot`、`$PSCmdlet`、`$MyInvocation`、`$PROFILE`、`$PSCommandPath` 等；大小写不敏感，支持 `global:`、`script:` 等 scope 前缀、`[string]` 转换、数组与 `Set-Variable` 形式。命中时消息沿用 `Cannot assign to read-only PowerShell variable …`。
3. **嵌套载荷**。删除或赋值写在字符串里、再交给 `ssh`、`pwsh -Command`、`Invoke-Expression` 时，AST 里没有对应节点。两条路：(a) 文本级规则——命令文本出现自动变量赋值片段且含二次解释动词，或出现 `$HOME` 与删除动词，直接拒绝，消息沿用 `Cannot assign to read-only PowerShell variable …` 与 `Recursive removal targets a protected directory …` 两个前缀；(b) 识别包装命令，把字符串载荷抽出来复用同一套 AST 检查。先落 (a)，(b) 作为后续收敛。

起草状态：文本级规则与两条 `executor.spec.ts` 用例（嵌套赋值、嵌套删除）写过一版但已还原，未提交。落地时三层一起做，避免只补一层。生成脚本里的正则要按模板字面量转义（`\\$`、`\\b`、`\\s`），否则反斜杠在生成时被吞掉，正则静默失效——起草时踩过这个坑。

验收：

- 事故回归：`$home = 'C:\…'; Remove-Item -Recurse -Force $home` 必须在赋值处终止，`Remove-Item` 不执行（默认注入 Stop 的用例）。
- 既有用例：字符串里出现 `literal $HOME = text` 仍允许；三条 pattern 用例的消息前缀不变。
- 新增用例：嵌套赋值、嵌套删除各一条，pwsh 7 与 powershell.exe 都拒绝。
- 文档：`packages/shell/pwsh-local/README.md` 与中文版、`tool-pwsh` 的工具描述写明这三层以及默认注入的 `$ErrorActionPreference`。