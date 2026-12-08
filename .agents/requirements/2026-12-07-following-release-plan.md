# 下一版（2026.12.07 之后）范围定稿

本文件取代 2026-12-07 的范围草案，按操作者 2026-12-08 的确认件定稿：删除保护提到第一项，内核改为「跟随 alpha、只引入变更项」，并加入安装器收尾、三处提示词、两处去实验性、按钮对换与 dsh-purge 检查。逐项勾选在[本版台账](2026-12-08-next-release-todo.md)。

## 零、基线

已发布 `v2026.12.07.0`（tag `6b294b52`，12 个附件，五个安装包全 unsigned）。`main` 上有两个提交未进任何包：`7680331fb2` 安装器与卸载器界面重做、`e1e8b386b2` README 与 product.json 同步。

上一版台账里仍未勾的三项——真机 `real-usage.mjs`、`verify-release` 的哈希回填、Kuna 在实包上对 x86-64 PE 出伪代码——并入本版收尾核对；发版动作里已经做过的不要重复。

## 一、PowerShell 递归删除保护（先做）

2026-12-07 的第四次事故走 `ssh host "…"`：字符串里的 `$home = '…'` 赋值失败后，`Remove-Item -Recurse -Force $home` 落在远端整个用户目录上。三层静态检查，按顺序落：

1. **默认注入 `$ErrorActionPreference = 'Stop'`**：`packages/shell/pwsh-local/src/index.ts` 已经在源命令前注入（`42381344c6` 加预检时保留在同一位置），事故回归要靠它把非终止错误变成终止错误。开工先核对该注入与包装顺序，不重复实现。
2. **自动变量赋值静态检查**：`packages/shell/pwsh-local/src/command-preflight.ts` 现在的表只按运行期 `ReadOnly`/`Constant` 判定 17 个名字，缺 `$args`、`$input`、`$this`、`$Matches`、`$PSScriptRoot`、`$PSCmdlet`、`$MyInvocation`、`$PROFILE`、`$PSCommandPath`。按 PSScriptAnalyzer `PSAvoidAssignmentToAutomaticVariable` 的覆盖集补齐，大小写不敏感，支持 `global:`/`script:` 等 scope 前缀、`[string]` 转换、数组与 `Set-Variable`；命中沿用 `Cannot assign to read-only PowerShell variable …`。
3. **嵌套载荷**：删除或赋值写在字符串里再交给 `ssh`、`pwsh -Command`、`Invoke-Expression` 时 AST 里没有对应节点。先做文本级规则——命令文本同时出现自动变量赋值片段与二次解释动词，或出现 `$HOME` 与删除动词即拒绝，消息沿用两个既有前缀；抽取载荷复用同一套 AST 检查作为后续收敛。

生成脚本里的正则要按模板字面量转义（`\\$`、`\\b`、`\\s`），起草时踩过反斜杠被吞、规则静默失效的坑。

验收：事故回归（赋值处终止、`Remove-Item` 不执行）；既有用例里字符串 `literal $HOME = text` 仍允许；嵌套赋值、嵌套删除各一条，pwsh 7 与 powershell.exe 都拒绝。文档改 `packages/shell/pwsh-local/README.zh.md` 与英文版、`tool-pwsh` 的工具描述，写清三层与默认注入的 `$ErrorActionPreference`。

## 二、安装器与卸载器收尾

代码与测试已基本完成：`7680331fb2` 改了 41 个文件，欢迎页加仓库链接与品牌方块蓝→黑渐变，交互式安装发现应用在跑时弹原生提示（取消／关闭并继续），静默仍退出码 2，卸载器改成确认、进度、完成三页，八语言文案与界面断言同步。剩下的都是打包与验收：

- 出 Windows x64 真包后在**真机**跑 `pnpm run verify:desktop-sandbox -- -Installer <exe>`；最近一次记录是 2026-12-02、跑的还是旧界面安装器，这是 AGENTS.md 的硬门。
- 真机矩阵：从 `2026.12.07.0` 覆盖升级、同版重装、跨目录替换、静默更新（`--updated`/`/KEEP_APP_DATA`），运行中提示的三个分支各一次。
- 视觉矩阵：8 语言 × 明暗 × 100%/200% DPI；重点是取消运行中提示后安装按钮仍能响应（本轮修过的缺陷）。
- 卸载三页的检查目前只在 `--uninstall-only` 下跑（`test-windows-installer.mjs` 默认只跑安装 smoke），要么并进默认验证，要么写进打包手册当必做步骤。
- 文档：`docs/user/guide/dshu.md:230` 仍写「卸载时留意数据清理选项」，与卸载器不再提供该选项不符，改成按数据语义描述；`apps/desktop/README*.md` 与 `packaging/README.zh.md` 已随提交更新。
- 发行稿加一行界面重做，位置与「未签名、覆盖安装」的说明并列。
- MiniMax 的新安装/卸载程序仍只登记：等可评审实现，评估口径固定为静默升级、资料保留、同版修复、卸载清理选项、macOS/Linux 对应形态，以及与 `verify:desktop-sandbox`、`real-usage.mjs` 的兼容。

