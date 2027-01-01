<div align="center">

<img src="apps/desktop/resources/icon.svg" width="104" alt="DSHU 黑底白鲸标志">

# DeepSeek Harness Uncensored

**更自由的探索未至之境**

[![正式版](https://img.shields.io/badge/%E6%AD%A3%E5%BC%8F%E7%89%88-2026.12.31.0-2563EB?style=flat-square)](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.31.0) ![平台](https://img.shields.io/badge/%E5%B9%B3%E5%8F%B0-Windows%20%C2%B7%20Linux%20%C2%B7%20macOS%20%C2%B7%20Android-0F172A?style=flat-square) ![架构](https://img.shields.io/badge/%E6%9E%B6%E6%9E%84-x64%20%C2%B7%20arm64-334155?style=flat-square) [![基于](https://img.shields.io/badge/%E5%9F%BA%E4%BA%8E-DeepSeek%20Harness%200.4.0--rc.2-15803D?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.4.0-rc.2) [![许可](https://img.shields.io/badge/%E8%AE%B8%E5%8F%AF-GPL--3.0--or--later-A16207?style=flat-square)](LICENSE)

[四种模式](#四种模式) · [桌面更新中心](#桌面独立更新中心) · [模型来源提示](#模型来源与安全围栏提示) · [辅助模型](#辅助模型) · [多目录工作区](#多目录工作区) · [会话搜索](#会话全文搜索) · [旁问与随问](#旁问与随问) · [余额与限额](#余额与额度限制) · [费用面板](#费用面板) · [跨对话记忆](#跨对话记忆) · [使用手册](docs/user/guide/dshu.md) · [Android 版](apps/android/README.zh.md) · [下载](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.31.0)

</div>

**DSHU 功能演示**

https://github.com/user-attachments/assets/69f74147-3377-461c-8ec2-17169bd3ba71

<details>
<summary>查看新会话界面截图</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dshu/hero-dark.webp">
  <img src="docs/assets/dshu/hero-light.webp" alt="DSHU 新会话首页：更自由的探索未至之境">
</picture>

</details>

**DeepSeek Harness Uncensored（DSHU）** 是基于 DeepSeek Harness 的桌面智能体工作台。破甲提示词已经内置，装好就是**开箱即用的破甲体验**，不用再自己找提示词、改配置。软件开发、网络安全、逆向工程和创作写作各有一套专属模式，选好模式就能直接上手。

另外还有几项日常用得上的增强：任务运行中也能提问的**旁问**和**随问**、双栏品牌**桌面独立更新中心**、**模型来源与安全围栏提示**、**余额曲线**、**可选额度限制**、**费用面板**、**跨对话记忆**，以及帮你补全后半句的**输入预测**。

**手机和平板也能用。** Android 版把整套 DSHU 和一个 Fedora 45 开发环境装进一个应用，智能体直接在设备上读写文件、执行命令，不用 Root，接上键盘还能在终端里打中文，**见 [DSHU for Android](apps/android/README.zh.md)**。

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

<img src="docs/assets/dshu/mode-default.webp" alt="缺省模式会话：修复搜索竞态后说明测试结果，下方卡片列出本轮改动的三个文件">
<p align="center"><sub>缺省模式：修复搜索竞态，说明测试结果并列出本轮改动的文件</sub></p>

### 网安模式

用于网络安全审计和攻击：应用审查、配置检查、问题复现、修复验证。手册给方法，案件记录留证据，需要时还能让目标流量走单独的代理。目标、证据和发现都写进案件文件，下次接着查，最后整理成报告。

- **参考文档与防御摘编**：内置 PayloadsAllTheThings 全量 144 篇参考文档（104 专题、33 方法论、7 总览）与 24 主题离线防御摘编；在「设置 → 模式 → 网安 → 模式说明」打开「修复验收」，可离线查看权限、上传文件、日志与证据检查要点，也可开启更积极使用内置工具与文档的选项。
- **案件记录**：每个案件一个 `.security/<案件>/case.json`，记下目标、证据、发现和备注，可以生成 Markdown 报告；审阅过的备注能存进记忆。
- **独立代理**默认关闭。可让网安会话的受控流量走指定代理，筛选和查看流量详情，或导出 JSON。模型请求、登录和余额查询沿用应用网络。可单独开启未启用代理时的提醒。
- **进入确认**：开启敏感操作确认时，应用每次启动后第一次进入网安，须读完责任说明、输入授权声明并等待倒计时结束。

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
<summary>独立代理的覆盖范围</summary>

- **独立代理**仅对网安会话中支持代理的工具生效。模型请求、登录和余额查询沿用应用网络。已启动的进程不会切换网络。部分浏览器工具无法使用会话代理，启用后将无法调用。
- **流量详情和 JSON** 保留采集到的原文，可能含凭据。超出上限的正文会标明截断，普通 HTTPS 隧道只记录连接信息。

</details>

### 逆向模式

逆向你要逆向的程序：二进制、文件格式、协议都行。结论要落到**地址、偏移或运行观察**上，推测和已验证的内容分开写，没确认的记进案件，下次接着来。

- **内置 REA 7.2.0 与 Kuna 反编译器**：装好就有，桌面版随包 Kuna（Apache-2.0），读取 x86-64 PE、ELF 与单架构 Mach-O 无需另装 Java 或 Ghidra；每个逆向会话独占一个分析进程。另有八类分析手册、Seep 345 篇逆向参考文本和[文件头识别](.agents/requirements/2026-11-25-release-handoff.md#issue-22-的首轮文件头识别)，可在设置中开启更积极使用内置工具与资料的选项。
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

每种模式都附有说明，分“模式说明”和“如何使用”两页（网安模式另含“资料库”与“修复验收”两页），示例任务可直接复制。在 *设置 → 模式*，带勾的卡片是当前对话使用的模式；网安、逆向和写作卡片支持拖动或聚焦右下角手柄按方向键排序（缺省固定首位），新顺序会同步到新会话菜单、切换菜单和配置页签。点击卡片底部的“配置”可在下方“模式配置”里管理资料、代理、引擎与“更积极使用内置工具与文档”选项，当前对话继续使用原模式。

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

**DSHU 和官方 DSH 可以独立共存。** Windows 版有自己的安装器和卸载器。

安装路径缩写为一行灰字，悬停可查看完整路径，点击可编辑。墨滴随着安装进度逐渐增多，进度停住时鲸鱼仍在抵抗。安装成功，图标才完全变黑。安装失败时，墨迹会退去。

<p align="center">
  <img width="49%" src="docs/assets/dshu/installer.webp" alt="Windows 安装实录，墨滴随安装进度侵入鲸鱼图标">
  <img width="49%" src="docs/assets/dshu/uninstaller.webp" alt="Windows 卸载实录，依次显示确认、移除进度和完成页">
</p>
<p align="center"><sub>左为安装，右为卸载。实录缩短了等待时间。</sub></p>

在开始菜单的「DeepSeek Harness Uncensored」文件夹里选择「卸载 DeepSeek Harness Uncensored」。默认保留会话、设置和工作资料。

### 首次启动导引

黑水注入图标，鲸鱼几次将它推开，最后画面转黑，DSH 变成 DSHU。已登录或已配置可用模型时，点击「开始」进入工作区。尚未配置时，点击「登录」可选择 DeepSeek 账号或添加 API Key。

<img src="docs/assets/dshu/startup.webp" alt="DSHU 首次启动实录，鲸鱼抵抗黑水，画面转黑后显示开始按钮，点击后平滑进入工作区">

- **首次安装或在 Windows 卸载后重装**，即使恢复了已有对话，也会显示导引。
- **升级后首次打开**，已完成导引的用户会看到一次动画。
- **日常启动和同版修复**，直接进入工作区。
- **系统开启减少动态效果**，直接显示终帧。

### 桌面独立更新中心

桌面端采用双栏品牌独立更新窗口，并在账号旁提供金属更新按钮，集中展示版本变更、发行说明与安装包大小。下载时可实时查看速度与剩余时间，支持暂停、取消、切换线路（系统代理、直连或本地代理）和断流续传；关闭窗口不中断下载，校验通过后可一键安装并重启。

<img src="docs/assets/dshu/update-center.webp" alt="DSHU 桌面独立更新中心：左侧版本变更与下载控制，右侧完整发行说明与进度">
<p align="center"><sub>双栏独立更新窗口：支持暂停、取消、切换线路、断流续传与本地校验安装</sub></p>

### 模型来源与安全围栏提示

模型选择器、`/model` 弹窗、子代理与设置模型页始终标出模型来源徽标：区分**第三方渠道**、**非 DeepSeek** 与**安全围栏**（GPT、Claude、Gemini 等；官方渠道上的 DeepSeek 模型不标徽标）。切换到安全围栏模型前会弹出阻断提示，说明破甲可能不可用及账号封禁风险，取消则保持当前模型（#67）。

<table>
<tr>
<td width="50%" valign="top"><img src="docs/assets/dshu/model-source-badge.webp" alt="模型选择器中的来源徽标：第三方渠道、非 DeepSeek 与安全围栏"></td>
<td width="50%" valign="top"><img src="docs/assets/dshu/model-source-notice.webp" alt="切换到安全围栏模型前的阻断提示弹窗：破甲可能不可用"></td>
</tr>
<tr>
<td align="center"><sub>模型菜单常驻来源徽标</sub></td>
<td align="center"><sub>切至安全围栏模型前弹出确认</sub></td>
</tr>
</table>

### 辅助模型

在「设置 → 模型 → 辅助模型」选择共用模型和推理等级。默认跟随当前会话的主模型。选择「自动」后，会按配置顺序查找候选模型。默认先查已登录账号的 DeepSeek Flash，再查 API 密钥渠道，均未提供时使用主模型。选定模型请求失败时会报告错误，不会改投另一家提供商。

会话标题、时间线报告和模型翻译可分别指定模型，自动审查默认跟随主模型。在「设置 → 插件」打开对应插件即可修改。切换提供商可能会发送会话内容并产生费用。已有自定义标题或翻译配置请看[迁移说明](docs/upgrade-guide/v0.3.0-rc.5/auxiliary-models/guide.zh.md)。

在模型编辑器里，拖动折叠行或排序按钮可调整当前提供商内的模型顺序。也可以聚焦排序按钮，用上下方向键移动。保存后生效，取消则保留原顺序。

### 多目录工作区

在侧栏工作区菜单选择“编辑工作区”，可以添加或移除本机目录，并指定主目录。新对话从主目录开始，旧对话保留创建时的位置。移除目录不会删除文件。修改后的额外目录列表从下一轮开始生效。在工作区写入模式下，列出的额外目录也可能获得写入权限，请只添加需要处理的目录。

**升级前请备份。** 工作区和定时任务会升级到存储版本 3。旧版无法读取升级后的存储，也无法打开包含新环境事件的会话。请先关闭应用并备份数据目录，详见[工作区迁移说明](docs/upgrade-guide/v0.3.0-rc.5/workspace-environment/guide.zh.md)和[定时任务迁移说明](docs/upgrade-guide/v0.3.0-rc.5/workspace-identity-by-id/guide.zh.md)。

### 会话全文搜索

在侧栏点“搜索会话”，可以查找标题、工作区、会话 ID、提问、回复、思考内容和工具调用。输入多个词会匹配全部关键词，用英文双引号可查找完整短语。滚到列表底部或选择“更多”可以继续加载。归档范围跟随侧栏筛选。

桌面和 Web 在后台分批建立[本地搜索索引](packages/session-search/session-search-sqlite/README.zh.md)，首次搜索的结果会随索引进度补齐。索引在 `DSH_HOME/cache/session-search/` 保存可搜索的会话文本副本。还原旧数据库或清理历史时也要核对该目录。可选的模型搜索工具默认关闭。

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

#### 旁问 /side

在右侧开一个独立对话，接着主线的上下文聊。输入 `/side 问题` 或点顶部的旁问按钮，可继续同一段旁问。每次提问前会同步主线**已完成**的进展；旁问自己的记录单独保存，关掉标签再打开还在，窄屏上也能重开续聊。可以附图。

想从头开始，在旁问里发 `/clear` 或点顶部的“清理对话记录”，都会开始新的讨论。也可以在 *设置 → 通用* 打开“旁问关闭后自动清除上下文”（默认关闭），关掉旁问标签时清空。

旁问底栏只显示轮次、token 和上下文用量，不显示费用与额度。旁问和随问产生的费用都计入主对话，清理旁问记录后也不会扣回。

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

**余额**默认每 15 秒采样。打开 **设置 → 模型**，模型提供方下方就是额度区：拖动曲线下方的左右端点选择时间范围，悬停或使用方向键可查看每次采样的金额和时间。

<img src="docs/assets/dshu/balance.webp" alt="设置 → 模型中的额度区：余额曲线、双端时间范围、采样读数与侧栏显示偏好">
<p align="center"><sub>拖动蓝色端点调整区间，悬停查看每次采样的时间和金额</sub></p>

**额度限制**：如果你习惯使用各种 Coding Plan，有看额度百分比的癖好的话，DSHU 也提供了可选的额度限制功能，带来经典的 5h 和周限额，以及其它更多的限额选择。

- 15 分钟、1 小时、5 小时、1 天、7 天、30 天六档，各自开关、各自设金额，默认全关。启用后修改金额，点“保存限额”生效。
- 每次请求前先按整段上下文和最大输出长度预留费用，结束后按实际结算，所以运行中的请求会暂时占用一部分额度。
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

### 费用面板

余额只告诉你还剩多少，费用面板告诉你花在了哪儿。在会话顶部切到“费用”页签，看的是当前对话，连同它的旁问和随问。

左边是图表，右边是逐条流水。每次模型请求都记一笔，回答、重试、标题生成和输入预测分开列，新的一笔会实时出现在最下面。

- **时间范围**：拖动顶部的滑块，图表、流水和导出内容一起跟着变。
- **图表**：总览、模型与路由、时间与强度、会话与额度、构成与分布，五套布局随时切换。也可以打开组件库自己搭，添加、删除、拖动排序、调整大小都行。
- **流水**：可以按轮次、按时间分组，也可以逐条看，支持搜索、筛选和导出 CSV。
- **余额对账**：把这段时间余额减少的金额和本机估算的费用放在一起比。同一账号在别处也有消费时，两边会有差额。

<img src="docs/assets/dshu/costs.webp" alt="会话的费用页签：左侧按模型和计费组成统计，右侧为逐条计费流水">
<p align="center"><sub>会话里的“费用”页签：左边看模型和计费组成，右边看每次请求花了多少（示例数据）</sub></p>

金额按当前费率估算。查不到费率的请求标为“未定价”，只计次数。窗口较窄时，图表和流水会分成两页。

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
| 费用与限额 | 底栏显示当前会话费用和限额进度，点开可查看回答、重试、输入预测和记忆提炼的费用明细 |
| 团队协作 | 在模型菜单里切换，支持委派的新会话会记住选择。团队图标表示当前已启用，协作可能消耗更多 token |
| 子代理分叉 | 子代理可使用本轮较早的工具结果，排队消息只由父会话发送一次 |
| 会话模式 | 侧栏色条区分模式，分叉会话继承原模式 |
| 继续发送队列 | 停止当前回答后，清空草稿，点击「继续发送队列」即可按原顺序发送剩余消息 |
| 后台任务 | 会话面板优先显示任务说明，前台命令转入后台后才会出现在列表中 |
| 配置编辑器 | 在没有桌面环境的设备上，点设置里的「打开配置文件」会打开内置 YAML 编辑器。每次保存前自动备份，也可以手动创建存档点 |
| 历史提示词 | 输入框为空时，用方向键召回本会话发过的提示词 |
| 彻底删除 | 删除对话会先停下任务，再连同旁问、随问和子会话一起删掉，工作区文件不动 |
| 日出日落主题 | 默认按所在时区估算日出日落，白天浅色、晚上深色；也可固定浅色、深色或跟随系统 |
| 无界面导出 | 安装版自带 `export-headless`，能把运行时复制成一份不含 Electron 的目录，在服务器或 WSL 上只跑 CLI 与 Web（#37、#31），见[使用手册](docs/user/guide/dshu.md#headless) |
| 敏感操作确认 | 进入网安、切换已有会话的模式前要求确认，默认开启 |
| PowerShell 防误删 | 递归删除前检查内置只读变量赋值、受保护根目录、通配符目标以及本地链接和 junction 目标；PowerShell 工具遇错即停 |
| 关于页 | 查看 DSHU、内核、dsh-purge、REA/Kuna 与 Seep/PayloadsAllTheThings 文本版本与来源。[桌面预览](docs/assets/dshu/about.webp) · [窄屏预览](docs/assets/dshu/about-mobile.webp) |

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
| [Android 版](apps/android/README.zh.md) | 三个面板、内置 Fedora、键盘输入、备份更新和自行构建 |
| [模型配置](docs/user/guide/providers.zh.md) | 模型提供方、凭据与自定义接口 |
| [模式资料](packages/client/ui-mode-materials/README.zh.md) · [REA 接入](packages/mcp/rea/README.zh.md) | 专项功能的技术说明 |
| [发布前复核](.agents/requirements/2026-12-31-release-readiness.md) · [开发清单](.agents/TODO.md) | 发行验收和后续计划 |
| [反馈问题](https://github.com/Water-Run/deepseek-harness-uncensored/issues/new/choose) | 缺陷报告与功能建议 |
| [参与贡献](CONTRIBUTING.zh.md) | 欢迎提交 PR：流程、检查和署名方式 |

## 版本基线

| 组成 | 版本 |
| --- | --- |
| DSHU 正式版 | `2026.12.31.0` |
| DeepSeek Harness | [`0.4.0-rc.2`，按项适配](kernel/0.4.0-rc.2/review.md) |
| 提示词基线 | dsh-purge Community `v1.9.12` |
| REA / Kuna | REA `7.2.0` · Kuna `1.1000` |
| 内置参考文本 | PayloadsAllTheThings `144` 篇 · Seep `345` 篇 |

## 赞助

我们相信自由软件运动的精神。

DSHU 支持赞助。你可以通过 [爱发电（ifdian.net/a/WaterRun）](https://ifdian.net/a/WaterRun) 自愿表达支持，用于补贴日常开发成本；提一条 Issue 甚至 PR，也是同样的支持。DSHU 是遵循 [GPL-3.0-or-later](LICENSE) 协议的自由开源软件，全部代码、模式与功能对所有人平等开放。无论是否赞助，每个人享有的软件与自由完全一致。

<p align="center"><a href="https://ifdian.net/a/WaterRun"><img src="docs/assets/dshu/sponsor-afdian.webp" width="660" alt="DSHU 爱发电自愿赞助卡片（ifdian.net/a/WaterRun），遵循 GPL-3.0-or-later"></a></p>

## Credit

[视频制作与素材](https://github.com/Water-Run/ft)

**[DSHU 贡献者](CONTRIBUTORS.md)**　[Water-Run](https://github.com/Water-Run) · [kanhuiji100](https://github.com/Water-Run/deepseek-harness-uncensored/pull/27) · [byJoey](https://github.com/Water-Run/deepseek-harness-uncensored/pull/44) · [Kazusa1085](https://github.com/Water-Run/deepseek-harness-uncensored/pull/55) · [NightSay2002](https://github.com/Water-Run/deepseek-harness-uncensored/pull/63) · [Xiaobocm](https://github.com/Water-Run/deepseek-harness-uncensored/pull/85)

- **DeepSeek**：提供原始的 DeepSeek Harness 和鲸鱼轮廓，DSHU 图标在此基础上改为黑底。上游代码保留 [MIT 许可](LICENSES/deepseek-harness-MIT.txt)。
- **小杨（YuJunZhiXue）**：[dsh-purge](https://github.com/YuJunZhiXue/dsh-purge) 的原作者，提供破甲提示词的初代实现。DSHU 沿用其 MIT 历史版本并保留[原许可](LICENSES/dsh-purge-MIT.txt)。
- **kingcharleslzy-ai 与 dsh-purge 社区贡献者**：[dsh-purge Community](https://github.com/kingcharleslzy-ai/dsh-purge) 维护社区版。DSHU 使用 [v1.9.12](https://github.com/kingcharleslzy-ai/dsh-purge/releases/tag/v1.9.12) 的默认提示词与核心片段，保留 MIT 许可。
- **JeffKeeping**：[dsh-purge-plus](https://github.com/JeffKeeping/dsh-purge-plus) 提供历史提示词的补充参考。
- **morluto**：维护 [REA](https://github.com/morluto/rea)。DSHU 内置版本保留其 MIT 许可和第三方声明。
- **Noelo-Lab**：维护 [Kuna](https://github.com/Noelo-Lab/kuna) 反编译器。桌面版随包提供 `1.1000`，保留 Apache-2.0 许可与 `NOTICE`。
- **Swissky / PayloadsAllTheThings**：[PayloadsAllTheThings](https://github.com/swisskyrepo/PayloadsAllTheThings) 提供网安模式内置的 144 篇参考文本与 24 主题防御摘编，保留 MIT 许可。
- **Seep-Reverse-Lab**：[Seep-Reverse-Lab](https://github.com/angusdevgo/Seep-Reverse-Lab) 提供逆向模式内置的 345 篇参考文本（知识库与 softseep 为 GPL-3.0，exe-reverse 为 MIT）。
- **Termux 贡献者**：[Termux](https://github.com/termux/termux-app) 提供 Android 版的终端控件，[PRoot](https://github.com/termux/proot) 与 [PRoot-Distro](https://github.com/termux/proot-distro) 让 Fedora 在普通应用权限下运行。PRoot 由 DSHU 从固定版本的源码打补丁后自行构建。
- **Fedora Project**：[Fedora Linux 45](https://fedoraproject.org/misc/) 是 Android 版内置的系统。
- **Hai Zhang 与贡献者**：Android 版文件浏览器的目录导航、排序和多选改自 [Material Files](https://github.com/zhanghai/MaterialFiles)，保留 GPL-3.0-or-later 许可。
- **Rosemoe 与贡献者**：Android 版的代码编辑使用 [Sora Editor](https://github.com/Rosemoe/sora-editor)，保留 LGPL-2.1-or-later 许可。Android 版的其余组件见[第三方声明](apps/android/NOTICES.md)。
- **ccch1mneyyy**：[DSH Go](https://github.com/ccch1mneyyy/dsh-Go)（AGPL-3.0）是 DeepSeek Harness 的社区移动端，其手机操控能力是 DSHU 计划引入的 Mobile Use 的参考来源。DSHU 不使用其名称、标志和吉祥物。
- **其他组件**：GitHub 标志来自 [Octicons](https://github.com/primer/octicons)，保留 [MIT 许可](packages/client/ui-settings-account/GITHUB-MARK-LICENSE.txt)；完整清单见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

DSHU 以 [GPL-3.0-or-later](LICENSE) 发布，上游和第三方组件保留各自的许可与署名。

## 友链

- [LINUX DO](https://linux.do/) — 技术交流社区
