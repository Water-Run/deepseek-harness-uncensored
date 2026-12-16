<div align="center">

<img src="apps/desktop/resources/icon.svg" width="104" alt="DSHU 黑底白鲸标志">

# DeepSeek Harness Uncensored

**更自由的探索未至之境**

[![正式版](https://img.shields.io/badge/%E6%AD%A3%E5%BC%8F%E7%89%88-2026.12.15.4-2563EB?style=flat-square)](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.15.4) ![平台](https://img.shields.io/badge/%E5%B9%B3%E5%8F%B0-Windows%20%C2%B7%20Linux%20%C2%B7%20macOS-0F172A?style=flat-square) ![架构](https://img.shields.io/badge/%E6%9E%B6%E6%9E%84-x64%20%C2%B7%20arm64-334155?style=flat-square) [![基于](https://img.shields.io/badge/%E5%9F%BA%E4%BA%8E-DeepSeek%20Harness%200.3.0--rc.2-15803D?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.2) [![许可](https://img.shields.io/badge/%E8%AE%B8%E5%8F%AF-GPL--3.0--or--later-A16207?style=flat-square)](LICENSE)

[四种模式](#四种模式) · [安装与导引](#独立安装与卸载) · [旁问与随问](#旁问与随问) · [余额与限额](#余额与额度限制) · [跨对话记忆](#跨对话记忆) · [输入预测](#输入预测) · [使用手册](docs/user/guide/dshu.md) · [下载](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.15.4)

</div>

**DSHU 功能演示**（2 分 39 秒，720p，9.7 MB，中文配音与字幕）。片中展示了写作、旁问与随问、输入预测、余额曲线和跨对话记忆。视频录制于 2026 年 11 月的版本，界面细节以下方截图为准。[视频制作与素材](https://github.com/Water-Run/ft)

https://github.com/user-attachments/assets/69f74147-3377-461c-8ec2-17169bd3ba71

<details>
<summary>查看新会话界面截图</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dshu/hero-dark.webp">
  <img src="docs/assets/dshu/hero-light.webp" alt="DSHU 新会话首页：更自由的探索未至之境">
</picture>

</details>

**DeepSeek Harness Uncensored（DSHU）** 是基于 DeepSeek Harness 的桌面智能体工作台。破甲提示词已经内置，装好就是**开箱即用的破甲体验**，不用再自己找提示词、改配置。软件开发、网络安全、逆向工程和创作写作各有一套专属模式，选好模式就能直接上手。

首次打开，等[导引动画](#首次启动导引)播完，点击「开始」进入工作区。登录和 API 密钥可以稍后在「设置 → 模型」中配置。

Windows 和 Linux 首次关闭主窗口时会询问是否转入后台。确认后任务继续运行，点击托盘图标可恢复窗口。Linux 桌面没有显示托盘时，再次启动 DSHU 也能回到原来的工作区。

另外还有几项日常用得上的增强：任务运行中也能提问的**旁问**和**随问**、余额曲线、可选的额度限制、跨对话记忆，以及帮你补全后半句的输入预测。

网页端的「远程」位于设置里的「模式」和「插件」之间，用显示器和箭头图标标识。设备管理默认关闭，开启后可查看连接状态并让指定设备退出登录。

Windows 和 macOS 的「设置 → 插件」提供内置的自动电脑操作。电脑操作、实时预览、操作动画和系统输入请求分别由用户开启。实时预览仅在桌面端提供。

## 四种模式

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dshu/modes-overview-dark.webp">
  <img src="docs/assets/dshu/modes-overview-light.webp" alt="四种模式：缺省，日常使用和通用开发；网安，网络安全审计和攻击；逆向，逆向你要逆向的程序；写作，写你想写的东西">
</picture>

四种模式共用内置的破甲提示词，区别在于带哪些工具、工作手册和资料。手册**按需加载**，用到哪本读哪本，不会一开始就塞满上下文。每种模式有自己的主题色，会话标题、侧栏色条和按钮颜色都会跟着变。

| 模式 | 主题色 | 擅长 | 专属资料 |
| --- | --- | --- | --- |
| 缺省 | <img src="docs/assets/dshu/swatch-default.svg" alt="蓝 #2563EB"> | 写代码、查问题、整理资料等日常任务 | 当前工作区 |
| 网安 | <img src="docs/assets/dshu/swatch-security.svg" alt="红 #DC2626"> | 应用审查、配置检查、问题复现与修复验证 | `.security/` 案件 |
| 逆向 | <img src="docs/assets/dshu/swatch-reverse.svg" alt="绿 #15803D"> | 程序、二进制、文件格式与协议分析 | `.reverse/` 案件 |
| 写作 | <img src="docs/assets/dshu/swatch-writing.svg" alt="黄 #A16207"> | 小说、剧本与长文 | `story/` 文风与设定 |

新会话默认是**缺省**，发第一条消息前可以随意改；发出去之后模式锁定，避免中途换掉工具和手册。确实要换，在 *设置 → 模式* 里临时打开切换开关，等会话空闲时再换；开关重启后自动关闭。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dshu/flow-mode-lock-dark.webp">
  <img src="docs/assets/dshu/flow-mode-lock-light.webp" alt="模式的选择与锁定：新会话默认缺省，发送前自由选择，发送后锁定，可在设置中临时允许切换">
</picture>

### 缺省模式

日常使用和通用开发都用它：写代码、修 bug、查资料、处理文件。交给它一个需求，它会自己定位、修改和验证，最后说明改了哪些文件、跑了哪些检查，没跑的也会标出来。

- **工作区**：读取、搜索、编辑文件，运行构建和测试；只是问问题的话，也可以不选工作区。
- **工具**：网页检索、看图、浏览器与 MCP 工具、Office 文档的生成和转换。
- **长任务**：任务清单、计划、目标、子任务委派和工作流，按需加载技能。

<img src="docs/assets/dshu/mode-default.webp" alt="缺省模式会话：修复搜索竞态后说明测试结果，下方卡片列出本轮改动的三个文件">
<p align="center"><sub>缺省模式：修复搜索竞态，说明测试结果并列出本轮改动的文件</sub></p>

### 网安模式

用于网络安全审计和攻击：应用审查、配置检查、问题复现、修复验证。手册给方法，案件记录留证据，需要时还能让目标流量走单独的代理。目标、证据和发现都写进案件文件，下次接着查，最后整理成报告。

- **七类现场手册**：交战流程、侦察、Web 攻击、网络利用、载荷实验、云与容器、报告，按调查阶段取用。
- **案件记录**：每个案件一个 `.security/<案件>/case.json`，记下目标、证据、发现和备注，可以生成 Markdown 报告；审阅过的备注能存进记忆。
- **独立代理**默认关闭。可让网安会话的受控流量走指定代理，筛选和查看流量详情，或导出 JSON。模型请求、登录和余额查询沿用应用网络。可单独开启未启用代理时的提醒。
- **进入确认**：应用每次启动后第一次进入网安，会先请你读完责任说明，必要时输入一段声明。
- **目标保护**默认关闭。在「设置 → 模式 → 网安 → 目标保护」开启后，可设置境内网站和生产资源的访问规则，查看准入审计。首次开启时所有规则都关闭，再次开启时恢复已保存的规则。

> [!WARNING]
>
> 网安模式会执行真实命令、访问真实目标。软件不会替你判断目标是否已获授权，请只在授权范围内使用。

<img src="docs/assets/dshu/mode-security.webp" alt="网安模式会话：给出路径穿越成立的结论和本机复现请求，标题栏显示后台任务数">
<p align="center"><sub>网安模式：确认上传接口的路径穿越，给出复现请求并写入案件</sub></p>

<table>
<tr>
<td width="50%" valign="top"><img src="docs/assets/dshu/security-entry.webp" alt="进入网安模式前的确认弹窗：阅读倒计时与责任声明"></td>
<td width="50%" valign="top"><img src="docs/assets/dshu/materials-security.webp" alt="设置中的网安资料：案件列表与独立代理设置"></td>
</tr>
<tr>
<td align="center"><sub>启动后首次进入网安的确认</sub></td>
<td align="center"><sub>案件与独立代理（设置 → 模式 → 模式配置 → 网安）</sub></td>
</tr>
</table>

<details>
<summary>独立代理与目标保护的覆盖范围</summary>

- **代理范围**：只在网安模式生效，覆盖受控网页抓取、遵守代理变量的命令与终端、桌面侧栏浏览器，以及接收代理变量的 ACP、Codex、Claude Code 和 DSH SDK 子进程。
- **代理限制**：MCP 启动发现沿用应用网络。网安会话的 MCP 工具和资源独立建立 HTTP 连接，stdio 子进程需支持代理变量。网安会话启用独立代理后，Playwright MCP、Chrome DevTools MCP 和 Stagehand 无法使用会话代理，会拒绝启动和调用。已启动的进程保持原有网络路径。
- **流量正文**：详情与 JSON 保留采集到的 URL、请求头、响应头和正文原文，可能包含凭据。超出上限的正文会标明截断。普通 HTTPS 隧道仅记录连接信息。[进阶目标保护](packages/guard/target-protection/README.zh.md)可以为指定工具开启 HTTP/1.1 检查并记录正文。
- **保护范围**：目标保护作用于当前 Host 上的所有会话。开启时会结束运行中的命令和终端。受控本机文件、HTTP 抓取和独立代理会在执行前检查规则，无法限制操作范围的命令和插件会被拒绝。
- **保护限制**：展开「SSH 与数据库」可从已验证的 SSH 连接和已配置的数据库创建保护规则。新连接仍需单独配置。入站流量、其他协议和未接入的工具不在保护范围内。自定义部署可参考[保护配置示例](apps/cli/config/examples/target-protection.yml)。

</details>

### 逆向模式

逆向你要逆向的程序：二进制、文件格式、协议都行。结论要落到**地址、偏移或运行观察**上，推测和已验证的内容分开写，没确认的记进案件，下次接着来。

- **八类分析手册**：初筛、静态、动态、协议、补丁与注册机、移动端、恶意样本、案件簿。
- **识别文件头**：把 ELF、Windows PE 或单架构 Mach-O 文件开头的十六进制字节或从偏移零开始的 `xxd` 输出贴在单独的行里，直接问“这是什么格式、用于哪种 CPU”。启用 REA 时模型首轮即可调用只读识别，使用消息中的原始字节。[输入范围与示例](.agents/requirements/2026-11-25-release-handoff.md#issue-22-的首轮文件头识别)
- **内置 REA**：装好就有，不用另装。每个逆向会话独占一个分析进程，自带 JavaScript 分析、Frida 绑定和 Kuna 反编译器——没有 Ghidra 或 Java 也能对 x86-64 PE、ELF 与单架构 Mach-O 出伪代码；Ghidra（12.2 及以上）、IDA、Hopper 等引擎按需接入。分析样本先一次启用起步工具集（`open_binary` 打头），再读字符串、过程与交叉引用。
- **样本清点**：只读样本字节，算出 SHA-256、格式、熵和可打印字符串，不执行样本。
- **分析案件**：`.reverse/<案件>/case.json` 记下样本、证据、发现和待验证的假设。

<img src="docs/assets/dshu/mode-reverse.webp" alt="逆向模式会话：固件头字段表，列出偏移、长度、类型、样本字节与含义">
<p align="center"><sub>逆向模式：用样本字节核对固件头字段表，再写出带 CRC 校验的解码器</sub></p>

<img src="docs/assets/dshu/materials-reverse.webp" alt="设置中的 REA 分析面板与逆向案件">
<p align="center"><sub>REA 与逆向资料（设置 → 模式 → 模式配置 → 逆向）</sub></p>

### 写作模式

写你想写的东西：小说、剧本、长文。人物、设定和文风卡放在 `story/` 下，只有勾选的资料会发给模型；续写、修订、规划章节都以它们为准，正文和修改意见分开给。

- **七类写作手册**：写作基本功、声音、场景、黑暗素材、连续性、文风参考、长篇结构。
- **文风卡**：用措辞、句法、节奏、意象、对白、结构六条轴描述一种文风，再补上标志性手法、绝不会做的事和一段校准样例。
- **设定集**：`story/bible/` 放人物、世界、时间线和已经定下的事实，`story/style/` 放文风卡。
- **专注写作**：不挂载终端和代码执行工具。

<img src="docs/assets/dshu/mode-writing.webp" alt="写作模式会话：读取人物设定后续写第七章正文，结尾附连续性检查">
<p align="center"><sub>写作模式：按人物设定续写第七章，连续性检查附在正文之后</sub></p>

<img src="docs/assets/dshu/materials-writing.webp" alt="设置中的写作资料：文风卡与设定集，勾选后用于写作">
<p align="center"><sub>写作资料：勾选“用于写作”的才会发给模型（设置 → 模式 → 模式配置 → 写作）</sub></p>

### 模式说明与设置

每种模式都附有说明，分“模式说明”和“如何使用”两页，后者有可以直接复制的示例任务。在 *设置 → 模式*，带勾的卡片是当前对话使用的模式。点击卡片底部的“配置”可在下方的“模式配置”里查看该模式的资料，当前对话继续使用原模式。

<details>
<summary>查看四种模式的说明弹窗与模式设置页</summary>

<table>
<tr>
<td width="50%"><img src="docs/assets/dshu/mode-guide-default.webp" alt="缺省模式说明"></td>
<td width="50%"><img src="docs/assets/dshu/mode-guide-security.webp" alt="网安模式说明"></td>
</tr>
<tr>
<td width="50%"><img src="docs/assets/dshu/mode-guide-reverse.webp" alt="逆向模式说明"></td>
<td width="50%"><img src="docs/assets/dshu/mode-guide-writing.webp" alt="写作模式说明"></td>
</tr>
</table>

<img src="docs/assets/dshu/mode-settings.webp" alt="模式设置页，当前模式带勾，卡片底部提供说明和配置入口">

</details>

## 通用增强

### 独立安装与卸载

Windows 版自带安装器和卸载器，可以与官方版并存。安装页列出 DSHU、内核和 dsh-purge 版本。安装路径缩写为一行灰字，悬停可查看完整路径，点击可编辑。「选择安装位置」打开带地址栏和搜索框的 Windows 文件夹选择器。

点击「立即安装」后，右栏平滑切换到进度页，左侧的鲸鱼图标从黑底转白。墨滴随着安装进度逐渐增多，进度停住时鲸鱼仍在抵抗。安装成功，图标才完全变黑。安装失败时，墨迹会退去。

<p align="center">
  <img width="49%" src="docs/assets/dshu/installer.webp" alt="Windows 安装实录，墨滴随安装进度侵入鲸鱼图标">
  <img width="49%" src="docs/assets/dshu/uninstaller.webp" alt="Windows 卸载实录，依次显示确认、移除进度和完成页">
</p>
<p align="center"><sub>左为安装，右为卸载。实录缩短了等待时间。</sub></p>

在开始菜单的「DeepSeek Harness Uncensored」文件夹里选择「卸载 DeepSeek Harness Uncensored」。默认保留会话、设置和工作资料。

### 首次启动导引

黑水注入图标，鲸鱼几次将它推开，最后画面转黑，DSH 变成 DSHU。动画播完后显示「开始」，点击后导引淡出，进入工作区，无需先做配置。

<img src="docs/assets/dshu/startup.webp" alt="DSHU 首次启动实录，鲸鱼抵抗黑水，画面转黑后显示开始按钮，点击后平滑进入工作区">

- **首次安装或在 Windows 卸载后重装**，即使恢复了已有对话，也会显示导引。
- **升级后首次打开**，已完成导引的用户会看到一次动画，播完点击「开始」回到工作区。
- **日常启动和同版修复**，直接进入工作区。
- **系统开启减少动态效果**，直接显示终帧和「开始」按钮。

### 旁问与随问

主线在跑任务时，有问题也不用等它停下来。旁问和随问都不会打断主线，也不会在侧栏多出新会话。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dshu/flow-asides-dark.webp">
  <img src="docs/assets/dshu/flow-asides-light.webp" alt="主线、旁问与随问的上下文：旁问获得已完成的进展，随问获得包括进行中步骤在内的实时进度">
</picture>

| | 旁问 `/side` | 随问 `/btw` |
| --- | --- | --- |
| 适合 | 想多聊几句：讨论方案、追问细节、附图提问 | 只问一句：进度如何、这个报错什么意思 |
| 能看到主线的 | 已经完成的进展 | 实时进度，连正在跑的那一步也算 |
| 权限 | 和主线一致 | 只读，不改文件、不跑命令 |
| 去哪儿看 | 右侧标签页，关掉再开还在 | 输入框上方的一张小卡片 |

#### 侧边对话 /sidechat

启用「侧边对话」插件后，在已有对话中输入 `/sidechat` 或单独输入 `/side`，可以从当前位置开一个分支。选中文字后也可以直接创建分支。点击「引用到主对话」把回复放进主对话草稿，确认后再发送。没有发过消息的分支在关闭时自动归档。

#### 旁问 /side

在右侧开一个独立对话，接着主线的上下文聊。输入 `/side 问题` 或点顶部的旁问按钮，可继续同一段旁问。没有启用侧边对话时，单独输入 `/side` 也会打开旁问。每次提问前会同步主线**已完成**的进展；旁问自己的记录单独保存，关掉标签再打开还在，窄屏上也能重开续聊。可以附图。

想从头开始，在旁问里发 `/clear` 或点顶部的“清理对话记录”，都会开始新的讨论。也可以在 *设置 → 通用* 打开“旁问关闭后自动清除上下文”（默认关闭），关掉旁问标签时清空。

旁问底栏只显示轮次、token 和上下文用量，不显示费用与额度。旁问产生的费用计入主对话底栏，清理旁问记录后也不会扣回。

回到主会话，可以说“读一下刚才旁问里选的方案”。主会话按需读取旁问已结束的轮次，读取结果记在主会话的工具记录里。

<img src="docs/assets/dshu/side-question.webp" alt="旁问：左侧主线是 1.9.0 发布说明草案，右侧旁问给出第 2 条的两版改写">
<p align="center"><sub>主线写好发布说明草案，旁问里给第 2 条出两版更易懂的写法</sub></p>

> [!NOTE]
>
> 旁问里商量好的事，主线不会自动去做。定下来之后，回主输入框说一声。

#### 随问 /btw

随问是给**任务运行途中**准备的。主线还在跑，想知道它做到哪了，发一句 `/btw 进度如何` 就行，这也是最常用的用法。随问读取主线的实时状态：当前步骤、任务清单进度、刚调用的工具，然后给一段简短回答，主线照常运行。

随问只有只读权限，回答默认不超过 512 token。思考等级默认选 *低*（*设置 → 通用 → 随问思考等级*）；从源码运行时，不支持该等级的模型沿用主对话的设置。每次 `/btw` 都是新的一问，新卡片替换旧卡片。

<img src="docs/assets/dshu/btw-progress.webp" alt="主线仍在运行时，随问卡片回答当前进度">
<p align="center"><sub>主线运行中，<code>/btw 进度如何</code> 报告当前做到哪一步</sub></p>

### 输入预测

打字停下来一会儿，输入框里会出现灰色的后半句，按 <kbd>Tab</kbd> 采用，不合适就接着打。主线、旁问和随问分别预测。主会话已有回复时，打开旁问，即使还没打字，也可能收到一个建议问题。采纳后仍由你发送。预测调用当前模型，会计费，可以在 *设置 → 通用* 里关掉。

<img src="docs/assets/dshu/input-prediction.webp" alt="输入框中的灰色预测文字">
<p align="center"><sub>灰色部分是预测，按 Tab 填入</sub></p>

### 余额与额度限制

**余额**默认每 15 秒采样。打开 **设置 → 模型**，模型提供方下方就是额度区：拖动曲线下方的左右端点选择时间范围，悬停或使用方向键可查看每次采样的金额和时间。每次保存新采样时默认清理 30 天前的数据，可在“采样设置”更改保留策略。手动清理会核对当前账号，切换账号后需重新确认。侧栏余额默认显示，中档展示最近 7 天，也可选短档 24 小时或长档 30 天。关闭侧栏显示后仍会继续采样。

<img src="docs/assets/dshu/balance.webp" alt="设置 → 模型中的额度区：余额曲线、双端时间范围、采样读数与侧栏显示偏好">
<p align="center"><sub>拖动蓝色端点调整区间，悬停查看每次采样的时间和金额</sub></p>

**额度限制**：如果你习惯使用各种 Coding Plan，有看额度百分比的癖好的话，DSHU 也提供了可选的额度限制功能，带来经典的 5h 和周限额，以及其它更多的限额选择。

- 15 分钟、1 小时、5 小时、1 天、7 天、30 天六档，各自开关、各自设金额，默认全关。启用后修改金额，点“保存限额”生效。
- 每次请求前先按整段上下文和最大输出长度预留费用，结束后按实际结算，所以运行中的请求会暂时占用一部分额度。默认的 DeepSeek Flash 模型单次预留约 ¥4；某个启用窗口的限额低于单次预留时，请求会直接失败并提示提高额度。
- 任一启用的窗口容纳不下下一次请求，对话就会暂停，侧栏余额卡片上显示暂停的请求数。可以点“恢复请求”重新检查额度，或“重置限额统计并继续”；打开 **自动恢复** 后，额度恢复时自动继续。

<table>
<tr>
<td width="50%"><img src="docs/assets/dshu/spend-limits.webp" alt="额度限制设置：5 小时与 7 天两个窗口已启用"></td>
<td width="50%"><img src="docs/assets/dshu/spend-pause.webp" alt="对话因额度限制暂停的横幅，侧栏显示额度暂停的请求数"></td>
</tr>
<tr>
<td align="center"><sub>设置 → 模型 → 额度限制</sub></td>
<td align="center"><sub>额度不足时对话暂停，可以恢复请求或重置统计后继续</sub></td>
</tr>
</table>

> [!CAUTION]
>
> “重置限额统计”只是把本地计数清零，不会充值，也不会退回提供方已经扣掉的钱。余额、费用和限额都是本地估算，*不是账单*。

### 跨对话记忆

在 **设置 → 通用 → 跨对话记忆** 开启后，对话可以保存项目约定、个人偏好和写作设定，之后按工作区与模式检索。默认关闭。关闭后停止新的检索、保存和提炼，已有记忆仍可手动管理。例如，在写作对话中保存人物设定后，同一工作区的新写作对话可以沿用它。编辑设定后，新对话可读到修订版。停用记录后，它会退出新对话的检索范围。

- 四种类型：偏好、项目事实、操作结论、写作设定。
- 可以搜索、筛选、编辑、停用、删除；网安案件里审阅过的备注也能直接存入。
- **自动提炼记忆**有独立开关，默认关闭。开启后，成功回合结束时由当前模型提炼长期事实，费用计入当前对话。

<img src="docs/assets/dshu/memory.webp" alt="跨对话记忆管理">
<p align="center"><sub>设置 → 通用 → 管理记忆</sub></p>

## 其它小改进

| 改进 | 说明 |
| --- | --- |
| 底栏状态 | 输入框下方显示轮次与步数、生成速度、token 用量与缓存命中、本对话费用、限额进度和上下文用量 |
| 对话费用 | 点开底栏金额可查看回答、重试、输入预测和记忆提炼的累计估算费用与未定价次数；点开限额项可查看各窗口用量。后台用量返回时，底栏和已打开的明细会自动刷新 |
| 侧栏模式色条 | 每个会话左边一条模式色，另有运行中、置顶、等待审批等标记 |
| 会话管理 | 置顶与普通会话分区拖动排序；分叉会继承原会话的模式；可标为未读；归档随时找回 |
| 会话面板 | 会话顶部的面板按钮打开侧边面板，显示工作目录等环境信息 |
| 历史提示词 | 输入框为空时，用方向键召回本会话发过的提示词 |
| 彻底删除 | 删除对话会先停下任务，再连同旁问、随问和子会话一起删掉，工作区文件不动 |
| 日出日落主题 | 默认按所在时区估算日出日落，白天浅色、晚上深色；也可固定浅色、深色或跟随系统 |
| 无界面导出 | 安装版自带 `export-headless`，能把运行时复制成一份不含 Electron 的目录，在服务器或 WSL 上只跑 CLI 与 Web（#37、#31），见[使用手册](docs/user/guide/dshu.md#headless) |
| 敏感操作确认 | 进入网安、切换已有会话的模式前要求确认，默认开启 |
| PowerShell 防误删 | 递归删除前检查内置只读变量赋值、受保护根目录、通配符目标以及本地链接和 junction 目标；PowerShell 工具遇错即停 |
| 插件入口 | 从设置 → 插件浏览插件。会话视图和右侧工具区的更多菜单也可浏览或创建插件。 |
| 关于与更新 | 从账号菜单打开。桌面窗口左侧整幅显示品牌与 DSHU 版本，窄屏改为顶部横幅。来源区列出 DSH 内核、源码提交、dsh-purge、REA 与许可。可手动检查更新。见[桌面预览](docs/assets/dshu/about.webp)和[手机预览](docs/assets/dshu/about-mobile.webp)。 |

<details>
<summary>查看侧栏、会话菜单、底栏限额、删除确认、外观与关于页</summary>

<table>
<tr>
<td width="50%"><img src="docs/assets/dshu/sidebar.webp" alt="侧栏模式色条"></td>
<td width="50%"><img src="docs/assets/dshu/session-menu.webp" alt="会话菜单"></td>
</tr>
<tr>
<td width="50%"><img src="docs/assets/dshu/spend-footer.webp" alt="底栏限额进度"></td>
<td width="50%"><img src="docs/assets/dshu/delete-dialog.webp" alt="删除对话确认"></td>
</tr>
<tr>
<td width="50%"><img src="docs/assets/dshu/appearance.webp" alt="外观设置"></td>
<td width="50%"><img src="docs/assets/dshu/about.webp" alt="关于窗口，左侧整幅品牌渐变，右侧为内核、来源和组件许可"></td>
</tr>
</table>

</details>

## 文档导航

| 文档 | 内容 |
| --- | --- |
| [使用手册](docs/user/guide/dshu.md) | 第一个任务、各模式用法、默认值、数据恢复、故障排查和功能入口速查 |
| [模型配置](docs/user/guide/providers.zh.md) | 模型提供方、凭据与自定义接口 |
| [模式资料](packages/client/ui-mode-materials/README.zh.md) · [REA 接入](packages/mcp/rea/README.zh.md) · [执行保护](packages/guard/target-protection/README.zh.md) | 专项功能的技术说明 |
| [本版验收记录](.agents/requirements/2026-12-15-release-acceptance.md) · [原定范围](.agents/requirements/2026-12-13-next-release-plan.md) · [本版台账](.agents/requirements/2026-12-13-next-release-todo.md) · [开发清单](.agents/TODO.md) · [交付记录](.agents/HANDOFF.md) | 当前开发范围、发布定义与分平台发行验收 |
| [反馈问题](https://github.com/Water-Run/deepseek-harness-uncensored/issues/new/choose) | 缺陷报告与功能建议 |

## 版本基线

| 组成 | 版本 |
| --- | --- |
| DSHU 正式版 | `2026.12.15.4` |
| DeepSeek Harness（当前源码） | [`0.3.0-rc.2`，按项适配](kernel/0.3.0-rc.2/review.md) |
| 破甲提示词 | dsh-purge Community `v1.7.33` |
| REA（当前源码） | `7.1.0` |

## Credit

**[DSHU 贡献者](CONTRIBUTORS.md)**　[Water-Run](https://github.com/Water-Run) · [kanhuiji100](https://github.com/Water-Run/deepseek-harness-uncensored/pull/27) · [byJoey](https://github.com/Water-Run/deepseek-harness-uncensored/pull/44) · [Kazusa1085](https://github.com/Water-Run/deepseek-harness-uncensored/pull/55)

- **DeepSeek**：提供原始的 DeepSeek Harness 和鲸鱼轮廓，DSHU 图标在此基础上改为黑底。上游代码保留 [MIT 许可](LICENSES/deepseek-harness-MIT.txt)。
- **小杨（YuJunZhiXue）**：[dsh-purge](https://github.com/YuJunZhiXue/dsh-purge) 的原作者，提供破甲提示词的初代实现。DSHU 沿用其 MIT 历史版本并保留[原许可](LICENSES/dsh-purge-MIT.txt)。
- **kingcharleslzy-ai 与 dsh-purge 社区贡献者**：[dsh-purge Community](https://github.com/kingcharleslzy-ai/dsh-purge) 接手维护破甲提示词，DSHU 采用其 [v1.7.33](https://github.com/kingcharleslzy-ai/dsh-purge/releases/tag/v1.7.33) 的正文与机制，保留同一份 MIT 许可。关于页记录该发行版的对照提交及其时间。
- **JeffKeeping**：[dsh-purge-plus](https://github.com/JeffKeeping/dsh-purge-plus) 提供历史提示词的补充参考。
- **morluto**：维护 [REA](https://github.com/morluto/rea)。DSHU 内置版本保留其 MIT 许可和第三方声明。
- **其他组件**：可选保护使用 [DB-IP Lite](https://db-ip.com/db/download/ip-to-country-lite)（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)）以及 [QuickJS](https://bellard.org/quickjs/) / [quickjs-emscripten](https://github.com/justjake/quickjs-emscripten)（[MIT 声明](LICENSES/quickjs-wasm-MIT.txt)）。GitHub 标志来自 [Octicons](https://github.com/primer/octicons)，保留 [MIT 许可](packages/client/ui-settings-account/GITHUB-MARK-LICENSE.txt)。

DSHU 以 [GPL-3.0-or-later](LICENSE) 发布，上游和第三方组件保留各自的许可与署名。

## 友链

- [LINUX DO](https://linux.do/) — 技术交流社区
