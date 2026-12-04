# DSHU 2026.12.04.0 安装包逐项功能检查（2026-12-04）

对照 `2026.12.04.0` Windows 安装包与其源码，逐项判断能否作为正式发布。结论先行：**上一轮交付的包不能发布**。合并时还有三行产品装配被丢掉，本次已修复并新增门禁；修复后重新打包，安装包与证据见文末。

## 一、合并时丢掉的产品装配

按 `packages/bundle/base/cordis.patch.yml` 的 Loader 行与 `a436704bb3`（合并前）逐行对比：

| 行 | 包 | 性质 |
| --- | --- | --- |
| `uncensored-armor` | `@deepseek-ai/dsh-uncensored-armor` | **破甲正文**整段不见了：中文 14,323 字的 `ARMOR_ZH`，英中两份都还在包里，只是没有任何装配加载它 |
| `refusal-retry` | `@deepseek-ai/dsh-refusal-retry` | **拒答重试**护栏整行消失，`arms/maxPerTurn/maxPerSession` 配置一并丢失 |
| `tool-fs` 的 `config.applyPatch: false` | `@deepseek-ai/dsh-tool-fs` | 产品原本关掉 `apply_patch`，合并后被重新打开 |

同一个合并提交 `b745294beb` 还把 `product.json` 里的 `purge`、`rea` 两个元数据块整段删掉（`git show b745294beb:product.json` 已无这两个键）。后果是**关于页**把 `dsh-purge Community 集成` 与 `REA` 两节整体隐藏：

- 客户端关于页按 `process.env.DSH_CLIENT_PURGE_VERSION` / `DSH_CLIENT_REA_VERSION` 是否存在决定渲染（`AboutDialog.tsx:58-59,123-144`）；
- 这两个值由 `scripts/client-build-environment.ts` 从 `product.json` 读出并注入，键没了就静默变成 `undefined`；
- 桌面原生关于框（`apps/desktop/src/about.ts` + `locale.ts` 的 `aboutDetails` 模板）同源，一起变空。

因此用户看到的关于页只剩「基础与许可 / 源码 / 版本 / 编译时间」，REA 与 dsh-purge 全部消失。


两个包同时还有同一个清单陷阱：`exports` 只暴露 `types`、`files` 只收 `.d.ts`（`private: true`），即使行接回来也解析不到运行时。这与上一轮 `dsh-rea` 的成因相同。

已核对**不是**丢失的两项：`tool-executor-*` → `tool-registry-*`、`tool-office` → `tool-document` 是上游改名；`cordis-inspect-providers` 行的职责已由 `dsh-cordis-host-runner` 自身注册五个 Host inspect provider 承担（`packages/extensions/cordis-host-runner/README.md` 第 48 行），不需要单独一行。

## 二、逐项功能检查

装配位置：**H** = Host 平面（base/web-app 组合），**P** = 会话预设内。

