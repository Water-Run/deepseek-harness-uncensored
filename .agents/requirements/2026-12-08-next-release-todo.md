# 下一版 TODO 与进度台账（`v2026.12.07.0` 之后）

这是 `v2026.12.07.0` 之后下一个正式版的唯一勾选台账，发布前完成第一至十一节的开发与适用验收，并执行第十二节的发版前检查。线上校验、哈希回填和 Issue 回复在发布后完成。范围与理由见[下一版范围定稿](2026-12-07-following-release-plan.md)，发布门见[发布定义](../HANDOFF.md#发布定义强制)与[发布事故复盘](2026-12-06-release-failure-review.md#发布流程按顺序执行跳步即缺陷)。

## 零、基线

### 已发布：`v2026.12.07.0`（本版不重复）

| 项 | 事实 |
| --- | --- |
| 标签 | `6b294b52`（2026-12-07 14:52） |
| 附件 | 12 个：五个安装包、macOS 更新 ZIP 与两个 blockmap、四个 `latest*.yml`，全部 unsigned |
| 出包提交 | Windows x64 出自 `723b3cee`，其余四个出自 `6b294b52`，只差文档 |
| 版本身份 | DSHU `2026.12.07.0`、DSH `0.2.3-alpha.3`、REA `7.0.0`（274 工具）、Kuna `1.1000`、dsh-purge `1.7.26` |
| 已交付 | REA 7.0.0 与随包 Kuna、dsh-purge 1.7.26、#40/#42 插件列表同步、#39 团队模式子智能体、#37/#31 无界面导出 |

当前候选 `2026.12.12.0`。见[简版 Release](../../发布稿/Release-下一版.md)与[逐项核查](../../发布稿/更新核查-2026.12.12.0.md)。

### `main` 上已合入但未进任何安装包（本版随包交付）

| 提交 | 内容 | 备注 |
| --- | --- | --- |
| `3238e1c297` | 修复 Daybreak 扫描发现的权限和凭据问题 | byjoey。12-07 13:34 从 `723b3cee` 分出，12-08 11:30 随 `1140cdd7a9` 合入 `main`；不在标签 `6b294b52` 内，也不在 Windows 包基线 `723b3cee` 内。改动覆盖桌面 `browser-guests`／`file-actions`、`settings-controller`、`remote-connection` 配对、`session-reference`、`workspace-changes` 快照元数据，并新增 `docs/upgrade-guide/v0.2.3-alpha.3/security-boundaries/` |
| `7680331fb2` | 安装器与卸载器界面重做，运行中提示可关闭应用 | **2026-12-11 延至下一版**：远端分支 `next/installer-ui`（`9cf71e7f81`）保留完整实现，`main` 以 `fe07718920` 回退至 `v2026.12.07.0` 安装器与卸载器（保留 `#48` Kuna 文件检查） |
| `e1e8b386b2` | README 与 `product.json` 同步到 2026.12.07.0 | |
| `9adf5d6a92` | PR #44 第一批：会话引用、设置回执与 MCP OAuth 收口 | byjoey |
| `2f39658ac9` | PR #44 第二批：子进程环境基线与工作区快照隔离 | byjoey |
| `1bb3252ff4` | PR #44 第三批：网络入口、配对名额与代理凭据 | byjoey |
| `639548a4b5` | 版本基线对齐到 2026.12.07.0 | |
| `1140cdd7a9` | 合并 PR #44，保留当前树，暂缓项未引入 | 同时合入 `3238e1c297` |
| `66b671816c`、`34b2a4f8c6`、`8cd3d006b6`、`d7964bb3f8`、`d8b11dcd26`、`0fa2eed5f3`、`69f4b9e8f2` | 五个安装包出齐、发行说明与 Issue 回复草稿、发布、发布页、范围定稿、台账回填 | 标签之后的文档与发布记录，不改变包内容 |

### 上一版未收口（并入本版）

上版未完成的真机验收并入[本版五包验收](#十二发版)，不再对旧版重复计数。

- [x] `node scripts/acceptance/verify-release.mjs --tag v2026.12.07.0` 全 PASS，并把哈希回填到发行稿与发布记录。2026-12-11 实跑 9/9 PASS，已按 `Release-2026.12.05.0.md` 格式补录 [Release-2026.12.07.0.md](../../发布稿/Release-2026.12.07.0.md)。[核对记录](2026-12-11-prompt-and-candidate-verification.md#二基线-v202612070-发布校验与回填台账零3)
- [ ] Kuna 在实包上对 x86-64 PE 出伪代码（真机、带 key）。（2026-12-11 确认跳过旧版复跑，直接对本版新安装包执行。）
- [x] 上一版关联 Issue 已关闭，含 2026-12-08 关闭的 #29。知识层出包后回复 #29 的待办见第八节。[关联 Issue](../HANDOFF.md#关联-issue)
- [x] 新收两条 issue 已按 2026-12-10 处理：#49（Linux 粘贴图片 SIGSEGV）改为 Linux 安装版用随包独立 Node 启动 Host（运行时随之解包到 `app.asar.unpacked`，CLI 同步），并把附件往返并入打包 smoke；#46（`deepseek1017` 不显示价格）判定为非缺陷，追加说明后关闭。根因、改动与验证见[Issue 收口](2026-12-10-issue-replies.md)。Linux 真机粘贴与 `read_image` 待下一版安装包复验。

## 一、删除保护（先做）

- [x] 核对 `packages/shell/pwsh-local/src/index.ts` 的默认注入顺序：`$ErrorActionPreference = 'Stop'` 在源命令与 preflight 之前，事故语句不得执行到 `Remove-Item`。argv 断言确认 `Stop` 位于源命令之前。
- [x] 写事故回归用例：`$home = 'C:\…'; Remove-Item -Recurse -Force $home` 在赋值处终止，`Remove-Item` 不执行。用例的删除目标是临时哨兵文件，不是 `$home`，pwsh 7 与 `powershell.exe` 都在赋值消息处退出且哨兵仍在。
- [x] 扩 `command-preflight.ts` 的自动变量表到 PSScriptAnalyzer `PSAvoidAssignmentToAutomaticVariable` 覆盖集（补 `$args`、`$input`、`$this`、`$Matches`、`$PSScriptRoot`、`$PSCmdlet`、`$MyInvocation`、`$PROFILE`、`$PSCommandPath`），大小写不敏感、支持 scope 前缀、`[string]` 转换、数组与 `Set-Variable`。
- [x] 加嵌套载荷文本规则：只对用户命令做判断，不扫描后来拼进同一条 `-Command` 的预检脚本。命令文本同时出现自动变量赋值片段与二次解释动词（`ssh`、`ssh.exe`、`pwsh -Command`、`powershell -Command`、`Invoke-Expression`），或在同一二次解释文本里出现 `$HOME` 与删除动词即拒绝；`pwsh`／`powershell` 的 `-EncodedCommand` 与 `-enc` 因载荷不可读而拒绝。消息沿用两个既有前缀，赋值优先于删除。直接的较窄 `Remove-Item "$HOME/…"` 仍按原 AST 规则放行。
- [x] 补两条用例：嵌套赋值、嵌套删除，pwsh 7 与 `powershell.exe` 都拒绝；既有用例 `literal $HOME = text` 仍允许。
- [x] 嵌套判断放在 JavaScript 正则字面量里，避免模板字符串把 `\b` 吃成退格。单测证明 `ssh` 拒绝、`mysshhost` 不拒绝，且较窄 `$HOME` 删除即使预检脚本自身含有 `return $HOME` 与 `Remove-Item` 也不会被当成嵌套载荷。`ssh host '$home = ''C:\build\marker'''` 被拒绝，不含 `$` 的 `home =` 仍允许。`executor.spec.ts` 在 `--testTimeout 20000` 下 112 通过、1 跳过，pwsh 7 与 Windows PowerShell 5.1 都覆盖。
- [x] 文档：`packages/shell/pwsh-local/README.zh.md` 与英文版、`tool-pwsh` 工具描述写清三层与默认注入的 `$ErrorActionPreference`。工具目录与三份已录工具 schema、Windows 子智能体系统提示里的同一句已改写。
- [x] 落实操作约束：任何清理脚本不得用 `$home`、`$host` 等自动变量命名路径，不得把递归删除写进跨机或二次解释的命令字符串。约束写进 pwsh-local 中英 README；本轮用例的删除目标是临时哨兵，不是自动变量。

2026-12-10 补验：FullLanguage 按用户源码中的实际调用判定嵌套命令，ConstrainedLanguage 保留对可疑嵌套输入的整段检查。pwsh 7 与 Windows PowerShell 5.1 均在真实子进程中验证普通嵌套调用和临时文件清理，并以无网络的 SSH 替身验证拒绝发生在派发之前。本地与沙箱执行器合计 139 项通过、3 项跳过，持久终端 Loader 用例及 6 个无密钥会话回放通过。

## 二、安装器与卸载器收尾（2026-12-11 决定延至下一版）

2026-12-11 操作者确认将安装器与卸载器界面重做（`7680331fb2`、`b76b78defc`）移至下一版：完整代码保留在远端分支 `next/installer-ui`（`9cf71e7f81`），`main` 以 `fe07718920` 回退至 `v2026.12.07.0` 旧安装器与卸载器，保留 `#48` 替换目录前的 `kuna.exe` 非空普通文件检查；`docs/user/guide/dshu.md` 与 `发布稿/Release-下一版.md` 同步恢复旧卸载器表述。本节 5 项界面重做真机验收随该分支延至下一版，不再阻塞本版发版。

- [x] 进度页黑化动画：白底黑鲸的 DSH 图标被墨迹三次进攻、三次被顶回，第四次从四周合围染成黑底白鲸的 DSHU 图标；终帧直接取 `icon.svg` 自身的矩形与渐变，鲸鱼全程不动，边缘带软边渐变、投影、高光与涟漪。动画按安装进度推进，欢迎页与完成页静态显示终帧，进度到 96% 时浮现 Slogan。`pnpm --dir apps/desktop run test:installer` 在最终条带上复跑通过（run-Pp09yo，en_US 与 zh_CN 各 17 项全 PASS）；此前 zh_CN 目录失败对话框标题的一次失败未复现，判定为 UI Automation 读取时机的偶发。该脚本只构建并冒烟 en_US 与 zh_CN，另外六个语言 JSON 只过键与占位符校验。（已保留于 `next/installer-ui`）
- [x] 运行中提示弹窗：先装 `ui::FrameProc` 再套 DWM 边框，客户区不再被系统标题栏吃掉；标题与说明各留两行，按钮不再溢出，冒烟脚本的点击坐标同步。（已保留于 `next/installer-ui`）

- [x] Windows x64 出未签名真包并核对 `$PLUGINSDIR`：主安装器里有 `tile-story.png`（877454 字节）与 `window-frame.dll`，卸载器里有 `whale.png`（3394 字节）与 `window-frame.dll`；`blue` 的说法随 `tile-blue.png` 移除作废。本机默认工具集 14.51.36231 缺 x64 Spectre 库，出包须带 `MSVCPreviewEnabled=true` 选 14.52.36629。
- [x] Windows Sandbox 实装候选 `2026.12.10.1`，8 个步骤全部通过，首次启动出现可响应的本地化工作区。旧候选缺失 `@deepseek-ai/dsh-web` 的失败记录保留在[原检验](2026-12-10-selected-verification.md)。[修复后 EXE 的 SHA-256 与沙箱回执](2026-12-10-desktop-regressions.md#windows-x64-成品)
- [x] 本版不交付界面重做（延至下一版，分支 `next/installer-ui`）：覆盖升级/同版重装/跨目录替换、静默更新与数据保留、运行中提示三分支、卸载三页与 8 语言 × 明暗 × DPI 视觉矩阵在恢复界面改动后验收。保留分支已经是主线祖先，直接合并不会恢复回退的内容。
- [x] 把 `--uninstall-only` 的卸载检查并进默认验证，或写进[远端打包手册](2026-12-07-remote-packaging-runbook.md)当必做步骤。2026-12-09 写进手册第六节。
- [x] `docs/user/guide/dshu.md` 与 `发布稿/Release-下一版.md` 已随 `fe07718920` 同步回旧卸载器数据清理提示表述，并保留 `#48` Kuna 文件检查说明。
- [x] 已登记 MiniMax 新安装／卸载程序。本版沿用 NSIS。[范围定稿](2026-12-07-following-release-plan.md)

## 三、提示词与去实验性

- [x] 网安 persona（`packages/bundle/web-app/presets/security.patch.yml`）改成规定动作：每轮至少一条真实命令或请求，结论必须有实跑证据，能用工具取的事实不靠猜。
- [x] 网安手册（`packages/skill/skill-playbooks/assets/security`）补对应动作要求，避免 persona 与手册打架。七份手册与人格前缀使用同一句。
- [x] 逆向 persona（`presets/reverse.patch.yml`）把积极性扩到整轮：结论落到 `open_binary`／字符串／过程／交叉引用的实际调用，推测与已验证分开写。首轮 `rea_tools` 那句保留。
- [x] 逆向手册（`assets/reverse`）同步。八份手册与人格前缀使用同一句。
- [x] 写作 persona（`presets/writing.patch.yml`）与 `assets/writing` 的 writing-craft／voice／scene 手册提高文学质感：场景优先、具体胜抽象、对白带潜台词、句子长度随张力，压制总结式结尾与情绪概述。三份手册与人格前缀使用同一句，并各自补了交稿前要删掉的句子。
- [x] 重录受影响的无密钥快照，核对 `test:snapshot` 与两端 SDK 期望输出。2026-12-11 实查：`6a1c8aaa25` 未改动 `core/session`、`agent-loop` 或两端 SDK 协议，现有 `snapshots/` 无场景挂载三模式预设；DSHU 自有 8 个 headless 快照、语料校验 3/3、手册与预设测试 21/21、`web-app` 40/40、TS SDK 当日通过 495/497（两条名称差异已在第十二节修复）、Python SDK 通过 136/136；`scripts/snapshots/python-sdk-single-exe/` 经操作者确认保持原样跳过。[核对记录](2026-12-11-prompt-and-candidate-verification.md#三无密钥快照与两端-sdk-核对台账三1)
- [x] 带 key 的真实会话各一次，记录改动前后的工具调用次数与成稿对比。2026-12-11 在隔离工作区完成网安（不限步 11→17 次、限 5 步首轮先跑实测命令）、逆向（8→6 次，开篇交代 `open_binary`/`binary_overview`/`list_strings` 并分段区分已验证与推测）、写作（0 工具，具体动作开篇、克制潜台词与动作收尾无总结）。[对比记录](2026-12-11-prompt-and-candidate-verification.md#四三模式带-key-真实会话改前改后对比台账三2)
- [x] 删 `README.md` 第 74 行、第 115 行的 `![实验性]` 徽章，保留第 33 行的徽章说明；核对用户手册与其他页面没有掉队表述。两枚徽章已删；`发布稿/项目介绍.md` 第 17、19 行的「实验性的」定语一并去掉（第 23 行「实验性的设定集」属写作资料，未动）；`docs/user/guide/dshu.md` 与 `website/` 无掉队表述。同轮加固案件记录：Host 新增 `deleteCase` 与 `already-exists`／`mismatch`／`referenced` 三个失败码、列表 `truncated` 标记、以目录名为寻址权威；客户端新增案件删除确认、新建名称预校验、发现证据点选、报告复制、冲突后重读保留已输入内容；`casefile.mjs` 改最大后缀编号、`init` 不覆盖、slug 拒绝 `.`／`..`、证据 kind 读 `--kind`、写入前检测并发外部修改。

## 四、旁问与会话面板按钮对换

- [x] 对换 `conversation.session.header.utilities` 里 `side-question`（100）与 `session-panel`（-10）的 order，其余项相对顺序不变：`side-question` 为 -10、`session-panel` 为 100，共享（-7）与计划任务目录（-5）不动；`ui-session-panel` 与 `ui-commands` 两个包的测试全通过。
- [x] 改两处「The first utility」注释与相关断言（`ui-session-panel`、`ui-commands`）：`ui-session-panel` 的注释与 order 断言写最后一位，`ui-commands` 的注释与 order 断言写第一位；两个包的中英 README 同步并重录双语配对。
- [x] 已在 1440、390 px 核对按钮顺序、宽度和点击命中。[标题栏检验](2026-12-10-selected-verification.md#9四项客户端检验通过)

## 五、PR #44 剩余项

三批与版本基线已合入 `main`（提交见零.2），尚未进任何安装包，随本版首次交付；PR 本身以 `1140cdd7a9` 记为已合并，保留当前树，暂缓项未引入。作者 byjoey。

已合入内容：

- [x] 合入 `session-reference` 所有者校验：被委托 principal 不能引用会话、拿不到候选列表。
- [x] 合入 `settings-controller` 密钥脱敏：回执只报是否已配置，写回保留未提交字段。
- [x] 合入 MCP OAuth 只认配置的服务器 origin，其余要 `oauth.additionalOrigins`。
- [x] 合入 git 快照批：系统/全局 git 配置关闭、`core.fsmonitor` 关闭、索引固定、随包 `snapshot-metadata/<sha1|sha256>`，补 sha256 仓库支持；打包产物是否带 `snapshot-metadata` 在十二-3 复核。
- [x] 合入网络入口与凭据：桌面主进程图片只读公网地址、会话代理客户端带租约凭据、配对按 IP 保留名额。
- [x] 接收 `tsconfig.base.json` 去重与 `subagent/activation-policy.spec.ts` 过期文案修正。
- [x] 在 Windows Sandbox 安装 12 月 8 日候选并带真实 key 复验。完整访问的 PowerShell、Git Bash 及显式权限请求成功，工作区写入、删除、改名和代理变量可见性通过。分别缺少 sandbox 和 subprocess 时，启动以状态 1 结束并点名缺少的服务。[安装版回执](2026-12-10-selected-verification.md#11pr-44-windows-安装版回归)
- [x] 复核两处 Windows 补丁的长期形态：`GIT_CONFIG_GLOBAL` 用 `NUL`、快照集成用例超时放宽到 20 秒（随 `2f39658ac9` 合入）。2026-12-09 在本机确认 Git for Windows 对 `\\.\nul` 返回 128（`unable to access '\\.\nul': Invalid argument`），对 `NUL` 返回 0。`GitRunner` 仍按平台选择 `NUL` 或 `os.devNull`，并新增用例锁定 `git config --global` 不读到用户全局配置、也不出现 `Invalid argument`。四个快照文件的 `vi.setConfig({ testTimeout: 20_000 })` 保留：一条快照会拉起几十个 git 进程，Windows 进程启动超过默认 5 秒。
- [x] 复查独立失败。文件操作原有 3 条失败已定位到测试装配，补齐后 4 条均通过。子智能体工作目录错误已保留 `INVALID_CWD` 与脱敏消息。[定向检验](2026-12-10-selected-verification.md) · [修复回归](2026-12-10-desktop-regressions.md#工作目录与-cua)

## 六、新对话缺省模式三档

- [x] 定设置项与存储位置（模式配置里，与「允许已有会话切换模式」并列），默认「始终缺省」。
- [x] Host 侧实现继承来源：最近一次成功对话（有用户消息、未删除），排除空会话、子智能体与派生会话，项目内按工作区。
- [x] 三档进 `docs/config-catalog.md` 生成范围，文案走 locale、中英同步。
- [x] 三档设置经 Web 界面切换，两个项目每档各创建两次，共 12 个不同新会话。验证即时生效及空会话、已删除会话排除。[新会话模式检验](2026-12-10-selected-verification.md#9四项客户端检验通过)

## 七、内核：变更项引入

- [x] 2026-12-12 确认并适配 alpha.4 的 24 组功能和 K1–K5。8 组暂缓。已完成源码核对，实机与安装包验收仍按第十二节执行。[分组验收与回归记录](../../kernel/0.2.3-alpha.4/integration.md)

- [x] [内核跟进策略](2026-12-01-kernel-tracking-policy.md)已于 2026-12-08 修订，按上游 alpha 逐项引入。
- [x] 已按包与 `type(scope)` 列出 alpha.3 至 alpha.4 的候选。区间共 737 个提交，扣除 125 个合并提交后是 612 项。[候选清单](../../kernel/0.2.3-alpha.4/candidates.tsv) · [变更与 DSHU 影响](../../kernel/0.2.3-alpha.4/review.md)
- [x] 初筛时逐项分诊余下 592 个提交，建议引入 25 个（15 组，I01–I15）、跳过 100 个、待定 467 个。2026-12-11 已将全部 15 组（25 个上游提交）引入 `main` 并通过 5 门 `typecheck` 推送至 `origin/main`（`9cf71e7f81`），累计引入 33 个上游提交。原 467 个待定提交与 112 个跳过项纳入本次复核。[分诊与引入记录](../../kernel/0.2.3-alpha.4/triage/README.md) · [当前实际引入记录](../../kernel/0.2.3-alpha.4/source.json)
- [x] 候选准备与已发布数据校验支持 `source: "introduced"`，按 DSHU 提交选树。已覆盖独立上游分支、重复条目、未提交清单及构建身份不符。
- [x] 已逐项适配六项行为并分别推送。复制菜单沿用已有实现，补真实 HTTP 原生剪贴板回归。[六项记录](../../kernel/0.2.3-alpha.4/review.md#本轮引入)
- [x] 根、CLI 和工作区共 448 份内核清单同步 alpha.4，`product.json` 指向 `da0d984253`。桌面与 CLI 的产品版本见第十二节。
- [x] `verify:dshu-primary-modes`、`verify:dshu-product-rows` 及锁定提示词片段校验通过。
- [x] Session 格式仍为 4。父子会话回放已适配 DSHU，JSONL／SQLite 的迁移及旧数据读取、TS 和 Python SDK 定向检查通过。
- [x] 本批六项与现有缺陷已对照。子智能体停止诊断与已修复的工作目录错误分属不同阶段；复制菜单已有等价实现。之前的 Windows 缺包及 Linux 图片问题另有成品回执。

## 八、Seep 知识层（#29 下半）

- [x] 新包 `packages/skill/seep-knowledge` 与 `seep-knowledge.lock.json`（上游提交 + 逐文件 sha256）。
- [x] `scripts/sync-seep-knowledge.mjs` 提供 `--check`/`--ref`，做法同 `sync-armor-core.mjs`。
- [x] 收入纯文本：知识库 293 篇、`re_pattern`、softseep 方法论 10 篇、exe-reverse 39 篇（MIT）；不收脚本、MCP 服务、jadx/apktool/radare2/JRE。
- [x] 自写入口技能：跳过上游 G-Auth 授权确认，把 `seep_*` 与 Pi 路径映射到 REA 与本仓工具。
- [x] 工具 `kb_search`／`kb_read`：Node 实现，首次调用建索引，上限进 Config。
- [x] 登记齐全：`tsconfig.base.json`、`tsconfig.host.json`、`web-app` 依赖、`scripts/release/families.ts`、`PRODUCT_ROWS`、README 中英、locale、`THIRD_PARTY_NOTICES.md`、`product.json`、逆向预设 `customSkillDirs`。
- [x] 验收：锁与检索排序单测（本包 25 条 + 产品行 6 条全绿）、`verify:dshu-product-rows` 通过。
- [x] 关于页与用户说明：应用内关于对话框和桌面关于文本在有 Seep 记录时列出提交，并写明随包的是参考文本（知识库、softseep、exe-reverse 的篇数与 GPL-3.0／MIT），不含 MCP 服务、jadx、apktool、radare2 或 JRE。`product.json` 的 `seep` 经 `client-build-environment` 写入 `DSH_CLIENT_SEEP_*`。`docs/user/guide/dshu.md` 写明这些文本只挂逆向预设，用 `kb_search`／`kb_read` 检索。未打开实机关于窗口核对亮暗主题。
- [x] 2026-12-10 包级验收通过。按发布打包器使用的 `pnpm pack` 生成真实 tgz，将其单独解包后运行桌面 `verifyDeclaredEntries`，核实 `lib/index.js`、343 篇文本、3 份许可证、入口技能及锁文件。补充同步说明后的检查包共 364 个常规文件，1,863,026 字节，SHA-256 为 `9f3cd8a185eac2cb5ae1dbb8353cab0d7c12bf3a21886337c617c900f7b654f6`。逐文件复核确认仅 README 双语文档与配对记录有变化。旧 Windows 运行时整包缺失，已验证新检查会拒绝。自定义资料目录的链接处理见[迁移说明](../../docs/upgrade-guide/v0.2.3-alpha.3/seep-asset-directories/guide.zh.md)。
- [x] 本地同步按指定 ref 的 Git 对象读取。隔离测试覆盖检出提交与选定标签不同、工作区含未提交或未跟踪文件、上游文件树截断、文章链接、缺少许可证和目标目录联接。同步、资料索引、桌面包检查与产品挂载检查共 54 项通过。
- [x] Debian x64 完整候选 `2026.12.10.1` 的 `runtime:declared-entries` 通过，核实 Seep 上游提交、346 个文件与入口技能。[打包回执](2026-12-10-desktop-regressions.md#linux-x64-成品与-seep)
- [ ] 出包后回复 #29 的下一半。

实现记录：上游许可证为混合，知识库与 softseep 随仓库为 GPL-3.0、exe-reverse 为 MIT，包 `license` 取 `GPL-3.0-or-later` 并列入 `verify-dsh-package-licenses.ts` 的 `FORK_MODULES`；工具插件与入口技能只挂逆向预设 `reverse.patch.yml`，不进全局 bundle；同步脚本不删文件，stale 由 `--check` 报错。

## 九、dsh-purge 检查

- [x] 2026-12-12 运行 `node scripts/sync-armor-core.mjs --check`，4 个片段均与锁定的 `v1.7.26` 一致。
- [x] 2026-12-12 核对[上游最新发行版](https://github.com/kingcharleslzy-ai/dsh-purge/releases/latest)，仍为 11 月 30 日的 `v1.7.26`。Community 压缩包的 SHA-256 与本仓库锁定值一致，保留现有版本。

## 十、写作资料界面（`ui-mode-materials`）

- [x] 行改为「复选框 + 标题按钮 + 路径 + 操作」：点标题打开阅读器，选中行带模式色描边与淡底，缺失文件禁用并说明原因。
- [x] 分组头显示数量与组级「全部使用／全部停用」；空分组改虚线卡片，自带该类别的新建入口。
- [x] 新增阅读器对话框：渲染／源代码切换（`MarkdownText` 与原文），空正文给出提示，可直接转入编辑。
- [x] 编辑器正文加「编辑／预览／分栏」三视图，未保存时显示标记；新建对话框类别改分段控件，文件名带规则提示与 `story/<类别>/<名称>.md` 落盘路径预览。
- [x] 工具条改为「已启用 n/m 份」，新建按钮带加号图标；`Field` 的提示文字移出 `<label>`，不再进入控件可访问名。
- [x] 新文案全部进 `locales.ts`（en + zh），README 中英同步并重录配对；新增 9 条行为测试，本包 20 条全绿，typecheck 5 门、oxlint、`verify-client-ui-i18n` 均通过。
- [x] 在 1440 和 390 px 的实际 Web 应用检查亮、暗主题，覆盖阅读器、编辑分栏、缺失文件及空分组。[写作资料检验](2026-12-10-selected-verification.md#9四项客户端检验通过)

## 十一、客户端工作区选择器搜索框

应用里的工作区搜索是坏的：选择器顶部只剩一个居中的放大镜，没有占位文字、点不进输入框，打字也看不出在过滤（2026-12-09 截图）。根因在 `packages/client/ui-primitives/src/client/Menu.module.css` 的两条历史遗留规则：`SearchField` 的根节点是 `div`，`Menu` 把 `.search` 与组件自己的 `.field` 同时挂在这个根上，于是 `.search > span` 命中的是放大镜 `<span class="leading">`；它的特异性 `(0,1,1)` 高于 `.leading` 的 `(0,1,0)`，图标被撑成整行宽，`flex: 1` 的输入框只剩 0 宽。同一文件还缺 `Menu.tsx` 引用的 `.searchRows`：行区没有收缩下限，工作区多到卡片封顶时内容会顶出卡片而不是在固定 footer 下方滚动。

- [x] 删掉 `.search` 与 `.search > span`，`Menu` 不再给搜索框根节点传 `className`，`SearchField` 去掉同名形参；搜索框内部尺寸继续由 `SearchField.module.css` 负责（该组件只被 `Menu` 使用，未从包入口导出，删形参不影响外部）。补 `.searchRows` 的 `flex: 1 1 auto` 与 `min-height: 0`，卡片封顶时 `.viewport` 在固定 footer 下滚动。
- [x] CSS 源级回归 `packages/client/ui-primitives/tests/search-field-styles.client.spec.ts`：`Menu.module.css` 不得对搜索槽位的后代写任何选择器，`.leading` 保持 14px、`.input` 保持 `flex: 1`／`width: 0`，`.searchRows` 保持可收缩。判定对 `HEAD` 版样式跑同一段逻辑会命中 `.search` 与 `.search > span`，规则有效。`vitest` 三个文件 22 条用例通过（含工作区选择器 18 条），`tsc -b packages/client/ui-primitives/tsconfig.json` 与 oxlint 通过。
- [x] 实际 Web 应用验证过滤、清空、中文无匹配提示、方向键、Esc 和焦点归位。长列表滚动时添加入口固定；Grep 工具行可展开查看匹配。[工作区检验](2026-12-10-selected-verification.md#9四项客户端检验通过)

## 十二、发版

### 源码和脚本

- [x] `product.json`、桌面 `version` 和 CLI `dshProductVersion` 统一为 `2026.12.12.0`。若发布日期变化，冻结前按 `YYYY.MM.DD.N` 更新三处及发行稿。
- [x] 修复 Linux 验收路径、可选模式与会话的接口检查、必测项跳过的退出状态和外部资料目录保留。真实安装版验收步骤见[真机清单](2026-12-06-real-usage-acceptance.md)。
- [x] 修复收集与暂存的附件差异，更新发布后校验。样例通过 `deliver`、`deliver:github` 和本地模拟的 GitHub 核对，清单有 12 条路径。缺失或改动 blockmap、正文摘要错误、Linux x64 索引与实际文件不符均会失败。
- [x] SDK 提供方名称断言与 `DeepSeek` 一致。两条原有失败已通过，提供方 ID 保持 `deepseek-official`。
- [x] 完成[发行草稿](../../发布稿/Release-下一版.md)与[逐项核查清单](../../发布稿/更新核查-2026.12.12.0.md)，保留 README 线上正式版链接至新版本发布。
- [x] 核对未跟踪文件的归属。2026-12-11 已清理 `packages/` 下 165 个残留编译输出与 1 个误生成 `packages/deliverables/workspace-changes/snapshot-metadata/sha1/index`；经操作者确认，保留 `.tmp/`、`.tp-work/`、`.zcode/` 与 `scripts/armor-probe/issue-2026-12-09-armor-failures.md` 不动（干净候选构建使用独立 `prepare-kernel-candidate` 工作树，不带入未跟踪文件，亦不运行会删除 `apps/desktop/.desktop-build` 保留目录的 `pnpm run clean`）。
- [x] 更新器从本仓库同一版本的静态索引解析 Windows 和 Linux 文件名，Linux x64 同时保留 DEB 与 RPM。macOS ZIP 不能替代 DMG。使用 `v2026.12.07.0` 的线上索引和 GitHub API 交叉核对，Windows 与 Linux 四个安装包的地址、大小和 SHA-512 一致，macOS 从 API 取得 DMG。正文校验失败时不会改用索引。完整更新仍待真机复验。

本轮定向测试 151 项通过，1 项签名 DMG 测试仅在 macOS 运行。桌面构建、发布脚本的定向检查与双语文档配对通过。全仓 lint 未通过，当前检出含额外配置，排除本地临时目录后仍有既有类型与样式报错。

### 最终提交和安装包

2026-12-12，四个平台从 `f9e115d2c0` 生成五个安装包，沿用 Windows 试装包。**这批包不发布**。常规检查通过后，外部 Git 无法使用随包元数据。[成品检查记录](../../kernel/0.2.3-alpha.4/integration.md#四平台成品检查)列出影响和复验范围。暂存的 12 个文件仅用于核对，需用修复后的同一提交重新打包。等待操作者确认本机测试结果。

本机工作区 `pnpm run build` 已通过 11 项。旧版命令行校验器已用 12 件样例核对五个安装包，并拒绝了错误的正文摘要。Windows 已安装的 `2026.12.07.0` 用本版脚本带密钥通过 7/7，外部传入的测试目录和标记文件均保留。缺密钥时通过 5/7，另有 2 项 SKIP，退出码 1。上述记录只用于核对构建和验收脚本。最终提交与安装包仍待以下步骤。

- [ ] 用独立的干净候选目录构建冻结提交，核对源码和产品身份，完成 11 项构建、四模式、产品挂载及资源锁检查。保留当前工作区和打包缓存。
- [ ] 在最终候选运行 `pnpm run verify:release-regressions --receipt <新文件.json>`。留存四平台附件与 Office 转换回执，记录最终 EXE 的 Sandbox 验收和最终 DEB 的剪贴板与图像往返结果，绑定各自 SHA-256。[成品验收](2026-12-07-remote-packaging-runbook.md#六产物与验收)
- [ ] 四平台五个安装包从同一提交出。每包核对 `runtime:declared-entries`、`runtime:smoke`、Seep、无界面导出入口。用外部 Git 对两套随包快照元数据分别执行 `write-tree`，核对 SHA-1 和 SHA-256 空树 ID。
- [ ] 逐包带密钥执行 `real-usage.mjs`，遇 FAIL 或 SKIP 停止。复验升级、旧资料与会话、重启续聊、关于页及卸载。Kuna 实包验收在零节单列。
- [ ] 用[发布工具](../../apps/desktop/publishing/README.zh.md)暂存 12 个附件。核对正文与索引后，仅上传清单中的相对路径，标题使用 `DSHU <版本>`。

### 发布后

- [ ] 执行 `node scripts/acceptance/verify-release.mjs --tag v<版本> --from <收集目录>`，核对线上附件、索引及更新发现、下载、安装。
- [ ] 回填摘要与发布记录，同步 README 徽标、下载链接与版本表。按实际验证情况处理 #48、#50，#29 的回复单记在第八节。

## 十三、范围外（本版不做，防止被当成已交付）

下一轮单独评估安装器和卸载器的界面重做及 #47 的其余反馈。下列项目尚未承诺交付版本。

- 内核整树合并：只按第七节逐项引入 `alpha.4` 的变更项。
- PR #44 暂缓工作区写入外置子进程（`fs-local` 的 mutation runner 与 `fs-sandbox` 委托）及 shell/terminal 最小环境。Windows 受限令牌拒绝写入工作区里已存在的文件，`fs-sandbox` 有 4 条用例失败。ACL 传播与代理变量策略另行立项。
- Seep-Reverse-Lab 的 MCP 工具、PE 引擎脚本、jadx/apktool/radare2/JRE；Ghidra 随包（超过 600 MB）。
- 把 DSHU 自有包发布到 registry；把 dsh 运行时移出 asar。
- 团队模式「建任务即派发」的新工具参数（要改 schema、会话事件与两端 SDK 期望）。
- 上游 `continue-retry` 并入 `guard/refusal-retry`；拒答分类扩项另议。
- 真实目标保护（`packages/guard/target-protection` 仍只有源码、无 bundle 挂载行）、PTC Python 运行时与个性化推荐。
