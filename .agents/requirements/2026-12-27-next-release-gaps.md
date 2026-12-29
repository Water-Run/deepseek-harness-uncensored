# DSHU 下一版缺口与验收证据

**截至 2026-12-29，候选版代码、静态门禁、费用分栏/流水动态、长会话布局复验与 Android 横竖屏打磨已全部收口，仍需实体机实测与同一最终提交下的全平台重打后方可正式发布。** [公开版 v2026.12.25.0](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.25.0) 的五个安装包来自 `fec262f97c`。[产品清单](../../product.json)已更新至 `2026.12.27.0`。首轮核查点为 `27c8ac9f1a`，后续已合入 `#74`（`ee6240d28c`）、桌面更新窗自绘下拉与最新态（`e422bcaea8`、`c8142f7c51`）、模式长按排序（`9dfb757104`）、Android 独立内置 WebView 浏览器（`ea8d7c48f1`、`5e33feff1d`）、Termux 滚动包锁刷新（`9258fc4209`）、`#75` 模型列表行排版与徽标对齐修复（`73d6f05191`、`99de770cfe`）、`#77` 工具不存在误判拒答修复（`820fd070a4`）、五项静态门禁收口与 Community `v1.9.6` 同步（`7122a2220c`）、费用面板左右分栏/流水动态与长会话气泡间距/滚动条复验（`7eeaa572fe`）以及 Android 横竖屏深入打磨（`58f75b07cd`），均须随最终统一提交重新打包验收。

[范围定稿](2026-12-25-next-release-plan.md) · [旧候选包与摘要](2026-12-26-next-release-implementation.md) · [逐项验收](../../发布稿/下一版验收清单.md) · [用户更新说明](../../发布稿/Release-下一版.md)

## 发布前必须确认

| 顺序 | 缺口与影响 | 怎样验收 |
| --- | --- | --- |
| 1. 统一源码 | 旧桌面五包来自 `079afcac0f`，旧 Android 测试包来自 `8c3eca5d6b`，均落后于 `0.4.0-rc.1`、#73、#74、#75、#77、更新窗改进、模式长按排序、Community `1.9.6`（`7122a2220c`）、费用面板分栏与流水动态（`7eeaa572fe`）及 Android 内置浏览器与横竖屏打磨（`58f75b07cd`）。远端打包通道（`blue`、`red`、`green`）已核实连通。 | 从同一干净提交指定相同版本重建全部目标。登记源码、安装包 SHA-256、发布版本与签名状态。旧包的摘要和测试不可直接转用。 |
| 2. 费用开放条件 | [费用面板](2026-12-24-cost-panel-widgets.md)已开放并完成左右分栏与实时流水动态打磨，真实旧账本迁移、实账与辅助技术仍缺验收。 | 在独立副本核对升级前后的请求、归属和金额。用有凭据的充值、赠额、折扣及其他应用消费记录对账，分别检查未知价格与零元。用真实读屏软件操作时间条、图表和明细。 |
| 3. 桌面安装与许可 | 既有 Windows Sandbox、两版 DMG、Linux 普通用户安装升级和真实问答证据属于旧包。签名与随包第三方材料仍需复核。 | 对最终五包按[真机清单](2026-12-06-real-usage-acceptance.md)重测安装、升级、会话冷读、图片和真实问答。保留 Linux arm64 无空格路径迁移、桌面远程配对及撤销、安装器重启提示的回执。分别复核各目标两份运行时清单、源码与签名策略。 |
| 4. Android 分发 | 模拟器覆盖不到实体手机和平板的后台回收、外接设备和文档提供方。当前 `arm64-v8a` 候选 APK（312,549,924 字节，SHA-256 `b6829eef…`）已完成 16 KB 对齐与嵌套载荷校验，但使用本机调试证书（`c7db9ced…`）；实机小米 13（`3bef4ff8`）已装旧版 `2026.12.26.0` 使用另一份调试证书（`37d8b5a3…`），为保全用户数据未卸载覆盖。 | 在实机先于「存储管理」导出加密个人备份再重装（或用原证书主机重签升级），实测后台、横竖屏异形屏避让、内置浏览器跳转、相册、外接键盘/触控板与局域网或 Tailscale 配对。确定 APK 分发位置、正式签名、版本码与迁移方案。 |
| 5. 公开更新 | 离线演练验证文件对应关系。公开下载、限流回退、macOS 和 Linux 旧客户端在线覆盖安装仍未验证。 | 按[发布流程](../../apps/desktop/publishing/README.zh.md)核对暂存目录，公开后以最终标签和原收集目录运行 `verify-release.mjs`，再从旧客户端核对升级、资料保留、下载地址与 Latest。 |

## 本轮能复现并已修复

