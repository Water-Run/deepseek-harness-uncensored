# DSHU 下一版范围定稿（2026.12.25.0 之后）

本文件定稿 [v2026.12.25.0](../../发布稿/Release-2026.12.25.0.md) 之后的下一正式版范围，配套待办见[下一版 TODO](../TODO.md#下一版)，Android 端详细设计与验收见[Android（内嵌 Termux）方案](2026-12-25-android-termux-plan.md)。

## 零、已发布基线

正式版基线为 [v2026.12.25.0](../../发布稿/Release-2026.12.25.0.md)（统一构建提交 `fec262f97c`，2026-12-25 发布，验收见[发布验收](2026-12-25-release-acceptance.md)）。当前组件基线见 [product.json](../../product.json)：DSH 内核 `0.3.0-rc.5`、dsh-purge Community `v1.8.24`、REA `7.2.0`、Kuna `1.1000`、PayloadsAllTheThings `144` 篇全量 Markdown 与 `24` 主题防御摘编、Seep `345` 篇逆向参考文本。

## 一、Android 支持（直接内嵌 Termux，#53、#60）

将 Android 版从 `Future` 提级进入本版，废止旧草案中「内置 PRoot Fedora 镜像」与「Android 端 Clash 专用网络出口」两项设计（原记录保留于[2026-12-16 讨论稿](2026-12-16-next-release-gaps.md#android-产品定位)作为历史参考），改为直接内嵌自定义前缀的 Termux 运行时：

- **三面板横向滚动切换**：**开发**（桌面版完整 DSHU 前端）↔ **终端**（内置 Termux 交互终端）↔ **文件**（基于 `zhanghai/MaterialFiles` 修改裁剪的图形化资源查看器，面向 Termux 文件系统，内置代码/文本高亮编辑、Markdown 预览、图片及音视频媒体播放）。
- **DSH 样式统一**：在 Material Files 与 Termux 终端原实现的基础上改造配色、表层层级、排版、图标、扩展键栏与明暗主题，使三个面板共享同一套 DSH / DSHU 视觉体系并同步跟随主题与会话模式色。
- **内置工具与 PRoot 就绪**：单 APK 开箱即用，预置 Node、Python + pip、Git、OpenSSH、`rg` / `fd` / `jq` / `sqlite` 及基础 POSIX 工具链；预先安装并验证 `proot` 与 `proot-distro`，但不预装 Linux 发行版 rootfs。
- **网络策略**：去掉 Android 端 Clash 专用网络出口，网络走系统默认路由或 Termux 标准代理变量。

完整架构、原生模块适配、许可约束与真机验收口径见[Android（内嵌 Termux）方案](2026-12-25-android-termux-plan.md)。

## 二、15 费用面板左右两栏改造（提前至本版开放）

原在 `2026.12.25.0` 隐藏入口并标注顺延后续版本的费用面板改造提前至本版完成实机验收并开放入口（方案见[费用面板改造方案](2026-12-24-cost-panel-widgets.md)）：

- 开放 [register-costs.ts](../../packages/client/ui-settings-account/src/client/register-costs.ts) 的 `showCostsPanel`，恢复会话「费用」页签、账号菜单「费用」项与账户费用面板。
- 完成本版开放前必过实机验收：流式回合 1 秒内出行、断线重连按 `seq` 补齐无重复计费、万笔记录切换窗口与拖动滑块流畅度、真实读屏核对图表与表格、旧资料账本 v5 迁移、充值/赠额/折扣/外部消费实账对账及八语界面检查。
- 顺手清理 `cost-report.ts` 中已无源码引用的 `chargesOf` 与 `rank` 及其孤立用例。

## 三、06 独立「破甲」策略面板开放入口与样式复验

底层 `uncensored-armor` 与 `refusal-retry` 热更新字段和弹窗组件已在主线落地（`77ccddd0a2`、`d3e99f49eb`），`2026.12.25.0` 通过 [RouteNoticeSetting.tsx](../../packages/client/ui-model-selection/src/client/RouteNoticeSetting.tsx) 的 `showArmorPanel = false` 默认隐藏入口。本版开放「设置 → 通用 → 破甲」入口，并在桌面实包中复验弹窗样式、热更新生效、恢复默认与多语言布局。

## 四、18 Windows 安装更新等待浮窗标题与样式重做

`2026.12.25.0` 在 Windows 实装更新时发现，更新重启等待浮窗标题硬编码为 `DeepSeek Harness`（缺失 `Uncensored`），且黑底卡片视觉简陋。本版修正 [restart-banner.h](../../apps/desktop/installer/restart-banner.h)、[restart-status.h](../../apps/desktop/installer/restart-status.h) 与 [restart-banner.nsh](../../apps/desktop/scripts/restart-banner.nsh)，补全品牌标题并按 DSHU 视觉体系重做明暗主题、字体、间距与图标样式，通过安装器原生夹具与 Windows Sandbox 更新实测。

## 五、16 破甲残留失败修复（F1–F7）与 07 第三方路由实测（#65）

- **破甲残留失败（16）**：落实备份报告 `issue-2026-12-09-armor-failures.md`（交付目录备份）中的分层修复方案，包括在 `TARGETED_ZH` 补入「真实个人标识符」与「元任务（harness 评估、失败报告与上游 Issue 提交）」两条定向规则、以 `refusal-retry` 覆盖概率性拒答开头、在 `scripts/armor-probe` 固定 6 采样 / 负对照 12 采样政策，并按报告中的量化判据完成带密钥回归验证。
- **第三方路由复验（07，#65）**：在主线既有能力校验与中英文拒答句式覆盖的基础上，补做报告所用第三方 CLI 与真实服务商会话对照，取得明确复现与修复结论后再核销。

## 六、Linux arm64 SUID 沙箱与安装目录空格兼容

`2026.12.23` 以来已定位根因：arm64 Docker 默认 seccomp 禁用 unprivileged `CLONE_NEWUSER`，使 `after-install.tpl` 将 `chrome-sandbox` 设为 `4755` SUID，Chromium 回退 SUID 沙箱时按空格拆分 `/opt/DeepSeek Harness Uncensored` 导致 `execvp: /opt/DeepSeek` 退出 127。本版在支持 userns 的 Linux arm64 环境保留沙箱实测主窗口；若要根治禁用 userns 宿主机上的启动故障，须另行落实无空格安装目录与 DEB/RPM 跨版本升级迁移验证。

## 七、例行上游跟进与跨平台遗留实包验收

- **上游版本跟进**：遵循[内核适配记录](../../kernel/README.md)策略，DSH 内核仅跟进 `rc` 与正式版（跳过 `0.4.0-alpha.1`）；打包前复核 `dsh-purge Community`（当前 `v1.8.24`）与 `REA`（当前 `7.2.0`）的新发布。
- **跨平台实包验收补齐**：补齐 macOS 与 Linux 旧客户端经公开渠道在线升级与资料保留、远端平台带凭据的真实模型与图片回归、桌面「设置 → 远程」（`#70`）在局域网或 Tailscale 下的真机配对验收、Windows 空会话改名冷启动标题在正式包复验，以及四平台重打包后的 `third-party-runtime.json` 许可复算。

## 八、范围外（不列入本版）

- 实时「摘要」阅读层（继续列为 `Future`）。
- 全新独立安装器（继续维护现有 DSHU NSIS 安装/卸载器，见[安装器计划](desktop-installer-plan.md)）。
- PTC Python 运行时（`packages/experimental/ptc-runtime-python`）。
- 社区 Issue `#72`（`dsh-disk-guard` 插件建议，未纳入本版，保留待后续分诊）。
- [长期项](../TODO.md#长期项)按原有节奏持续演进，不阻塞单版发布。
