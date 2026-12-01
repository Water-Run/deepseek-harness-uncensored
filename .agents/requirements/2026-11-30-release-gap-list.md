# DSHU 下一版本：完整缺口清单

本清单是 `2026.11.30-next-release-plan.md` 的执行版汇总，记录 DSHU 下一版本发布前**必须全部解决**的项目。每条都写明现状、判据和验收方式，不含猜测。

---

## A. 内核升级（alpha.2 → alpha.3）

### A1. 宿主面：已完成

合并树 `D:\Coding\dshu-kernel-alpha3-20261130` 的宿主侧六门全绿：原生插件、Host Typert、host compiler、Host bundle、CLI product version、Desktop bundle。此状态需在客户端面收口后重新整体验证一次。

### A2. 客户端面：1247 个类型错误，62 个包

这是当前最大的缺口。分布（带位置的 1244 条，无位置的 3 条）：

| 包 | 错误数 |
| --- | --- |
| `client/ui-settings-account` | 47 |
| `client/ui-workspace` | 42 |
| `client/ui-conversation` | 40 |
| `client/ui-session-status` | 38 |
| `client/ui-sidebar-right` | 31 |
| `client/ui-settings-models` | 30 |
| `client/ui-session-panel` | 30 |
| `client/ui-shortcuts` | 29 |
| `client/ui-sidebar-documentpreview` | 28 |
| `client/ui-subagent` | 26 |
| `core/agent` | 20 |
| `experimental/client-ui-forge` | 20 |

错误码分布：`TS1361` 218（类型只导入当值用）、`TS2339` 117、`TS7006` 112（隐式 any）、`TS2739` 102（缺属性）、`TS2345` 96、`TS6307` 67、`TS2322` 67、`TS2300` 64。

**根因已定性**：契约是**双向不一致**的。我们改过的接口缺上游成员（如 `ConversationViewDefinition` 的 `toolCallFocus`），上游补进来的组件又用我们没实现的成员。单纯补文件无效——实测补齐 176 个缺失文件后错误从 1086 涨到 1247。

**建议起点**：`api/session-controller` 的客户端契约。它是几乎所有客户端错误的交汇点，先对齐它再往上收 `ui-*`。

### A3. 合并遗漏：176 个上游文件（已补，需复核）

上游 `packages/` 下 13311 个文件中有 176 个在合并树里缺失，已按 alpha.3 全部补回：`session-persistence-sqlite` 69、`client/ui-sidebar-documentpreview` 17、`client/ui-conversation` 12、`client/ui-sidebar-browser` 10、`client/ui-chat` 9 等。补齐后须与 A2 一起复验，避免出现「补进来的文件与我们的实现重复」。

`packages/bundle/web-app/presets/cordis.patch.yml` 曾整体缺失（模式组合入口），补回后 `verify-cordis-config` 才能运行。

### A4. 重命名联动

上游把 `core/tool-executor-native` → `core/tool-registry-native`、`tool-executor-ptc` → `tool-registry-ptc`、`document/tool-office` → `document/tool-document`。所有按旧名引用的位置（写作资料、技能手册、bundle 配置、预设）都要跟着改，否则指向不存在的工具。

### A5. alpha.2 升级的历史遗漏：13 个包

`connector/` 系列 9 个（cli-account、dingtalk、feishu、linear、notion、tencent-docs、tencent-meeting、upstream-skills、wecom）、`client/ui-connector-account`、`client/ui-session-panel`、`client/ui-session-status`、`mcp/mcp-account`、`session/session-persistence-sqlite`。已在合并树恢复并接入构建；须验证这些包在 alpha.3 契约下编译通过且能正常挂载。

### A6. 新功能挂载（已进 base bundle，待验证）

`packages/bundle/base/cordis.patch.yml` 已追加 14 行：`text-to-speech`、`text-to-speech-deepseek`、`speech-to-text-deepseek`、`read-aloud`、`shared-texture`、`mcp-account`，以及 7 个连接器与 `cli-account`；依赖、路径映射、host 引用同步补齐。

**待办**：客户端行（`ui-responsive`、`client-ui-read-aloud`、`client-ui-sidechat`、`client-ui-connectors`）尚未进 `bundle/web-app`；所有新行需要一次真实启动验证（凭据类连接器未配置时的降级行为也要确认）。

