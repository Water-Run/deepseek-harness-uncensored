# alpha.3 合并保留旧版源码的逐路径核对（2026-12-04）

合并提交 `b745294beb` 对同路径文件保留了 DSHU 一方的内容，其中 52 个文件在上游 `dsh-v0.2.3-alpha.2..841f76d3c5` 期间也改过。本文按文件给出「保留的版本是否真的丢掉了上游行为」的判定，方法见[缺口台账](2026-12-04-alpha3-release-gaps.md#保留旧版源码的核对方法)，路径清单见[逐路径索引](2026-12-04-alpha3-retained-source.tsv)。

判定取值：**已含** 保留版本已满足上游契约；**缺口** 上游行为缺失且属产品面；**取舍** 有意保留的产品选择；**未判定** 缺少可用的新鲜度证据。

## 本轮已修的缺口

| 范围 | 缺陷 | 证据与修正 |
| --- | --- | --- |
| `packages/mcp/rea` | `agent.ts`、`header-identification.ts` 仍按已删除的 `{ when }` 条件注册传第二实参，运行时被静默丢弃：REA 关闭时工具仍出现在模型目录，与包 README 的可见性契约相反 | 改为跟随 `ctx.rea.options.enabled` 注册/注销并监听 `loader/volatile-update`；删除 `tsconfig.json` 的 `exclude`，`packages/mcp/rea` 13 项测试全通过 |
| `packages/fs/fs-sandbox` | `SandboxedFileSystem` 未覆盖 `writeBytes`，二进制写入直接落到 `LocalFileSystem`，绕过只读/工作区围栏 | 按 `writeText` 补 `writeBytes` 围栏；`packages/fs/fs-sandbox` 35 项测试全通过，其中「denies a byte write」此前失败 |

## 待处置缺口

按严重度排列，均已在当前树上复现失败测试或缺失调用点。

| 路径 | 结论 | 要点 |
| --- | --- | --- |
| `apps/desktop-host/src/index.ts` | 缺口 | Host 入口按 `argv[5]/[6]` 取位置参，忽略 `host-process.ts` 传入的 `--frame-receiver-path`；`desktopFrameReceiver` 服务不存在，`sharedTexture` 未装载，帧转发链整条不成立 |
| `apps/desktop/scripts/dev.ts` | 缺口 | 缺 shared-texture 与 workspace 原生包构建步骤 |
| `packages/boot/plugin-manager/src/index.ts` | 缺口 | `installPluginReference` 从未被调用（`plugin-reference.ts` 与测试都在）；`updateBundle` 忽略 `approvedBuilds`；`unsupported-platform` 不带 `platforms`。`tests/manager.spec.ts:2717` 失败 |
| `packages/api/workspace-files/src/index.ts`、`changes.ts` | 缺口 | `confine()` 不返回 `workspacePath`、拒绝工作区内的软链目录；`descent.ts` 已合并但无调用方 |
| `packages/experimental/liveshare/src/host/owner-authorization.ts`、`owner-http-routes.ts`、`relay-authority.ts` | 缺口 | 无 `settle`/`read` 与 `mode=poll`，与已合并的客户端登录流程不匹配；`ok:false` 不带 `failure` 判别 |
| `packages/ssh/fs-ssh/src/index.ts`、`packages/ssh/ssh/src/helper.ts` | 缺口 | 无 `writeBytes`，字节物化在 SSH 工作区必然失败 |
| `apps/desktop/src/update-settings.ts`、`settings-file.ts`、`update-coordinator.ts`、`ui-settings-general/locales.ts` | 缺口 | 无设置文档版本与 `channelUnlocked`，更新渠道选择器永不显示；`installDesktopUpdateProvider` 未接入，feed 头缺 config-version/channel-source |
| `packages/client/ui-conversation/src/client/contract/system-prompt.ts` | 缺口 | 缺 `SystemPromptState.sections` 折叠，请求检查面板的结构化分节永远为空 |
| `packages/preset/agent-preset-registry/src/index.ts`、`preset.ts` | 缺口 | `default` 仍为必填，无 `agent-preset/no-default`；未配置默认预设的 profile 在 Config 校验阶段失败而非按调用决定 |
| `packages/session-query/session-log-export/src/archive.ts` | 缺口 | 未按 `header.origin === 'subagent'` 过滤，导出会多收侧会话 |
| `LogoutIcon.tsx:3`、`Icons.tsx:2`、`seed.ts:13` | 缺口 | 仍从 `ui-primitives` / `ui-dockkit` 包根导入，这两个包源码已只有 `src/client` |
| `packages/extensions/cordis-client-runner/src/client/slot-catalog.ts` | 缺口 | `gen-client-catalog --check` 报 stale |
| `apps/cli/src/profile-boot.ts` | 缺口 | 未调用已导出的 `reportBundlePluginWarnings`，启动期 bundle 警告不打印 |
| `context-menus.tsx`、`navigation.ts`、`timeline/delegation.ts`、`dev-web.ts`、`rescope-vendor.ts` | 缺口 | 分别为「复制会话 ID」菜单、分叉排序、`timeline/installation` 事件、`--isolate` 开关、vendor rescope 五项重命名 |
| `apps/desktop/scripts/publish-desktop-ci.ts`、`rollback-desktop-channel.ts` | 取舍 | DSHU 自 alpha.2 起裁掉上游 COS 发布流水，发布走自有渠道 |
| `apps/desktop/src/runtime-tree.ts` | 取舍 | 上游删除 installed-update qualification，DSHU 保留该功能 |
| `ui-chat/src/client/apply.ts`、`ui-settings-general/GeneralSection.module.css`、`ui-settings/src/client/index.ts` | 取舍 | 未采用上游通用设置分组 |
| 纯样式与注释差异（`*.module.css`、`platform.ts`、`update-channel.ts`、`text-interaction.ts` 等） | 已含 | 语义等价或仅注释 |
| `packages/extensions/cordis-client-runner/src/client/api-catalog.ts` | 未判定 | 其新鲜度门禁因 `product.json` 版本不一致早退，需先恢复可运行的 `gen-cordis-inspect-catalog --check` |

## 已知的既有测试失败

以下包在当前树上有失败项，尚未逐项归因。它们与本轮四模式恢复无关，但会挡住「全仓回归通过」的结论。

| 包 | 现象 |
| --- | --- |
| `packages/bundle/web-app` | `web-app.spec.ts` 20 项、`browser-defaults.spec.ts` 6 项、`document-preview.spec.ts` 1 项、`desktop-office.spec.ts` 5 项失败；失败点在 `openBrowser` 与 Office 装配的等待上 |
| `packages/preset/agent-preset-registry` | `registry.spec.ts` 4 项失败，仍在调用已删除的 `ctx.tools.schemas()` |
| `packages/boot/plugin-manager`、`packages/api/workspace-files`、`packages/ssh/*`、`packages/session-query/session-log-export`、`packages/experimental/liveshare` | 与上表缺口一一对应，共 25 项失败 |

`verify-md-wrap`、`verify-translation-pairing`、`verify-doc-refs`、`verify-tsconfig-paths` 在主干上另有既有失败，位置不在本轮改动范围内。
