# DSHU Android（直接内嵌 Termux）技术与界面方案

本方案对应[下一版范围定稿](2026-12-25-next-release-plan.md#一android-支持直接内嵌-termux5360)及 GitHub Issue `#53`、`#60`。本方案正式取代[2026-12-16 讨论稿](2026-12-16-next-release-gaps.md#android-产品定位)中的「内置 PRoot Fedora 镜像」与「Android 端 Clash 专用网络出口」两条路线；保留其中关于交互式终端独立性、手机与键盘平板响应布局及 Android 平台安全约束的有效结论。

## 一、核心决策总览

| 维度 | 本版定案 |
| --- | --- |
| 运行时形态 | 独立 Android 应用包名 + **直接内嵌自定义前缀（prefix）的 Termux 运行时**，单 APK 开箱即用，不与用户已装的官方 Termux 冲突 |
| 面板结构 | 三个主面板横向滚动切换：**开发**（完整桌面版 DSHU 前端）↔ **终端**（Termux 交互终端）↔ **文件**（面向 Termux 文件系统的图形文件查看器） |
| 文件面板基线 | 基于 **`zhanghai/MaterialFiles`** 修改与裁剪，改造视觉样式以兼容 DSH / DSHU 风格；内置统一资源查看/编辑栈（代码与文本编辑、Markdown 预览、图片与音视频播放） |
| 终端面板基线 | 基于 **`termux/termux-app`**（`terminal-view` / `terminal-emulator`）改造配色、字体、标签栏与扩展键栏，统一为 DSH / DSHU 风格 |
| 预置工具与 PRoot | 随包预置 Node、Python 等高频工具；**预先装好 `proot` 与 `proot-distro`，但不预装任何 Linux 发行版系统** |
| 网络路由 | **取消 Android 端 Clash 专用网络出口**，沿用系统默认网络或 Termux 环境变量代理 |

## 二、三面板滚动切换与交互设计

应用主界面采用三页平级横向容器（`开发` / `终端` / `文件`），支持滑动切换与顶部/底部紧凑三段切换栏点击直达：

1. **开发面板**：承载完整桌面版 DSHU Web 客户端（连接本机 Termux 内启动的 DSHU 无界面 Host，同时支持通过 `#70` 远程连接接入桌面 DSHU 主机）。
2. **终端面板**：独立于智能体对话的人工交互式终端，支持多标签、完整 PTY、中文输入法、全屏 TUI（`vim`、`tmux`、`htop`）及中断/退出；智能体工具执行使用独立终端，不抢占人工终端。
3. **文件面板**：面向 Termux 文件系统的简洁图形化文件查看与基础管理面板，默认定位至 Termux `$HOME`，提供快捷入口直达当前 DSHU 工作区、`$PREFIX`、手机共享存储（`~/storage/shared` 或 SAF 导入导出）及后续已安装的 PRoot 目录。

### 手势防冲突与保活规则

- **防冲突策略**：三类面板内部均存在横向交互（开发面板的侧栏抽屉、代码块/表格横滚与余额双滑块；终端的文本选区与 TUI；文件面板的面包屑与代码查看）。顶部/底部三段切换栏始终支持点击与横向滑动切页；内容区默认仅由屏幕边缘手势触发翻页，并在设置中提供「允许全屏滑动切换」选项，避免误触。
- **进程与状态保活**：三面板常驻内存，切换面板、旋转屏幕或分屏时不得重建 WebView 或销毁 Termux 会话，保留对话草稿、终端输出与文件目录滚动位置。后台通过 Android 前台 `Service` 与常驻通知保活，并提供手动停止入口。
- **手机与带键盘平板适配**：手机窄屏维持单栏三面板滚动切换，终端软键盘上方常驻 DSH 风格扩展键栏（`Esc`、`Tab`、`Ctrl`、`Alt`、方向键、常用符号）；平板宽屏（≥ 840 dp）支持可选并排双栏（如「开发 + 终端」或「开发 + 文件」），外接键盘支持终端原生快捷键，中文输入法候选词确认不触发消息发送。

## 三、DSH 统一视觉体系（三面板一致）

「开发」「终端」「文件」三个面板以及原生切换栏、抽屉、弹窗、扩展键栏必须遵循同一套 DSH / DSHU 视觉令牌，源定义见 [design-platform.css](../../packages/client/ui-theme/src/styles/design-platform.css)、[base.css](../../packages/client/ui-theme/src/styles/base.css) 与 [mode-accent.css](../../packages/client/ui-theme/src/styles/mode-accent.css)：

- **明暗中性蓝灰表层**：
  - 浅色模式：主背景 `#FFFFFF`（`neutral-bluish-00`）、次级表层 `#F9FAFB` / `#F5F6F7`（`50` / `60`）、分隔与描边 `#E1E5EE`（`200`）、主文字 `#0F1115`（`1000`）、次级文字 `#61666B`（`700`）。
  - 深色模式：主背景 `#151517`（`neutral-bluish-950`）、次级表层 `#1B1B1C` / `#232324`（`900` / `875`）、抬升容器 `#2C2C2E`（`850`）、描边 `#353638`（`800`）、主文字 `#FFFFFF`、次级文字 `#979DA6`（`500`）。
- **品牌与模式强调色联动**：默认使用 DeepSeek 蓝（浅 `#2563EB` / 深 `#6EA2FF`）；当「开发」面板处于不同会话模式时，原生切换栏指示条、文件面板选中态/FAB 与终端光标/活动标签可同步映射当前模式色（缺省 `#2563EB`、网安 `#DC2626`、逆向 `#15803D`、写作 `#A16207` 及其深色配对值）。
- **主题模式同步**：三面板统一跟随 DSHU 主题偏好（日出日落自动 / 浅色 / 深色 / 跟随系统），通过 WebView 与原生壳状态桥即时同步，不出现「开发浅色、终端纯黑、文件另一种蓝」的割裂感。
- **终端专属视觉改造（基于 Termux）**：
  - 终端画布背景、默认前景色、光标、选区、ANSI 16 色与扩展键栏按键样式对齐 [ui-sidebar-terminal](../../packages/client/ui-sidebar-terminal/README.zh.md) 的视觉规范：文字对比度不低于 `4.5:1`，光标与单元格背景对比度不低于 `3:1`。
  - 默认等宽字体优先对齐 DSH 代码字体栈（随包或回退 `JetBrains Mono` / 系统等宽），字号设置与开发面板保持一致层级，圆角遵循 `4 / 8 / 12 / 16 dp` 阶梯。

## 四、文件面板与内置资源查看/编辑栈（基于 Material Files 改造）

以 `zhanghai/MaterialFiles` 为文件系统与浏览骨架进行源码级适配、裁剪与主题重制，并围绕其已有的 `fileaction` 打开路由、`viewer/text`、`viewer/image` 与 `terminal` 扩展点整合完整的内置资源查看与基础编辑能力（点击文件优先在应用内打开，保留「用外部应用打开」与「导出/分享」作为兜底）：

### 文件浏览与三面板联动

- **保留的核心能力**：底层 Java NIO2 与 Linux 系统调用文件访问层（原生准确处理符号链接、POSIX 权限 `chmod`、非法 UTF-8 文件名与大目录性能）；经典克制的 Material 目录列表、面包屑路径导航、多选操作、排序、显隐隐藏文件（`.env`、`.git/`、`.security/`、`.reverse/`）、新建/重命名/复制/移动/删除以及压缩与解压（`zip` / `tar` / `gz` / `xz`）。
- **面向 Termux 的裁剪与定制**：默认根与侧栏书签收敛为 Termux 生态——`Home`（`$HOME`）、`当前工作区`（与开发面板同步）、`系统目录`（`$PREFIX`，删除操作加二次保护提示）、`手机共享存储`（通过 SAF / `~/storage/shared` 导入导出）、`PRoot 目录`（检测到已安装发行版后显示）；裁剪整机重型模块（Root 管理、FTP 服务、SMB/SFTP/WebDAV NAS 客户端等按需移除）。
- **统一视觉与联动**：改造 `CustomThemeHelper` / `NightModeHelper` 与列表、面包屑、查看器顶栏组件，全面接入第三节 DSH 蓝灰表层、圆角、图标描边与模式强调色；复用并改造 `terminal/Terminal.kt` 实现**在终端打开**（切到终端面板并 `cd` 到当前目录），另增**设为开发工作区**与**复制绝对路径**菜单。

### 内置资源查看、基础编辑与媒体播放整合

所有子查看器共享统一的 DSH 风格顶部工具栏（文件名、只读/编辑状态、保存、模式切换与更多菜单）及明暗主题，按扩展名与头字节 MIME / NUL 探测分流：

| 资源类型 | 选型与整合方式 | 关键能力与边界 |
| --- | --- | --- |
| **代码与普通文本** | 保留 `MaterialFiles` 既有的 `viewer/text` 读写、脏状态与重载冲突 `ViewModel`，将底层纯 `EditText` 替换为 **`Rosemoe/sora-editor`**（`LGPL-2.1`） | 语法高亮（TextMate）、行号、搜索替换、撤销/重做、软换行开关、大文件虚拟滚动与保存确认；配色方案与等宽字体直接映射 DSH 明暗令牌；超过安全大小阈值（默认 2 MiB）切换只读或分段提示，避免 OOM |
| **Markdown** | 默认用 **`mikepenz/multiplatform-markdown-renderer`**（`Apache-2.0`）原生渲染预览，右上角一键切换至 `sora-editor` 编辑源码（平板宽屏可选左右分屏） | 原生离线秒开，支持 GFM 表格、任务列表、代码块高亮与本地相对路径图片（复用 `Coil`），排版与代码块底色对齐 DSH 主题，不依赖开发面板 WebView 或会话工作区限制 |
| **图片** | 直接复用并 DSH 化 `MaterialFiles` 自带的 **`viewer/image` + `Coil`** | 支持双指缩放、平移、同目录左右滑切图、GIF / WebP / SVG 预览与删除确认；画布与工具栏统一为 DSH 深浅表层 |
| **视频与音频** | 新增 `viewer/media`，集成 **`AndroidX Media3 (ExoPlayer)`**（`Apache-2.0`） | 硬件解码覆盖 MP4 / MKV / WebM / MP3 / FLAC / OGG / WAV / M4A；视频提供 DSH 风格精简播控条（进度、倍速、全屏），音频采用紧凑播放器卡片；退页即释放播放器资源，不后台空耗 |
| **压缩包、PDF 与二进制** | 压缩包复用 `MaterialFiles` 原生浏览/解压；PDF 使用 Android 系统 `PdfRenderer` 零依赖逐页查看；二进制文件提供只读文件头与前段十六进制摘要 | 检测到 NUL 字节或超大文件时禁止直接载入文本编辑器，契合逆向/网安样本快速查看并防卡死 |

## 五、直接内嵌 Termux 与预置工具链

### 自定义前缀 Bootstrap 构建

由于上游 Termux 二进制编译时硬编码了 `/data/data/com.termux/files/usr`（包括 ELF `DT_RUNPATH` 与工具路径），采用独立包名直接内嵌时须基于 `termux/termux-packages` 构建自定义 `TERMUX_APP_PACKAGE` 的 `aarch64` bootstrap 归档并打入 APK，在首次启动时原子解压至应用私有目录并校验完整性（损坏支持单独重建而不破坏用户工作区与对话数据）。

### 预置工具分层

| 层级 | 预置内容 | 目标 |
| --- | --- | --- |
| **L0 运行底座（必装）** | `nodejs`（对齐仓库 `^24.22.3 \|\| >=26.13.1`）、`pnpm`/`npm`、`bash`、`coreutils`、`findutils`、`grep`、`sed`、`gawk`、`tar`、`gzip`、`xz-utils`、`zip`/`unzip`、`ca-certificates`、`openssl`、`termux-tools` | 支撑 DSHU 无界面 Host 启动与模型 Shell 工具执行 |
| **L1 常用开发工具（自带）** | `python` + `pip`、`git`、`openssh`、`curl`、`wget`、`ripgrep`（`rg`）、`fd`、`jq`、`sqlite`、`file`、`tree`、`less`、`nano`、`tmux` | 覆盖脚本运行、代码检索、版本管理与远程运维高频需求 |
| **L2 PRoot 就绪（不装系统）** | `proot`、`proot-distro` | 保证 `proot` 与 `proot-distro list` 开箱可用，**不内置任何发行版 rootfs**；用户按需自行 `proot-distro install <distro>` |
| **不进首包** | `clang`、`cmake`、`make`、Rust/Go 工具链、各 Linux 发行版镜像 | 控制首包体积；后续按用户需要在线安装或由 PRoot 发行版内自行管理 |

## 六、DSHU 无界面 Host 与 Android 原生模块适配

- **Host 运行与裁剪**：复用桌面版 `export-headless` 思路在内置 Termux 进程中拉起仅绑定 `127.0.0.1:<随机端口>`（带本机鉴权令牌）的 DSHU 无界面 Host；Android 端裁剪 Electron 壳、CUA 桌面操控与桌面更新器；完整保留四模式、内置破甲、旁问/随问、输入预测、余额/限额、跨对话记忆、费用面板、PayloadsAllTheThings（144 篇）与 Seep（345 篇）知识库。
- **Android arm64（Bionic）原生 Addon 核查清单**：
  - [node-addon-system](../../native/system/README.zh.md)：当前仅预编译 Linux glibc/musl 与 macOS，需为 Android arm64（Bionic）提供 `flock` 绑定编译或明确的回退策略；普通非 Root Android 应用通常不具备 Landlock 沙箱权限，探测失败时须如实回退并标注状态。
  - `node-pty`、`better-sqlite3`、`sharp`：随包提供 Android `arm64-v8a` Bionic 预编译 `.node` 产物，保证运行期无需在手机上编译原生模块。
  - `ws@8.21.3`：沿用仓库已有的 [39-bit arm64 `writev()` EFAULT 补丁](../../apps/desktop/scripts/runtime-patch-policy.ts#L22)，适配 39-bit 虚拟地址空间 Android 机型。
  - `REA` / `Kuna` / `Frida`：逐项验证 Android arm64 可用性，不兼容组件在 Android 端显式声明并优雅降级，不静默报错。

## 七、平台硬约束、许可合规与验收判据

### 平台与分发约束

- **Android 10+ 执行限制（W^X）**：沿用 Termux 方案，APK 固定 `targetSdkVersion = 28`，以 GitHub Releases 分发 `arm64-v8a` 安装包（不在本版承诺 Google Play 上架）。
- **16 KB 页与后台进程限制**：全部随包原生库与可执行文件须验证 16 KB 页对齐兼容；针对 Android 12+ Phantom Process Killer 限制提供启动检测与明确引导说明。
- **数据边界**：卸载或重建运行时不得静默删除用户导出的工作区文件；被系统回收进程后只恢复记录并标注进程已终止，禁止自动重放命令或付费模型请求。

### 许可证合规

- `termux/termux-app` 采用 **`GPL-3.0-only`**（其中 `terminal-view` / `terminal-emulator` 源自 Apache-2.0 的 `Android-Terminal-Emulator`），`zhanghai/MaterialFiles` 采用 **`GPL-3.0`**，内置查看/编辑依赖 `Rosemoe/sora-editor` 采用 **`LGPL-2.1`**、`mikepenz/multiplatform-markdown-renderer` 与 `AndroidX Media3` 采用 **`Apache-2.0`**，DSHU 主仓库采用 **`GPL-3.0-or-later`**。
- 上述许可均与 `GPL-3.0` 兼容：桌面端与主仓代码保持 `GPL-3.0-or-later`，合并打包后的 **Android APK 整体按 `GPL-3.0-only` 分发**；在 `THIRD_PARTY_NOTICES.md` 与 Android 端「关于 / 许可」页完整保留 Termux、Material Files、sora-editor、Markdown Renderer、Media3 及随包 bootstrap 各组件的版权与许可证声明。

### 首版真机验收判据

1. **洁净安装与冷启动**：普通非 Root 的 arm64 真机安装单 APK 后，无需另装 Termux 即可完成 bootstrap 解压、拉起本机 DSHU Host 并进入「开发」面板，且与手机上已安装的官方 `com.termux` 互不干扰。
2. **三面板滚动切换与统一样式**：在浅色、深色及四种模式切换下核对「开发」「终端」「文件」三面板配色、对比度、字号与圆角一致；验证边缘翻页、切换栏拖拽与页面内滚动无手势冲突，切换与旋转屏幕不丢失会话与终端进程。
3. **预置工具与 PRoot 就绪**：在终端验证 `node -v`、`python3 --version`、`pip --version`、`git --version`、`ssh -V`、`rg --version`、`proot --version` 与 `proot-distro list` 全部可用，且未预装发行版镜像。
4. **文件面板与内置资源查看/编辑/媒体实操**：在 `$HOME` 与当前工作区完成浏览、搜索、新建、重命名、复制/移动、删除、压缩/解压、`chmod` 属性查看、共享存储导入/导出；完成代码与纯文本语法高亮编辑保存、Markdown 渲染预览与切换编辑、图片缩放切图、本地视频/音频播放及资源释放、超大/二进制文件保护与十六进制摘要，以及「在终端打开」「设为开发工作区」「复制路径」三项联动。
5. **DSHU 核心链路**：在真机上完成真实模型对话、四模式切换、发图、旁问/随问、余额与费用面板、知识库检索，以及连回桌面端 `#70` 远程连接。