### A7. 内核 pin 与版本号

- `kernel/0.2.3-alpha.3/source.json` 未创建，`dshu.patch` 未生成。
- `scripts/prepare-kernel-candidate.mjs:8` 仍写死 `0.2.3-alpha.2`。
- `product.json` 的 `upstreamVersion` / `upstreamCommit` 仍是 alpha.2。
- 全仓 `system-prompt*.expected.md` 等 164 个快照夹具未按新内核重录。

---

## B. DSHU 自有功能的保留验证

合并后必须逐项人工复验，不能只看编译通过：

1. 四模式与模式锁（缺省/网安/逆向/写作）
2. 旁问（side conversation）与底栏读数
3. 随问
4. 额度、余额曲线（含「上升走垂直」的两次修复）
5. 输入预测
6. 跨对话记忆
7. 写作资料
8. REA（含本轮新增的 persona 使用指引）
9. 破甲（armor）与 `prompt-appends`
10. 插件管理、代理面板
11. 语音输入（`client-ui-voice-input`）
12. 目标保护

其中 2、9、10 在合并中已出现过丢失（`allowSessionNesting`、`toolCallFocus`、`InputBar` 被污染），属高风险项。

---

## C. 测试与门禁

### C1. 快照套件：262 项失败

`pnpm run test:snapshot` 当前 262 失败 / 24 通过 / 48 跳过。抽样确认失败形态是「夹具自洁性断言」（`expect(scrubModelRequestBulk(expected)).toBe(expected)`），即已提交的 JSONL 里残留未擦除的 bulk。

**注意**：`test:snapshot:refresh` 不可用——它会把绝对路径和未脱敏内容直接写进夹具（实测 486 个文件被污染，已回退）。必须用带 `DEEPSEEK_API_KEY` 的 `test:snapshot:record` 正式重录，或先修擦除器。

### C2. `test:gui`：132 项失败

全部落在本次改动未触碰的包（shortcuts 14、open-in-app 15、ui-layout 7、ui-sidebar-files 9 等），属既有漂移。发布前需确认是环境问题还是真回归。

### C3. 既有门禁红

- `verify-package-readme-limitations`：`target-protection`、`mcp/rea`、`util/product-version` 三个包的 Known Limitations 段落不合规。
- `verify-export-jsdoc`：27 处导出缺 JSDoc（多为 `workspace`）。

---

## D. 已知限制（需在发布说明中如实声明）

1. 服务商侧 `CONTENT_REFUSED` 直接结算的轮次不重试——该事件在产生回答前结束该轮，当前没有任何接缝能重开。
2. `prompt-appends` 的显式 `order` 可配到破甲块之后（默认区间 100–990 安全），属部署方选择，包不代管。
3. 合并树中 REA 工具注册失去了激活期闸门（`when` 选项在新 API 中不存在），需运行时确认 REA 关闭时工具不会外泄。
4. `target-protection/src/mcp.ts` 已退役（`mountMcpClient` 不复存在），该包的安全模式 MCP 路由待重新设计。
5. `cua` 的鼠标控制模块（`mouse-control.ts`）回退保留，但依赖的上游 API 仍需核对。

---

## E. 打包与发布

1. Windows x64 安装包已产出（`2026.11.30.0`，424 MB）；内核升级后需重新打包，版本号必须再次递增。
2. macOS（arm64）、Linux（x64 DEB/RPM、arm64 DEB）安装包未产出。
3. `latest*.yml` 已随包生成，应用内更新依赖它；本轮 #35 修复让更新检查在 API 限流时也能靠它工作。
4. **不创建 GitHub Release、不上传资产**，除非另行授权。

---

## F. 建议执行顺序

1. 对齐 `api/session-controller` 客户端契约 → 逐包收 `ui-*`，直到客户端聚合归零。
2. 重跑宿主六门 + 客户端门，确认整体绿。
3. 逐项复验 B 组功能，重点 2/9/10。
4. 重录快照（需密钥）→ 跑 `test:snapshot` / `test:expected` / `test:gui`。
5. 写 `kernel/0.2.3-alpha.3/source.json` 与 `dshu.patch`，改 `prepare-kernel-candidate.mjs` 常量，更新 `product.json`。
6. 三个平台打包，递增版本号，整理发行说明。
