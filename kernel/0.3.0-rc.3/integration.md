# RC.3 适配验收

[本轮筛选结果](review.md)基于上游标签提交 `181d6850adc0aee018af2e4d66def7f42f23e3be`。`product.json` 与工作区内核包版本声明指向 `0.3.0-rc.3`；DSHU 产品版本仍为 `2026.12.16.2`，下一版发行号与正式下载在打包时另行更新。

## 源码与检查

| 检查 | 结果 |
| --- | --- |
| `pnpm run typecheck` | 在预览批次、CUA 默认批次、提问超时批次、持有输入批次与 macOS 预览批次后共运行 5 次，每次 5 项 gate 通过。 |
| `pnpm run build` | 12 项 gate 全部通过（约 83 秒），包含 native addon、Computer Use animator、Host/Desktop/Client bundle 与 Web build；记录 451 份 Client 产物与 25 个公开值。 |
| `pnpm exec vitest run packages/computer-use/cua-animations/tests packages/computer-use/app-cast/tests packages/shared-texture/frame-forwarding/tests` | 20 个测试文件、403 项通过（预览基础批次）。 |
| `pnpm exec vitest run packages/computer-use/cua/tests packages/bundle/web-app/tests/cua-platform.spec.ts` | 29 个测试文件、935 项通过、1 项跳过（CUA 默认批次）。 |
| `pnpm exec vitest run packages/interaction/user-questions/tests packages/client/ui-user-questions/tests packages/client/ui-approval/tests packages/computer-use/cua/tests packages/computer-use/cua-macos/tests` | 50 个文件通过、4 个跳过；1479 项通过、48 项跳过（提问超时批次）。 |
| `pnpm exec vitest run packages/experimental/liveshare/tests` | 130 个测试文件、1315 项通过（本地 owner-only 问答分类适配）。 |
| `pnpm exec vitest run packages/computer-use/cua/tests packages/computer-use/cua-windows/tests packages/computer-use/app-cast/tests packages/bundle/web-app/tests/cua-platform.spec.ts` | 47 个文件通过、4 个跳过；1202 项通过、9 项跳过（持有输入批次）；`run-code-composition.spec.ts` 单文件复跑 55 项通过。 |
| `pnpm exec vitest run packages/computer-use/cua/tests packages/computer-use/cua-macos/tests packages/bundle/web-app/tests/cua-platform.spec.ts` | 39 个文件通过、4 个跳过；1181 项通过、48 项跳过（首次使用提示）。 |
| `pnpm exec vitest run packages/computer-use/app-cast/tests packages/computer-use/cua-animations/tests` | 12 个测试文件、199 项通过（macOS 预览父子窗口批次）。 |
| `pnpm run verify-config-catalog`、`pnpm run verify-doc-graphs`、`pnpm run verify-client-catalog`、`pnpm run verify-cordis-catalog` | 配置目录、关系图、Client slot 目录与 Cordis API 目录均与本地生成器一致。 |
| `pnpm run verify-translation-pairing <pair>` | 发生冲突的 README、config-catalog、capability-seams 与 event-producer-consumer 配对记录已重新登记并通过命名检查。 |
| `pnpm run doc-sync` | README 链接与长度检查通过。 |
| `pnpm install --frozen-lockfile --lockfile-only` | 491 个 workspace 项目与锁文件一致（Already up to date）。 |
| `node scripts/verify-dshu-history.mjs origin/main HEAD` | 通过（仅快进，作者与历史范围合规）。 |
| `pnpm run hygiene` | 19 项通过、10 项失败（optional dependency imports、client packages、plugin record callers、no new unknown casts、empty catch、CSS selectors、theme attributes、Cordis root、plugin entry exports、Cordis config）。失败输出只指向本轮未改动的既有文件，交集里的两份 package.json 仅版本号变化；未发现本轮新增违规。 |
| `verify-type-equiv`、`verify-md-wrap`、`verify-export-jsdoc`、`verify-doc-budgets` | 仅 `verify-doc-budgets` 通过（7 份受预算文档均在限额内）；其余三项均为改动前既有失败（涉及未改动的 SSH、Terminal、PTC、快照提示词与 `ink-motion.ts` 等；`user-questions` 的 `AskUserQuestionIntent` 块在 `origin/main` 已漂移且本轮未改），未发现本轮新增漂移。 |
| `node scripts/verify-version-sync.ts` | 465 份内核版本声明一致（`0.3.0-rc.3`）；桌面与 CLI 的产品版本一致（`2026.12.16.2`）。 |
| `pnpm run verify:dshu-primary-modes` | 四个可见产品模式一致，`missing`、`unexpected`、`unavailable` 为空（缺省、网安、逆向、写作；`ptc`、`minimal` 为隐藏兼容项）。 |
| `pnpm run verify:dshu-product-rows` | 五个必需组件在配置中齐全，无 findings。 |
| `node scripts/sync-armor-core.mjs --check` | 四段正文与内置 `v1.8.11` 一致（上游默认正文 37,204 字节，摘要 `3d0fd89d…`）。 |

## 交互与平台检查

- 本地适配保留 `requireOptIn`、`blockPreview`/`blockAnimations` 默认拦截、`/std:c++20` 原生构建与 .NET 11.0.1 依赖锁定；`cua.patch.yml` 的 `requireOptIn: true` 在首次使用提示与后续批次后均保留。
- `cua-run-code` 原生通道夹具已采用上游 rc.3 最终版（13eb0d0d9e），修复组合测试中 Windows 窗口按键被报告为 `window input` 而非 `system input` 的不一致；这是上游分支合并后的最终行为。
- `pnpm run build` 的 Computer Use animator gate 在本机 Windows 编译通过（约 10.6 秒）；其余原生辅助程序（如 app-cast、cua-windows entry）的独立原生构建、macOS Swift 编译与真实桌面窗口操作未在本轮逐项执行，相关单测使用模拟原生行为。
- 冲突的 `snapshots/session/cua-*` 录制快照保留 DSHU 旧版本。`pnpm exec vitest run --config vitest.snapshot.config.ts snapshots/session/headless.snapshot.ts -t cua` 运行 9 项 CUA 场景（其余 277 项按过滤跳过），9 项均失败；首个差异是录制期望缺少 DSHU 的 `uncensored:armor`、`uncensored:capabilities` 系统段并使用 bash 布局而本机 Windows 使用 `tool:pwsh`。此外 rc.3 默认提供 `computer-use` 技能后，运行结果新增 `<available_skills>` 目录。这些快照需要在 Linux/macOS 标准回放环境按实际输出更新，本轮未在 Windows 覆盖录制。

## 仍待验证

- 五平台安装包与 Windows Sandbox、macOS 签名验收尚未执行；本机 `pnpm run build` 已通过（含 `build:check`），未覆盖 macOS Swift 打包编译。
- 无密钥会话回放（至少 CUA 相关场景）与两个 SDK 的投影快照需要在进入打包前按实际输出更新并记录。
- 产品基线中的 Windows 沙盒、macOS 签名、原位升级、真实模型图片与用户窗口权限验收仍需在正式打包阶段完成；本记录的通过项不构成安装包验收。