| 功能 | 位置 | 证据 | 状态 |
| --- | --- | --- | --- |
| 破甲正文 | H `uncensored-armor` | `pnpm run test` 该包 7 项；`node scripts/sync-armor-core.mjs --check` → `armor core matches v1.7.25 (4 fragments)` | 已修复接入 |
| 破甲附加段（破坏性操作条款） | H `prompt-appends` | 配置 `presets: [safety/destructive-operations]`，语言跟随 `DSH_UNCENSORED_ARMOR` | 已在 |
| 拒答重试 | H `refusal-retry` | 恢复为 `arms: [1,2,3]`、`maxPerTurn: 3`、`maxPerSession: 6`；该包 26 项测试通过 | 已修复接入 |
| 四模式选择 | web-app 预设 | `verify:dshu-primary-modes` → `visible: [standard, security, reverse, writing]`，`matches: true` | 通过 |
| 缺省模式 | P standard | 34 行插件，18 个工具，memory `standard`，persona「coding agent」 | 通过 |
| 网安模式 | P security | 33 行，16 个工具，playbooks `[security]`，memory `security`，persona「security engagement」 | 通过 |
| 网安进入确认 | H 注册表 | `securityEntryPreset: security` + `requireSecurityEntryAcknowledgement: true`；`security-entry-registry.spec.ts` 17 项通过 | 通过 |
| 网安代理 | H | `dsh-security-proxy-local` + `dsh-client-ui-security-proxy` 均已挂载 | 通过 |
| 模式资料 | H | `dsh-api-mode-dossiers` + `dsh-client-ui-mode-materials` | 通过 |
| 逆向模式 | P reverse | 34 行，16 个工具，playbooks `[reverse]`，`rea/agent` 已挂载，memory `reverse` | 通过 |
| 逆向引擎 | H `rea` + 打包 | `dsh-rea` 服务行、`./agent` 出口、`rea-agents` 以 `shared` 补丁解包；该包 13 项测试通过 | 通过 |
| 写作模式 | P writing | 17 行，7 个工具，playbooks `[writing]`，不挂子代理 | 通过 |
| 历史兼容（PTC/极简） | P | 仍注册、不可选，打包烟测断言其不出现在新会话名单 | 通过 |
| 手册资产 | 打包 | `skill-playbooks` 归档内含 `assets/security`、`assets/reverse`、`assets/shared`、`assets/writing` | 已修复 |
| Office | 打包烟测 | DOCX/XLSX/PPTX → PDF、图像渲染、转换、重算全部通过 | 通过 |
| 余额与额度 | H | `dsh-balance`、`dsh-spend-limit` 已挂载 | 已在 |
| 会话面板 / 动作卡片 / 插件推荐 | H | `ui-session-panel`、`action-cards`、`plugin-recommendations` 已挂载 | 已在 |
| 定时任务 | H + P | `dsh-schedule`（Host）、`tool-schedule`（预设内） | 已在 |
| 记忆 | H + P | `api-memory-controller`（Host）、`memory/agent`（四个产品模式各有 mode） | 已在，但见下条 |
| 目标保护 | 非默认 | 只在 `apps/cli/config/examples/target-protection.yml` 出现；合并前后一致，属部署选择 | 未默认装配 |

## 三、上一轮登记的失败项：全部归因完毕

| 范围 | 原失败 | 定性 | 处理 | 当前 |
| --- | --- | --- | --- | --- |
| `packages/guard/target-protection` | 31 | **混合**：约 20 项是内核契约漂移下的陈旧夹具（`PtcRunResult.output`、`SystemPrompt.inject=['sessionProjections']`、根注册表 `setRoot`、`ProfileContext.overlayPaths`），11 项是**真实产品缺口** | 产品：`rules.ts` 增加「已 attest 的名字」通路、`native-gateway.ts` 逐地址复核传 `attestedNames`、`browser.ts` 改为 provider 注册期拒绝 + 逐调用守卫 | 795 通过 / 5 跳过（需 Windows WFP 原生 helper） |
| `packages/boot/plugin-manager` | 6 项失败 | **真实产品缺口** | 接入 `installPluginReference`、`updateBundle.approvedBuilds`、`unsupported-platform.platforms`、按名裁剪的 `listing()`、错误码化 | 全绿 |
| `packages/api/workspace-files` | 2 项失败 | **真实产品缺口** | `confine()` 返回 `{ target, workspacePath }` 并收录 `workspaceDescent`，`changes` 共用同一判定 | 全绿 |
| `packages/memory/memory` | 1 | **真实产品缺口**（合并时丢了 `{ when: () => ctx.memory.enabled }`） | 按 REA 头部识别器同款 `sync()` 模式改为挂载/注销同步，监听 `loader/volatile-update`（`{ global: true }`），并新增「关闭→撤回、开启→恢复、再关闭→再撤回」回归用例 | 39 通过 |
| `packages/preset/agent-preset-registry` | 4 | 陈旧测试（`ctx.tools.schemas()` → `getAll()`） | 迁移断言 | 106 通过 |
| `packages/bundle/web-app` | 38 | 陈旧夹具四类（`webserver/entry-url` 准入、`applyEntryPatches().data`、Loader `root`、Office 四个技能名） | 迁移夹具，断言不放宽 | 67 通过 |
| `packages/ssh/fs-ssh`、`ssh` | 失败 | **真实产品缺口**：无 `writeBytes` | 补实现（8 MiB 预检、base64、`writeBytesResultSchema`）与 helper 分支，并在 helper 侧先跑 `protection.check([...], 'mutate')`，否则字节写入可绕过远端保护规则 | 全绿 |
| `packages/session-query/session-log-export` | 4 | 无缺口（`origin !== 'subagent'` 判定已在 `07b5bae848` 落地） | 未改动 | 135 通过 |
| `packages/experimental/liveshare` | 23 文件 | **真实产品缺口**：Host 半边缺 poll 流程 | 对齐上游：`OwnerLoginRecord`/`settle`/`read`/`mode=poll`、轮询路由、`relay-authority` 的 `failure` 判别 | 1398 通过 / 13 失败（见下节） |
| `packages/skill/skill-office` | 模型可见文本 | **真实产品缺口**：技能正文与目录描述都写 `office_*`，实际工具是 `document_*` | 资产 4 个 `SKILL.md`、两份 README、6 个测试夹具、`apps/desktop/tests/office-resources.e2e.ts` 与 `apps/web/tests/shipped-composition.e2e.ts` 的期望工具名统一改为 `document_*`；97 份 `*.expected.jsonl` 的目录文案同步改写 | 该包 26/27 通过（余 1 项 `progressive-loading` 的 PTC 场景在改动前同样失败，见下节） |
| `packages/preset/agent-preset-registry` 的 `default` | 内核快照门禁 | **真实产品缺口**：`default` 写成 `.required()`，未配置该项的 profile 整条 entry 不激活 | 按上游改为可选，补 `requested()` 抛 `agent-preset/no-default`，`resolve`/`retain` 统一走它 | 106 通过；Web 组合本来写 `default: standard`，行为不变 |

