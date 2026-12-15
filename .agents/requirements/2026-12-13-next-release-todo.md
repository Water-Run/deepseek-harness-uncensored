# DSHU 下一版开发与发布台账（2026-12-13 起）

本台账对应[下一版范围定稿](2026-12-13-next-release-plan.md)，自已发布正式版 [v2026.12.12.2](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.12.2)（`313cfad626`）起跟踪下一正式版的开发、验证与发版。上一正式版完整记录见[上版台账](2026-12-08-next-release-todo.md)。

[12 月 14 日缺口清单](2026-12-14-release-gaps.md)列出 `rc.1` 与 `rc.2` 的差异及建议顺序。下文保留原定升级目标，选定版本后更新。

## 零、基线与分支收束

### 已发布基线：`v2026.12.12.2`

| 项 | 事实 |
| --- | --- |
| 标签 | `313cfad626`（2026-12-12 21:49 发布） |
| 附件 | 12 个：五个未签名安装包、macOS 更新 ZIP 与两份 blockmap、四份 `latest*.yml` |
| 版本身份 | DSHU `2026.12.12.2`、DSH `0.2.3-alpha.4`（按项适配）、REA `7.0.0`（274 工具）、Kuna `1.1000`、dsh-purge `v1.7.26`、Seep `8d28320793` |

### 分支收束（2026-12-13）

- [x] 在 `main` 上回滚 `fe07718920`，恢复新安装器与卸载器实现（与 `next/installer-ui` `9cf71e7f81` 的安装器源码、资产与文案逐字节一致），完整保留 `#48` 替换目录前 `kuna.exe` 非空普通文件检查与 `8882036e13` 之后的桌面测试及文档更新，同步对齐 `brand-identity.spec.ts`（4 份新安装器品牌图 SHA-256）与 `installer-locales.spec.ts`（114 条 `LangString`），重录 `apps/desktop/README.i18n.yaml`、`apps/desktop/packaging/README.i18n.yaml`（4 组桌面安装器单测共 50 条全绿）。
- [x] 落盘下一版范围定稿、本台账并同步 `.agents/TODO.md`、`.agents/HANDOFF.md` 与 `README.md` 导航链接。
- [x] 收束多余分支准备：已核对 `origin/next/installer-ui`（`9cf71e7f81`）与本地 `pr-44`（`3238e1c297`）均为 `main` 祖先、本地 `backup-before-msg-rewrite`（`94c4ddf3d4`）树与 `main` 上 `ce261f9d33` 一致；本提交合入并推送后删除上述本地与远端分支，本地与远端仅保留 `main`。

### 上版发布后跟进

- [ ] 逐平台复验上一正式版经公开更新通道发现、下载并安装 `v2026.12.12.2`。
- [ ] 回复 `#29` 下半（Seep 知识层已随 `v2026.12.12.2` 交付）；跟进 `#48`、`#50` 报告者复验结果。
- [ ] 评估 Windows 自定义长安装路径下 Git 的目录长度限制。

## 一、新安装器与卸载器

- [x] 恢复新安装器与卸载器实现进 `main`（欢迎页仓库链接与静态黑色方块、进度页 72 帧黑化故事动画与 96% Slogan 浮现、运行中原生提示弹窗、三页自定义卸载器、八语言文案及文档），保留 `#48` Kuna 文件检查与 `8882036e13` 版本比较修正。
- [ ] 在交互式 Windows x64 上运行 `pnpm --dir apps/desktop run test:installer` 与 `--uninstall-only`，确认 en_US 与 zh_CN 安装、三页卸载与渲染像素检查全绿。
- [ ] 出本版 Windows x64 真实安装包后，在本机运行 `pnpm run verify:desktop-sandbox -- -Installer <exe>`，确认安装与首次启动工作区可用。
- [ ] 完成实机安装／升级／卸载矩阵：从 `v2026.12.12.2` 与 `v2026.12.07.0` 覆盖升级、同版重装、跨目录替换、静默更新（`--updated`／`/KEEP_APP_DATA`）、运行中提示三分支（取消后安装按钮仍响应、关闭并继续、静默退出码 2）、交互式与静默卸载。
- [ ] 完成视觉抽检矩阵：8 语言 × 明暗主题 × 100%/200% DPI，确认文案、布局与关闭按钮状态正常。
- [x] 在 `发布稿/Release-下一版.md` 补录安装器与卸载器界面重做说明。

## 二、摘掉剩余「实验性」标记（独立代理与目标保护转正）

