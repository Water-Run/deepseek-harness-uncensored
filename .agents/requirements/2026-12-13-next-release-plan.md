# 下一版（2026.12.12 之后）范围定稿

本文件取代 2026-12-07 的上一版范围定稿，按操作者 2026-12-13 的确认件收束仓库分支并定稿下一正式版范围：全仓收束到唯一 `main` 分支，将此前暂缓的新安装器与卸载器界面恢复进 `main`，并确定三项主线更新——摘掉所有剩余「实验性」标记（独立代理与目标保护转正）、`dsh-purge` 核心升级至 `v1.7.33`、DeepSeek Harness 内核升级至 `0.3.0-rc.1`。逐项勾选与验收记录在[本版台账](2026-12-13-next-release-todo.md)。

## 零、基线与分支收束

已发布基线为 [v2026.12.12.2](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.12.2)（tag `313cfad626`，12 个附件、五个未签名安装包，发布记录见[上版台账](2026-12-08-next-release-todo.md)与[发行说明](../../发布稿/Release-2026.12.12.2.md)）。当前源码树产品版本基线为 `2026.12.12.0`，组件为 DeepSeek Harness `0.2.3-alpha.4`、REA `7.0.0`（274 工具）、Kuna `1.1000`、dsh-purge Community `v1.7.26`、Seep `8d28320793`。

**分支收束（本轮已执行）。** 按仓库「本地与远端仅保留 `main`」约束，收束全部历史与暂存分支：

1. 在 `main` 上回滚 `fe07718920`，恢复此前保留在 `origin/next/installer-ui`（`9cf71e7f81`）的完整新安装器与卸载器实现（`7680331fb2`、`b76b78defc`），保留 `#48` 替换目录前的 `kuna.exe` 非空普通文件检查与 `8882036e13` 之后的桌面测试及文档修复，并重录 `apps/desktop/README.i18n.yaml` 与 `apps/desktop/packaging/README.i18n.yaml`。
2. 删除远端分支 `origin/next/installer-ui`（`9cf71e7f81`，已为 `main` 祖先），删除本地多余分支 `pr-44`（`3238e1c297`，已为 `main` 祖先）和 `backup-before-msg-rewrite`（`94c4ddf3d4`，其树与 `main` 上 `ce261f9d33` 一致）。收束后通过 `git branch --list` 与 `git ls-remote --heads origin` 确认本地与远端均仅存 `main`。