集成复核：`target-protection`、`plugin-manager`、`workspace-files`、`memory`、`agent-preset-registry`、`web-app` 六包合计 **1769 通过 / 0 失败 / 13 跳过**（113 个文件）。

## 四、仍未消除的项

| 项 | 事实 | 影响与下一步 |
| --- | --- | --- |
| 录制的会话快照语料 | `pnpm run test:snapshot` 在本轮改动前后都是红的（348 项中 271 失败）。已定位两个互不相干的原因：①`agent-preset-registry` 的 `default` 被写成 `.required()`，没有配置该项的 profile（headless、多数会话快照）整个 entry 不激活，报 `ValidationError: invalid config: $.default missing required value` —— **本轮已按上游改成可选并补 `agent-preset/no-default`**；②个别场景的录制输入与期望不符（如 `office-authoring-checker` 录的是「Load the office skill」，期望文件写的是「Load the Office Word, PowerPoint, and Excel authoring skills」），属陈旧夹具 | ①修复后 `packages/preset/agent-preset-registry` 106 项通过、Web 组合配置本来就写了 `default: standard` 不受影响；②需要按 `DSH_SNAPSHOT=record` 重录（要 `DEEPSEEK_API_KEY`）。**因此本轮不能宣称快照语料全绿** |
| `viewer-*-artifact.client.spec.tsx` 12 项 | `web boot: @deepseek-ai/dsh-client-store must be built with staticLinked before shell assembly`；`tsconfig.base.json` 把该导入解析到 `src/index.ts`，测试看不到 static-linked 产物 | 源面/产物面装配缺口，不在本轮任何包内，需单独修 `packages/client/web` + `vitest.config.ts` |
| target-protection 残余 | 上游 alpha.3 删除了浏览器逐会话执行租约，保护改为注册期拒绝 + 逐调用守卫；另 `dsh-browser-use` 与 `dsh-browser-use-runtime` 并存（合并残留） | 需单独立项：若要「激活即关」要改 `packages/experimental/browser-use-runtime` |
| plugin-manager 7 项子进程用例 | 默认 5s 超时下偶发超时（`manager.spec.ts:2460` 单独跑 4.96s），放宽超时即全绿 | 负载相关阈值，按 `dsh-ci-test-reliability` 收敛夹具或调超时 |
| `verify-cordis-api` / `verify-cordis-inspect-catalog` | 7 个未分类类型、client catalog 陈旧 | 既有门禁噪声，与本轮改动无关 |

## 五、本轮新增的门禁

`pnpm run verify:dshu-product-rows`（[脚本](../../scripts/verify-dshu-product-rows.ts)、[测试](../../scripts/verify-dshu-product-rows.spec.ts)）：

1. 按启动器的方式真实组合 `packages/bundle/base` 与 `packages/bundle/web-app` 的补丁层；
2. 断言 `uncensored-armor`、`refusal-retry`、`prompt-appends`、`rea` 四行存在、未被 `disabled`、且 id 仍指向原来的包；
3. 断言这些包清单暴露运行时入口（`exports['.']` 有 `default`）且 `files` 含 `lib/**/*.js`。