目标：完善并固化 `README.md` 中仅剩的两项带 `![实验性]` 徽章的 DSHU 功能（独立代理、目标保护），达到正式标准后去掉徽章与徽章说明；保留上游 `packages/experimental/*` 的分类。

### 2.1 独立代理

- [x] 审计 `packages/guard/security-proxy`、`packages/guard/security-proxy-local`、`packages/client/ui-security-proxy` 的桌面联动、连接测试、凭据保存与清理、流量筛选／详情／JSON 导出／清空、Host 切换状态回收及未开启提醒横幅，修复发现的缺口。
- [x] 以真实代理服务完成端到端验收：HTTP 与 HTTPS CONNECT、受控网页抓取、命令／终端、桌面侧栏浏览器、`launch` 模式 MCP 的路由限制、筛选与原文 JSON 导出，并核对模型请求／登录／余额不经独立代理。
- [x] 确认保持默认关闭，定向单元与客户端行为测试全绿。
- [x] 普通 MCP 按 Agent 隔离 HTTP 和 stdio 连接，工具与资源支持独立代理。回环测试覆盖监听器撤下、会话过期和关闭代理。

### 2.2 目标保护

- [x] 梳理 `packages/guard/target-protection` 与默认 `web-app` 组合的正式装配方案（保持所有保护规则默认关闭），明确哪些能力随默认包提供、哪些边界受平台或协议限制，并确保界面如实展示覆盖范围。
- [x] 审计并补齐本机文件、受控 HTTP、受控独立代理、受限子进程、SSH／数据库资源绑定、DB-IP Lite 数据校验与更新、规则版本冲突处理及准入审计面板的稳定性与失败收敛问题。
- [x] 完成默认关闭与按需启用两条路径的回归与实包验收，确保未启用时不干扰普通使用、启用后拦截与审计符合契约。

2026-12-14 验收使用 Windows x64 未签名桌面目录包和隔离的 Web 配置。首次关闭、确认开启、重启保留、关闭后重启恢复、规则重新启用、生产目标拒绝、审计不可写时停止操作均有对应验证。地区库采用 [DB-IP Lite 2026-12](../../packages/guard/target-protection/assets/NOTICE.md)。独立代理通过回环 HTTP、CONNECT 和 Electron 侧栏检查，导出与详情保留同一份内容。模型、登录和余额通过本机模拟服务核对路由。服务器资源仍需单独绑定，跨平台安装和升级留在安装器验收项。

- [x] 目标保护允许所有者按需导入已有 SSH 端点、SQLite 路径、PostgreSQL 和 MySQL 地址。草稿保存前不改变策略，不传递凭据。新连接、远端路径映射和协议身份校验仍由部署方管理。

### 2.3 标记与文档收口

- [x] 删除 `README.md` 第 75 行（独立代理）、第 77 行（目标保护）的 `![实验性]` 徽章及第 33 行实验性徽章说明。
- [x] 全面核对 `docs/user/guide/dshu.md`、`发布稿/项目介绍.md`（含第 23 行「实验性的设定集」）、包中英 README 与客户端语言字典，消除上述两项功能的残余「实验性」表述并保持已知边界如实记载。

### 2.4 单页首次导引

- [x] 桌面和 Web 首次使用只展示 DSHU 黑化动画与「直接进入」，取消启动时的强制账号、密钥和偏好设置。旧版完成状态与手动配置入口继续有效。
- [x] 检查 390 像素竖屏和窄横屏、减少动态效果、无密钥直接进入、刷新不重复以及旧版完成记录。
- [ ] 在下一版跨平台安装测试中复验全新安装与覆盖升级的首次启动。

### 2.5 工程和兼容性

- [x] 恢复 Host 测试、脚本和 Client 装配测试的类型检查。修正 Remote 声明的导入路径、重复编译产物和旧测试接口。
- [x] 按当前账号授权服务接入网页搜索，核对自定义端点、凭据撤销与登录入口。
- [x] 在 Fedora 上复验实验性 Python 运行时。固定 Linux 启动时的语言环境并在执行程序前移除该变量，保留既有的内存限制，255 项测试通过。

## 三、dsh-purge 核心升级至 v1.7.33