上版发布后遗留的跟进项（上一正式版经公开更新通道发现并安装 `v2026.12.12.2`、回复 `#29` 的 Seep 下半、跟进 `#48` / `#50` 及评估 Windows 自定义长路径下的 Git 目录限制）并入[本版台账](2026-12-13-next-release-todo.md#零基线与分支收束)。

## 一、新安装器与卸载器收尾与验收

新安装器与卸载器源码、资产与八语言文案已直接恢复至 `main`：欢迎页显示产品仓库链接与静态黑色 DSHU 图标方块；进度页按安装进度播放 72 帧白转黑墨迹故事动画并在约 96% 浮现 Slogan；交互式安装发现运行中应用时弹出原生提示（取消并回到欢迎页／关闭并继续，静默模式仍以退出码 2 拒绝）；卸载器为确认、进度、完成三页原生自定义界面；`#48` 替换目录前的 `kuna.exe` 非空普通文件检查与 `8882036e13` 版本比较修正均已保留。

本版发版前需完成以下打包与实机验收：

- 自动化检查：在具备交互式桌面的 Windows x64 上复跑 `pnpm --dir apps/desktop run test:installer` 与 `--uninstall-only`，核对中英文安装与三页卸载冒烟及渲染像素检查全绿。
- Windows Sandbox 硬门：出本版 Windows x64 真实安装包后，在本机运行 `pnpm run verify:desktop-sandbox -- -Installer <exe>`，确认安装流程与首次启动工作区可用。
- 实机矩阵：从 `v2026.12.12.2` 与 `v2026.12.07.0` 覆盖升级、同版重装、跨目录替换、静默更新（`--updated`／`/KEEP_APP_DATA`）、运行中提示三分支（取消后安装按钮仍响应、关闭并继续、静默退出码 2）、交互式三页卸载与静默卸载。
- 视觉矩阵：8 语言 × 明暗主题 × 100%/200% DPI 抽检，确认文字不截断、按钮不溢出、标题栏与关闭按钮状态准确。
- 文档与发行说明：`apps/desktop/README.{md,zh.md}`、`apps/desktop/packaging/README.{md,zh.md}` 与 `docs/user/guide/dshu.md` 已随恢复同步；发版前更新 `发布稿/Release-下一版.md` 纳入安装器与卸载器界面重做。

## 二、摘掉所有剩余「实验性」标记（独立代理与目标保护转正）

按操作者 2026-12-13 确认，本项参照上一版对网安案件记录与逆向分析案件的处理方式（`c5bf363cd8`），完善并固化 `README.md` 中剩余两项带 `![实验性]` 徽章的 DSHU 功能，达到正式交付标准后摘掉所有剩余「实验性」标记，保留上游 `packages/experimental/*` 插件的实验性分类。

### 2.1 独立代理转正

归属包：`packages/guard/security-proxy`、`packages/guard/security-proxy-local`、`packages/client/ui-security-proxy`。

- 默认继续保持关闭。审计并补齐桌面联动、代理连接检查、凭据读写与清理、流量筛选／详情／JSON 导出／清空竞态、重连与切换 Host 状态清理以及未开启独立代理时的顶部提醒横幅。
- 以真实代理服务做端到端复验：HTTP 与 HTTPS CONNECT 隧道、受控网页抓取、遵守代理变量的命令与终端、桌面侧栏浏览器、`launch` 模式 MCP 的路由边界、筛选与原文 JSON 导出，并核对模型请求／登录／余额查询不经目标代理。

2026-12-14 确认独立代理用于用户自行调试。详情与 JSON 导出保留捕获的原始内容，包括 URL、请求头、响应头、正文和其中的业务凭据。超出采集上限时标明截断。普通 CONNECT 隧道只记录元数据。普通 MCP 的工具和资源在网安模式下按会话分流，启动发现仍用应用网络。stdio 服务器需支持代理变量。无法使用会话代理的浏览器提供方在代理生效时拒绝启动与调用。

### 2.2 目标保护转正

归属包：`packages/guard/target-protection`、`packages/client/ui-security-proxy`、`native/target-guard`、`apps/cli/config/examples/target-protection.yml` 及相关 Host/Remote/桌面装配。

- 明确产品装配与默认关闭边界：默认 `web-app` 常驻所有者设置入口，确认启用后才装配受控服务。保留自定义配置 `apps/cli/config/examples/target-protection.yml`，确保未启用时不改变普通用户默认行为，启用后执行覆盖状态、规则版本冲突、审计失败拦阻与 DB-IP Lite 数据更新校验全部如实呈现。
- 核验并补齐本机文件、受控 HTTP、受控独立代理、受限子进程、SSH 与数据库绑定及准入审计面板的缺口；对协议或平台边界（如入站、非 HTTP 透明协议或未接入后端）保持清晰、如实的说明与 UI 提示，不夸大覆盖面。

### 2.3 标记与文档收口

- 两项功能验收通过后，删除 `README.md` 第 75 行（独立代理）与第 77 行（目标保护）的 `![实验性]` 徽章及第 33 行的实验性徽章说明。
- 全面排查 `docs/user/guide/dshu.md`、`发布稿/项目介绍.md`（含第 23 行「实验性的设定集」核对）、相关包中英 README 与客户端语言字典中针对这两项功能的「实验性」残余表述，保持产品文档、提示文案与实际行为一致。

### 2.4 单页首次导引

桌面端与 Web 使用 DSHU 的标志、72 帧黑化动画和口号，仅保留「直接进入」。登录、密钥及偏好设置按需打开。保留旧版完成状态，支持键盘操作、窄屏和减少动态效果。

## 三、dsh-purge 核心升级至 v1.7.33

上游基线（2026-12-13 核对）：[dsh-purge Community `v1.7.33`](https://github.com/kingcharleslzy-ai/dsh-purge/releases/tag/v1.7.33)，提交 `01891c7b6af36c143a4575eab9321e1a667e3f9d`（`2026-12-13T00:24:23Z`），发布归档 `dsh-purge-community-1.7.33.tgz`（SHA-256 `118191c30086338244a05fb5fa93da0656d1b307d4265c5bd6940bd3480a48cc`），自 `v1.7.26` 起共 66 个提交、123 个改动文件。

执行步骤：

1. **上游差异审计**：GitHub 对比显示 `lib/patches/shared.mjs` 与 `lib/boost.js` 在 `v1.7.26...v1.7.33` 无改动，但新增或修改了 `lib/patches/new-tools.mjs`、`lib/patches/opt-in.mjs`、`lib/patches/index.mjs`、`lib/continue-retry.js`、`scripts/check-prompt-030.mjs`（DSH 0.3.0 提示词适配检查）与 `test/liangshen-prompt.test.mjs`，以及补丁 `#18`（重复调用提醒结果判定）。开工先逐项核查这些文件，明确哪些提示词、补丁或检查逻辑需要同步进 DSHU（特别是配合 `0.3.0-rc.1` 内核的提示词适配），哪些仅属社区打包器外壳而明确不引入。
2. **同步锁与元数据**：核对 `dsh-purge-community-1.7.33.tgz` 摘要后运行 `node scripts/sync-armor-core.mjs --ref v1.7.33 --commit 01891c7b6af36c143a4575eab9321e1a667e3f9d --time 2026-12-13T00:24:23Z`；同步更新 `product.json` 的 `purge` 块、`packages/context/uncensored-armor/src/{core,boost}/{en,zh}.ts` JSDoc、`tests/core-sync.spec.ts`、`packages/context/uncensored-armor/README.md`、根 `README.md` 版本基线与 Credit，以及 `apps/desktop/tests/pack-local-packages.spec.ts`、`scripts/release/families.spec.ts`、`scripts/client-build-environment.client.spec.ts` 三处夹具。若破甲正文未变则保留 `licensedContentCommit`；若正文有变则同步重录受影响快照与两端 SDK 期望输出。
3. **验收**：`node scripts/sync-armor-core.mjs --check` 通过、`uncensored-armor` 与夹具单测全绿、`verify:dshu-primary-modes` 与 `verify:dshu-product-rows` 通过；若改动模型可见提示词，补跑带密钥真实会话破甲回归。

## 四、内核升级至 DeepSeek Harness 0.3.0-rc.1

上游基线（2026-12-13 核对）：[DeepSeek Harness `dsh-v0.3.0-rc.1`](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.1)，提交 `bb6cdc38265d7e445b9ae6e18ff025cc918a9b87`（发布时间 `2026-12-12T12:06:13Z`），领先当前内核基线 `dsh-v0.2.3-alpha.4`（`da0d9842537f4ce472691d53ad9467eaa5a0b0a8`）共 765 个提交（跨 `dsh-v0.3.0-alpha.1`）。

执行方式遵循[内核跟进策略](2026-12-01-kernel-tracking-policy.md)与上游导入规则（单父提交导入，严禁把上游仓库历史 merge 进 fork `main`）：

1. **拉取与生成候选清单**：拉取上游 `dsh-v0.3.0-rc.1` 标签对象，生成 `kernel/0.3.0-rc.1/candidates.tsv` 与 `review.md`，按包与 `type(scope)` 清点 `dsh-v0.2.3-alpha.4..dsh-v0.3.0-rc.1` 全部变更、删改包、接口变化及会话格式/持久化改动。
2. **策略判定与分诊**：基于候选清单核对是否按默认「逐项引入（`source: "introduced"`）」推进，或因 `0.3.0-rc.1` 几乎全部引入或基础约定发生破坏性调整而触发策略中的「整树迁移例外」；将决定、理由及完整引入／跳过明细写入 `kernel/0.3.0-rc.1/source.json` 与 `integration.md`。
3. **重点冲突与 DSHU 定制核查**：
   - **旁问 `/side` 冲突**：`0.3.0-rc.1` 新增上游实验性侧栏对话插件（`client-ui-sidechat`，同样使用 `/side`），必须与 DSHU 自有旁问 `/side` 做命令、插槽、会话事件与默认组合冲突排查并明确取舍。
   - **会话格式与持久化**：核对 `SESSION_FORMAT_VERSION`、`SessionEventMap`、SQLite `SCHEMA_VERSION` 与升级指南，确保旧会话兼容并同步更新 TypeScript 与 Python SDK 期望输出。
   - **核心定制保留**：逐项复核四模式预设、破甲正文与 `dsh-purge v1.7.33` 0.3.0 适配、REA 7.0.0 与 Kuna 1.1000、Seep 知识层、余额与限额、跨对话记忆、输入预测、旁问与随问、无界面导出与 PowerShell 防误删。
4. **清单与验证**：同步 `product.json` 与各工作区清单版本，记录 `kernel/0.3.0-rc.1/{source.json,review.md,integration.md}`；通过 `pnpm run verify:dshu-primary-modes`、`pnpm run verify:dshu-product-rows`、`pnpm run build`、定向单测、无密钥快照以及 TS／Python SDK 检查。

## 五、发版与全平台验收

按[发布定义](../HANDOFF.md#发布定义强制)与[发布事故复盘](2026-12-06-release-failure-review.md)执行：同一干净源码提交构建四平台五包（Windows x64 在 `blue`、Linux x64 DEB 在 `red`、RPM 在 waterrun 跳板机、Linux arm64 在 `dgxspark`、macOS arm64 在 `yymacstudio`），打包内全过 `runtime:declared-entries` 与 `runtime:smoke`；本机过 `verify:desktop-sandbox` 与新安装／卸载器矩阵；各平台带 key 过 `real-usage.mjs`；经 `deliver`／`deliver:github` 暂存并仅上传 `upload-files.txt` 全部 12 个附件；发布后跑 `verify-release.mjs` 全 PASS 并回填发行正文哈希与根 `README.md`。

## 六、推进顺序与风险

建议推进顺序：**内核 `0.3.0-rc.1` 候选清点与升级** → **`dsh-purge v1.7.33` 升级与 0.3.0 提示词适配** → **独立代理与目标保护转正并摘掉剩余实验性徽章** → **新安装／卸载器实机与沙箱验收及全平台发版**。这样独立代理、目标保护与打包脚本只需在目标内核上验证一次，避免反复适配。

主要风险：

1. 上游 `0.3.0-rc.1` 领先 765 个提交且引入带 `/side` 的实验性侧栏对话插件，若不先做命令与状态边界隔离，可能与 DSHU 现有旁问 `/side` 冲突。
2. `dsh-purge v1.7.33` 新增 `scripts/check-prompt-030.mjs` 与新工具／可选补丁调整，升级时不能只改锁文件，必须结合 `0.3.0-rc.1` 实测破甲提示词与重调提醒行为。
3. 目标保护当前没有默认 `web-app` 挂载行，且存在明确声明的边界限制；转正必须做到默认关闭、状态如实呈现、边界清晰可验证，不可用删徽章代替功能收敛。
4. 新安装器与卸载器验收依赖本机交互式桌面与 Windows Sandbox，远端打包机 `blue` 不提供 Sandbox 环境。