| 问题 | 处理与证据 |
| --- | --- |
| Windows 并发创建会话时列表偶发失败 | 参考上游 [Tianyi Cui 的目录扫描修复](https://github.com/deepseek-ai/deepseek-harness/commit/eda92c72f1b4c00180f02b4aabb7882e42e7b263)，保留 DSHU 删除目录过滤。扫描根目录跳过 `.dsh-mkdir-*`，项目消失只跳过当次读取，同名前缀的真实会话仍可见。权限等其他错误仍会报告。 |
| 写入句柄关闭失败却返回保存成功 | 分别复现关闭先于刷新和刷新期间开始关闭。单会话刷新与全局刷新均等待关闭结果，关闭失败会传给调用方。JSONL 包 793 项通过、10 项跳过。未改变会话格式或历史文件。 |
| 单独部署迁移校验程序时无法启动 | 从构建产物中取出 `worker.cjs`，在无工作区依赖的临时目录复现 `MODULE_NOT_FOUND`。原生发布模块改由写入端加载，校验程序可独立读取历史。 |
| 重叠周期导致金额被相加 | 一笔 2 元支出落在六个滚动周期内时，原组件错误地显示 12 元。现在预留与结算只显示所选周期，和额度占用双向联动，待确认金额包含在估算内。 |
| 连续改价使图表与明细不一致 | 模拟账本明细合计为 15,000 个百万分之一元，按模型分组仅为 10,000。改为按结算先后更新缓存，整批读取成功后同步发布明细与总额。单个会话失败会重试，恢复或删除后移除不可用标记。关闭最后一个费用视图会中止未返回的订阅。此处核对本机估算，不推断服务商扣费。 |
| 余额曲线超出结束时间，实时速率混入其他会话 | 对账与余额构成共用同一段人民币样本，起点计入、终点排除。会话速率只统计该账单的在途请求。图表按有正耗时的输出词元计算速率，未知实时金额保留未知标志。 |
| 桌面更新文件与验收口径不一致 | 旧流程依赖 macOS ZIP，且公开校验可能接受仅有五个安装包的预览。现在暂存与公开校验要求五包、一份 Windows 差分块索引和四份更新索引。Windows 从 EXE 重算差分块，macOS 直接使用 DMG。[兼容范围和实包演练](2026-12-26-remove-macos-zip.md) |
| Android 测试进程返回成功但包含失败 | 首次权限弹窗干扰触控与键盘，首轮 27 项有 2 项失败，`adb` 仍返回 0。新命令核对总数、每项开始与通过状态、最终摘要和结束码。见[Android 构建与验证](../../apps/android/README.zh.md#构建与验证)。 |
| 五项静态门禁回归与 Community 滞后 | 修复 `verify-config-catalog`、`verify-plugin-packages`、`verify-doc-budgets`、`verify-empty-catch`、`verify-no-unknown-casts` 全部 5 项阻断，并将 Community 同步至 `v1.9.6`（`7122a2220c`），补齐排除预设空段撤回单测。 |
| 费用分栏在 1040–1280px 过早堆叠、长会话气泡间距缺失与滚动条主题切色竞态 | 调整费用面板左右分栏容器断点至 960px、4 列图表断点至 640px，补齐流水动态（实时在途胶囊、筛选小计、新条目到达高亮、一键复位时间窗、面积图滑查与环形图图例交互），账户包 49 文件 621 项通过且单文件 V8 覆盖率 100%；恢复 `ChatView.module.css` 问答与手动压缩气泡间距并在 `sidebar-scrollbar.e2e.ts` 等待主题视图过渡结束，`chat-flow-layout`（6/6）、`sidebar-scrollbar`（10/10）、`balance-history-layout`（Chromium+WebKit 3/3）与 `conversation-view-tabs`（2/2）全绿（`7eeaa572fe`）。 |
| Android 手机横屏浪费高度、挖孔遮挡与文件快捷入口消失 | 抽离纯几何模块 `LayoutGeometry.kt` 并在 `MainActivity` / `PanelTabs` / `FilesPanel` / `TerminalPanel` / `WindowList` / `InAppBrowser` / `Viewer` 落实异形屏避让、滑动底部指示条、横屏 42dp 导航栏与 44dp 工具栏、文件主目录单行居中胶囊快捷栏与紧凑终端扩展键（横屏约多出 34dp 终端可视区），补齐 `LayoutGeometryTest` 与 `LayoutPolishTest` 并校验 `arm64-v8a` 候选 APK 16 KB 对齐与嵌套摘要（`58f75b07cd`）。 |

### 费用与会话复验

Chromium 的 3 项费用测试覆盖 8 种语言、390 与 1280 像素宽度、10,000 条模拟请求、键盘和指针拖动、流式结算、随问归属及未定价筛选。切换额度周期时两处控件同步，移动滑块没有重复请求账本或额度历史，关闭账号费用窗口后 Host 活动订阅从 1 降至 0。宽屏两栏独立滚动，滚到左栏底部时右栏末行仍在视野内并能接收指针事件。

用 `v2026.12.19.0` 和 `v2026.12.25.0` 标签下的账本实现分别写入隔离的 SQLite 样本，复制后运行当前版本。v3 迁至 v5、v5 重开及二次重开均保留 6 条费用、1 份设置、1 条暂停记录、5 条窗口排除记录和六档占用，`integrity_check` 通过。样本来自历史代码，未使用个人账本。

另用固定种子产生 500 次新增、更正和移除。每五次在三个范围中与重新建账的结果对照，共 300 次，每次核对 15 类总额、图表及分组。费用相关 10 个源文件按 V8 分别检查语句、分支、函数和行覆盖率，均为 100%。账户包 49 个测试文件共 620 项通过。

[#73](https://github.com/Water-Run/deepseek-harness-uncensored/issues/73) 已关闭。本轮回归覆盖新写入事件的 V4 校验、关闭与读写重开。旧版已经写出的异常日志未做批量改写，不能据此承诺历史损坏数据已恢复。

### 桌面组件声明

从旧候选五个安装包只读提取 `dsh/third-party-runtime.json`，文件摘要与[历史记录](2026-12-26-next-release-implementation.md#随包第三方组件)一致。每包逐一读取 1,053 个不同路径的声明文件并核对 SHA-256，均匹配。旧清点程序在所有系统上使用 Windows 的 Office 路径，并遗漏源码及 WebGPU 声明。

| 实包 | 清单中的 Office 文件数 | 从包内原文和 `prebuilds.json` 复核后 |
| --- | ---: | ---: |
| Windows x64 EXE | 5 | 14 |
| macOS arm64 DMG | 3 | 14 |
| Linux x64 DEB、RPM，Linux arm64 DEB | 各 4 | 各 6 |

按相同依赖版本替换 Office 清点结果，每个桌面目标仍有七项待复核，分别为对应平台的 sharp 或 libvips、Sherpa-ONNX，以及 brotli、dfa、Fontkit、Frida、proxy-agent-negotiate。此处只验证文本和摘要。最终构建仍须重新生成完整清单并复核分发材料。

### Android 离线复验

用当前工作区构建 x86_64 调试包，核对载荷、APK 签名和 16 KB ZIP 对齐。独立 Android 17 模拟器在飞行模式下安装。系统权限弹窗处理后，原先失败的两项单独重测通过。随后明确拒绝通知权限，完整设备回归 **27/27** 通过，含全屏欢迎页、WebView 回收、软硬键盘事件、服务重启与导出期间停止、个人备份及系统回退。冷启动后切换到终端，执行测试命令并读回预期文本。ARM64 4 KB 和 16 KB 页设备的既有结果见[此前验收](2026-12-26-next-release-implementation.md)。

## 版本取舍与后续范围

已确认将内核 RC 与 Community 适配纳入开发。当前内核与扩展引入范围如下，具体版本与摘要以[内核记录](../../kernel/README.md)和[产品清单](../../product.json)为准。已重新读取[11 月 30 日 Windows 参考安装包](2026-12-04-windows-product-baseline.md#锁定-11-月-30-日的实物)，大小 444,610,856 字节，SHA-256 与原始安装器记录一致。

| 项目 | 本轮核查 |
| --- | --- |
| [DeepSeek Harness 0.4.0-rc.1](../../kernel/0.4.0-rc.1/review.md) | 已按项适配 180 个普通提交，暂未引入 712 个。重点为会话、工作区、模型、阅读与评审。保留本地模式和费用布局。 |
| [Community 1.9.1](https://github.com/kingcharleslzy-ai/dsh-purge/releases/tag/v1.9.1)–[1.9.6](https://github.com/kingcharleslzy-ai/dsh-purge/releases/tag/v1.9.6) | 已从 1.8.24 依次[适配至 1.9.2](2026-12-27-community-1.9.2.md)、[1.9.4](2026-12-28-community-1.9.4.md) 并进一步[同步至 1.9.6](2026-12-29-community-1.9.6.md)。补齐工具不存在场景防误判（`#77`）、模型/提供商范围限制、工具返回尾开头显式拒答判定（跳过 `seed` 臂）及排除预设空段撤回单测，保留自有移动端、四模式与桌面安装方式。 |
| [REA](https://github.com/morluto/rea/releases/tag/rea-agents-7.2.0) | 核对时上游最新发布与产品固定版本均为 `7.2.0`。 |
| 原计划 06、16、07 | 前两项未进现有候选。07 的 [#65](https://github.com/Water-Run/deepseek-harness-uncensored/issues/65) 已关闭，缺报告所用 CLI 和服务商的同条件对照。不能按关闭状态核销验收。 |
| 其他计划 | [#53](https://github.com/Water-Run/deepseek-harness-uncensored/issues/53)、[#60](https://github.com/Water-Run/deepseek-harness-uncensored/issues/60) 仍开放。[#74](https://github.com/Water-Run/deepseek-harness-uncensored/issues/74)（`ee6240d28c`）、[#75](https://github.com/Water-Run/deepseek-harness-uncensored/issues/75)（`73d6f05191`、`99de770cfe`）与 [#77](https://github.com/Water-Run/deepseek-harness-uncensored/issues/77)（`820fd070a4`）均已修复关闭。[内置浏览器](2026-12-26-android-in-app-webview.md)（`ea8d7c48f1`、`5e33feff1d`）与横竖屏深度打磨（`58f75b07cd`）已完成构建与单测校验，待实体机验证。[#72](https://github.com/Water-Run/deepseek-harness-uncensored/issues/72) 已关闭，本版没有纳入该插件。摘要阅读层、独立安装器与 PTC Python 继续留在后续计划。 |