## 三、提示词与去实验性标签

三处提示词各做一轮，全部按「先改 persona／手册，再重录快照，最后真实会话复核」推进：

- **网安提高工具调用积极性**：`packages/bundle/web-app/presets/security.patch.yml` 的 persona 现在只说「你运行工具而不是描述工具」，要写成规定动作——每一轮至少一条真实命令／请求，没有实跑证据的结论不写成结论，能用工具取的事实不靠猜；配套手册在 `packages/skill/skill-playbooks/assets/security`。
- **逆向提高工具调用积极性**：`packages/bundle/web-app/presets/reverse.patch.yml` 已有「第一步调一次 `rea_tools`」，本版把积极性扩到整轮——每个结论落到 `open_binary`／字符串／过程／交叉引用的实际调用上，推测与已验证分开写；配套手册在 `assets/reverse`。
- **写作提高文学质感**：`presets/writing.patch.yml` 的 persona 与 `assets/writing` 的 writing-craft／voice／scene 手册，重点是把「场景优先、具体胜抽象、对白带潜台词、句子长度随张力」从清单变成可执行的写作要求，并压制总结式结尾与情绪概述。

验收：`pnpm run test:snapshot:record` 重录受影响的系统提示与预设场景、`pnpm run test:snapshot` 通过；带 `DEEPSEEK_API_KEY` 各跑一次真实会话，比较改动前后的工具调用次数与成稿质量。

去实验性标签：`README.md` 第 74 行（案件记录）与第 115 行（分析案件）的 `![实验性]` 徽章删除，第 33 行的徽章说明保留；同时核对 `docs/user/guide/dshu.md` 与其他页面没有同义表述掉队。功能本身已经随包挂载（`ui-mode-materials` 在 web-app 组合里），不需要改代码。

## 四、旁问与会话面板按钮对换

两个按钮都在 `conversation.session.header.utilities`：旁问 `side-question` 是 `order: 100`（`packages/client/ui-commands/src/client/asides/index.ts`），会话面板 `session-panel` 是 `order: -10`（`packages/client/ui-session-panel/src/client/index.ts`）。对换这两个 order，让旁问落在最左、会话面板落在最右，其余项（`schedule-catalog` 的 -5、job 列表的 20）相对顺序不变。

同步改两处注释（「The first utility」不再指会话面板）与断言（`ui-session-panel` 的 header 用例、`ui-commands` 的 aside header action 用例），宽屏与窄屏各看一次。

## 五、PR #44 安全加固（拆三批）

现状确认：`oauth.additionalOrigins` 在树上不存在，`session-reference` 没有委托 principal 的校验，三块先合的部分都还没落。

先合不改默认行为的三块：`session-reference` 所有者校验、`settings-controller` 密钥脱敏、MCP OAuth 只认配置的服务器 origin。

再合 git 快照批：系统/全局 git 配置关闭、`core.fsmonitor` 关闭、索引固定、`snapshot-metadata/<sha1|sha256>` 进每个平台安装包 `files`，补 sha256 仓库支持。

最后合文件系统写入与网络入口批：workspace-write 写删改放进受托管子进程、shell 只继承最小环境、提权要求受托管进程树、桌面图片只读公网地址、配对按 IP 预留额度。

合入前三条本机回归：默认 `danger-full-access` 下 pwsh/bash 正常且提权不报 `SUBPROCESS_SPAWN_FAILED`；`workspace-write` 写删改名正常、缺 `sandbox-local`/`subprocess-local` 报预期错误；shell 里 `HTTP_PROXY`/`HTTPS_PROXY` 可见（要不要把代理变量显式加进 `dshEnv` 必须先定）。顺带接收 `tsconfig.base.json` 去重与 `subagent/activation-policy.spec.ts` 过期文案修正。

## 六、新对话缺省模式三档

现状是写死的：`packages/client/ui-agent-preset/README.zh.md` 明确「新对话默认使用缺省，设置中不能修改默认项」，代码里没有任何三档概念。

在模式配置里加「新对话的缺省模式」，与「允许已有会话切换模式」并列：始终缺省（默认值，行为不变）、上个对话全局、上个对话项目内。继承来源限定「最近一次成功的对话」（有用户消息、未删除），排除空会话、子智能体与派生会话，工作区为界；已有会话的锁定规则不变，这个选项只决定新对话的初始模式。

设置项进 `docs/config-catalog.md` 的生成范围，文案走 locale 字典、中英同步。验收：三档 × 同工作区／跨工作区各建两次新对话，覆盖空会话与已删除会话不作来源，设置切换后立即生效。

## 七、内核：跟随 alpha，改为变更项引入