- [x] 审计上游 `v1.7.26...v1.7.33`（66 提交、123 文件，提交 `01891c7b6af36c143a4575eab9321e1a667e3f9d`）全部相关改动，重点核查 `lib/patches/shared.mjs`、`lib/boost.js`、`lib/patches/new-tools.mjs`、`lib/patches/opt-in.mjs`、`lib/continue-retry.js`、`scripts/check-prompt-030.mjs`、`test/liangshen-prompt.test.mjs` 与补丁 `#18`（重复调用提醒判定），记录吸收项与不吸收项。审计见[差异审计](2026-12-15-purge-v1.7.33.md#差异审计)。
- [x] 核对官方归档 `dsh-purge-community-1.7.33.tgz`（SHA-256 `118191c30086338244a05fb5fa93da0656d1b307d4265c5bd6940bd3480a48cc`），运行 `node scripts/sync-armor-core.mjs --ref v1.7.33 --commit 01891c7b6af36c143a4575eab9321e1a667e3f9d --time 2026-12-13T00:24:23Z` 更新 `armor-core.lock.json`。
- [x] 同步 `product.json`、`packages/context/uncensored-armor/src/{core,boost}/{en,zh}.ts`、`tests/core-sync.spec.ts`、`packages/context/uncensored-armor/README.md`、根 `README.md` 及三处夹具（`pack-local-packages.spec.ts`、`families.spec.ts`、`client-build-environment.client.spec.ts`）；按正文是否变动决定是否推进 `licensedContentCommit` 及重录快照。上游两个正文源文件逐字节未变，`licensedContentCommit` 不变，无快照需重录。
- [x] 跑通 `node scripts/sync-armor-core.mjs --check`、`uncensored-armor` 与夹具用例、`verify:dshu-primary-modes` 与 `verify:dshu-product-rows`；若改动模型可见提示词，补跑带 key 真实破甲回归。验证与一项既有夹具清单失败见[差异审计](2026-12-15-purge-v1.7.33.md#验证)。

## 四、内核升级至 DeepSeek Harness 0.3.0-rc.1

- [x] 拉取上游 `dsh-v0.3.0-rc.1` 和 `dsh-v0.3.0-rc.2`，核对提交差异和会话格式版本。
- [ ] 确定目标标签，为对应 `kernel/<版本>/` 生成 `candidates.tsv` 与 `review.md`。
- [ ] 完成变更分诊与引入方式决策（按[内核跟进策略](2026-12-01-kernel-tracking-policy.md)判定逐项引入或整树迁移例外），严禁 merge 上游历史进 fork `main`。
- [ ] 排查并解决重点冲突：上游实验性 `client-ui-sidechat`（`/side`）与 DSHU 旁问 `/side` 的命令／插槽／事件冲突；`SESSION_FORMAT_VERSION`／`SessionEventMap`／SQLite `SCHEMA_VERSION` 变更与升级指南；`dsh-purge v1.7.33` 的 0.3.0 提示词兼容性。
- [ ] 适配 DSHU 全部核心定制（四模式、破甲、REA 7.0.0 与 Kuna、Seep、旁问／随问、余额／限额、跨对话记忆、输入预测、无界面导出、PowerShell 防误删、独立代理与目标保护）。
- [ ] 同步 `product.json`、工作区内核清单与 `kernel/0.3.0-rc.1/{source.json,review.md,integration.md}`；同步更新[内核跟进策略](2026-12-01-kernel-tracking-policy.md)当前基线。
- [ ] 验证通过：`verify:dshu-primary-modes`、`verify:dshu-product-rows`、`pnpm run build`、定向单测、无密钥快照、TypeScript 与 Python SDK 期望输出。

## 五、发版与全平台验收

- [ ] 发版前按当天日期更新 `product.json`、桌面 `version` 与 CLI `dshProductVersion` 为 `YYYY.MM.DD.N`，定稿 `发布稿/Release-下一版.md`。
- [ ] 从同一干净源码提交在四台打包机构建五个安装包（Windows x64、macOS arm64、Linux x64 DEB／RPM、Linux arm64 DEB），全数通过 `runtime:declared-entries`、`runtime:smoke` 与桌面功能检查。
- [ ] 本机完成 Windows Sandbox `verify:desktop-sandbox` 与安装／升级／卸载复验；各平台真机带 key 跑通 `real-usage.mjs`。
- [ ] 使用发布工具暂存并核对全部 12 个附件及四份更新索引，仅上传 `upload-files.txt` 清单并公开发布。
- [ ] 发布后完成 `verify-release.mjs` 全 PASS，回填发行正文与 SHA-256，更新根 `README.md` 徽标、下载链接与版本基线表。

## 六、范围外（本版不承诺）

- Android＋PRoot Fedora。
- 全新独立安装器（继续维护本版恢复后的 DSHU NSIS 安装／卸载器）。
- PTC Python 运行时与个性化推荐。
- `#47` 其余待议反馈及 PR #44 暂缓项（若无单独确认不自动并入本版）。
- 上游 `packages/experimental/*` 插件去实验性或移除。