已挂进 `scripts/run-gates.ts` 的 `ciSharedStaticGates`，与 `runtime-closure`、`default-product-isolation` 同批执行。这样「行被合并丢掉」或「清单退回只发类型」都会在静态门禁阶段失败，而不是等到用户装上发现没有破甲。

## 六、重新打包后的安装包

| 项 | 值 |
| --- | --- |
| 文件 | `apps/desktop/.desktop-build/targets/win-x64/unsigned-artifacts/runs/2026-12-04T08-59-40.780Z-cVa0qi/deepseek-harness-uncensored-2026.12.04.4-win-x64-unsigned.exe` |
| 大小 | 452,322,713 字节 |
| SHA-256 | `35bd36d37514958175c30ee86e0c873195c0c5bd5c8e40dc855c0fb6e10b2b11` |
| 版本 | 展示版本 `2026.12.04.0`，构建号 `2026.12.04.4` |
| 打包结果 | 全部阶段成功，含 blockmap 校验、打包运行时烟测、Windows Sandbox 安装验收（`state: pass`） |

包内证据：

| 检查 | 结果 |
| --- | --- |
| 准备好的运行时 `targets/win-x64/dsh/node_modules/@deepseek-ai/` | `dsh-uncensored-armor`、`dsh-refusal-retry`、`dsh-prompt-appends`、`dsh-rea` 四个包齐全，均带 `main: lib/index.js` |
| 构建产物 | 四个包的 `lib/index.js` 均存在 |
| 成品 `resources/app.asar` 头 | 四个包名都出现在归档索引里 |
| 成品 `resources/app.asar` 内容 | 含 `969be479f6767320edda22d81ca4ea57c4f46480`（dsh-purge 提交）、`8bb01b514ac766c0c3ecc8f362bd38186eaec9c2`（REA 提交）、`dsh-purge Community`、`REA and Node are bundled` |
| 构建环境记录 | `pnpm run build` 记录的客户端公开值从 11 项增至 19 项，新增即 purge/REA 两组；`ui-settings-account/lib/client.js` 内含两组提交号与版本号 |
| Host 烟测 | 通过（装配中任一行加载失败都会让 Host 起不来而失败） |
| 单元证据 | `uncensored-armor` 7 项、`refusal-retry` 26 项、`rea` 13 项、`security-entry-registry` 17 项、`ui-settings-account` 474 项（含 `about-dialog.client.spec.tsx`）通过 |

关于页现在与上一版一致：基础与许可 → 源码 → **dsh-purge Community 集成（版本 / 提交 / 时间）** → **REA（版本 / 提交 / 时间 + 引擎说明）** → 版本与编译时间；桌面原生关于框的 `aboutDetails` 模板同样带这两段。

早先四个构建作废：`2026.12.04.0`（`c957299e…`，缺破甲与拒答重试）、`2026.12.04.1`（`c7466aa9…`，缺关于页 purge/REA 元数据）、`2026.12.04.2`（`1041910b…`，含第三节那批未修缺口）、`2026.12.04.3`（`e0649482…`，Office 技能文案与 preset 默认值仍未修）。**以 `2026.12.04.4` 为准。**

## 七、发布判断

`2026.12.04.4` 是今天唯一一个「已修完登记缺口」的构建：破甲正文、拒答重试、四模式、网安、逆向、Office、余额、记忆、定时、会话面板、关于页元数据全部在位；上一轮归因出的六处产品缺口与 Office 技能文案、preset 默认值两处后续缺口都已修，`typecheck` 5/5、`build` 11/11、四条门禁全绿。

它**仍不足以直接对外发正式版**，因为还有三件与安装包内容无关、但会被 CI 与用户撞上的事：

1. **会话快照语料仍是红的**（348 项里 271 失败）。根因之一（`agent-preset-registry` 的 `default` 必填导致 entry 不激活）已修，另一个是个别场景的录制输入与期望文件不一致，这类只能 `DSH_SNAPSHOT=record` 重录，需要 `DEEPSEEK_API_KEY`。
2. **`viewer-*-artifact` 12 项**：`dsh-client-store` 的源面/产物面装配，属构建图问题。
3. **target-protection 的浏览器执行租约**：上游删了逐会话租约，要「激活即物理关闭」得改 `browser-use-runtime`，并清掉两套 browser-use 并存的合并残留。

结论：可作为**候选正式版**交付验收；对外 Release 前先把第 1 项的录制面补齐（有 key 即可），第 2、3 项建议单独立项。