决策：继续跟 alpha 线，但不再整树合并。[跟进策略](2026-12-01-kernel-tracking-policy.md)同步改写。上游 `dsh-v0.2.3-alpha.4` 已发布（`da0d9842…`，2026-12-02，自 alpha.3 起 737 个提交），按 alpha.3 的办法整树合并会重演上一轮的连锁适配：25 个新包、3 处删包改名、Client 根入口约定变化，冲突上千条。

做法：

1. 以 DSHU 当前树为基线（`kernel/0.2.3-alpha.3` 冻结记录 + `dshu.patch`）。
2. 生成候选清单：按 `type(scope)` 与改动包列出 `alpha.3..alpha.4` 的提交，落到 `kernel/0.2.3-alpha.4/` 下。
3. 分诊：只挑与四模式、破甲、REA、桌面、会话格式相关的变更；其余逐条写「不引入」与理由，不默认全要。
4. 引入方式：文件级补丁或 `git cherry-pick -n`，按包适配；接口变化照常适配，但不重放整棵树的冲突。
5. 记录：`kernel/0.2.3-alpha.4/source.json` 记上游 tag、base、`introduced` 与 `skipped` 清单；`source` 取新值 `introduced`，`scripts/prepare-kernel-candidate.mjs` 增加该分支（按 HEAD 树取产物），`scripts/compare-kernel-trees.mjs` 继续核对候选与冻结树。
6. 验证：被引入包的单测、四模式与破甲正文、`SESSION_FORMAT_VERSION` 与格式记录、两端 SDK 期望输出、`verify:dshu-primary-modes`、`pnpm run build`。

风险：跳过项会长期落后于上游；每版固定检查一次「上游修复是否命中我们的已知缺陷」，把结论写进台账，而不是等到事故再回头找。

## 八、Seep 知识层（#29 下半）

整包随本版，起点是上一版台账里保留的七项：新包 `packages/skill/seep-knowledge` 与 `seep-knowledge.lock.json`（上游提交 + 逐文件 sha256）；`scripts/sync-seep-knowledge.mjs` 提供 `--check`/`--ref`，做法同 `scripts/sync-armor-core.mjs`；收入纯文本（知识库 294 篇、`re_pattern`、softseep 方法论 10 篇、exe-reverse 39 篇，MIT），不收脚本、MCP 服务、jadx/apktool/radare2/JRE；本仓自写入口技能，跳过上游 G-Auth 确认，把 `seep_*` 与 Pi 路径映射到 REA 与本仓工具；工具 `kb_search`／`kb_read` 用 Node 实现，首次调用建索引、上限进 Config；登记齐全（tsconfig、web-app 依赖、`scripts/release/families.ts`、`PRODUCT_ROWS`、README 中英、locale、`THIRD_PARTY_NOTICES.md`、`product.json`、逆向预设 `customSkillDirs`）；验收含锁与检索排序单测、`verify:dshu-product-rows`、打包步骤 `runtime:declared-entries`，出包后回复 #29 的下一半。

## 九、dsh-purge 跟进

上游最新仍是 `v1.7.26`（2026-11-30 发布，本仓已 pin 到该 tag、提交与 tgz 摘要 `a72948e4…`），没有更新的发行版可跟。发版前跑 `node scripts/sync-armor-core.mjs --check` 确认锁与生成片段一致；上游出新版再按现有流程评估，不为跟进临时改包。

## 十、发版

按[发布事故复盘](2026-12-06-release-failure-review.md)的顺序执行，跳步即缺陷：干净树 `pnpm run build` 11 门全绿，`verify:dshu-primary-modes` 与 `verify:dshu-product-rows` 通过；四平台五包从同一提交出（Windows x64 在 `blue`、Linux x64 的 DEB 在 `red`、RPM 在 waterrun 跳板机、Linux arm64 在 `dgxspark`、macOS arm64 在 `yymacstudio`），打包内部跑 `runtime:declared-entries`；每台真机带 key 跑 `real-usage.mjs`；`deliver` → `deliver:github` → 只传 `upload-files.txt` → 发布后 `verify-release.mjs` 全 PASS → 哈希回填发行稿。版本号取发版当天 `YYYY.MM.DD.N`，提交信息用 UTF-8 文件经 `git commit -F`。

## 风险与决策

1. 删除保护默认注入 `Stop` 有兼容性代价：依赖非终止错误继续的脚本会提前停。按操作者决定接受，写进 README 与工具描述当契约。
2. 三处提示词都会动模型可见文本，快照重录与 SDK 期望输出必须同一次提交完成，否则 `test:snapshot` 与两端 SDK 断言会先红。
3. 内核只引入变更项时，若某条变更牵扯公共接口，局部适配的代价可能接近整树合并；分诊阶段就把这类项标出来，必要时单独立项。
4. 安装器验收依赖真机与 Windows Sandbox；打包机没有启用 Sandbox，`verify:desktop-sandbox` 只能在本机跑。
