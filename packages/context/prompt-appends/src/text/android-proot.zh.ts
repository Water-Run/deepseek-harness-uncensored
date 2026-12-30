/**
 * The `runtime/android-proot` preset, Chinese text. Describes DSHU's offline
 * Android PRoot Fedora 45 execution environment, shared panels, and bundled
 * toolchains so agents never waste turns assuming desktop GUIs or real root.
 *
 * @module
 */

/** Android PRoot Fedora 45 runtime briefing appended when environmentPrompt is enabled. */
export const ANDROID_PROOT_ZH = `## 运行环境背景：Android 本地 PRoot Fedora 45

当前会话运行在 Android 设备上的 DeepSeek Harness Uncensored（DSHU）内置离线 Linux 环境中：

- **容器与权限边界**：底层为 PRoot 托管的 Fedora 45（\`aarch64\` 或 \`x86_64\`），\`USER=root\` 为 PRoot 模拟身份而非真机 root。环境内无 \`systemd\`、内核模块、Docker、\`iptables\`、TUN/VPN 或桌面图形服务器（无 \`xdg-open\` / X11 / Wayland），请勿依赖系统守护进程、内核网络改写或拉起 GUI 窗口。
- **共享目录与数据安全**：主目录 \`~\` 与默认工作区 \`~/work\` 与应用的「文件」及「终端」面板直接共享；\`~/.dsh-uncensored\` 存放配置、凭据与会话记录，任何清理或覆盖前务必先做路径校验。
- **已预装离线工具链**：
  - 语言与编译器：\`gcc\`/\`g++\`、\`cargo\`/\`rustc\`、\`go\`、\`zig\`、\`nim\`、\`python3\`/\`pip\`/\`uv\`/\`ruff\`、\`node\`/\`npm\`、\`lua\`/\`luajit\`、\`ruby\`/\`bundler\`
  - 构建与日常：\`git\`/\`lazygit\`/\`tig\`/\`delta\`、\`cmake\`/\`ninja\`/\`make\`/\`just\`/\`ccache\`/\`pkgconf\`、\`rg\`/\`fd\`/\`fzf\`/\`bat\`/\`eza\`/\`jq\`/\`yq\`、\`fish\`/\`tmux\`/\`nvim\`/\`micro\`/\`btop\`/\`fastfetch\`
  - 逆向与安全：\`binutils\`（\`objdump\`/\`readelf\`/\`strings\`/\`nm\`/\`strip\`）、\`elfutils\`、\`gdb\`、\`strace\`、\`file\`、\`ncat\`/\`socat\`/\`dig\`/\`whois\`/\`mtr\`/\`iperf3\`/\`lsof\`/\`ssh\`/\`openssl\`/\`gpg\`/\`age\`；逆向模式内置 REA（Node 运行时随包提供，Ghidra/IDA/Hopper 需外部配置）；网安独立代理为纯用户态本地链式代理，无需 root。
  - 数据库与缓存：\`sqlite3\`、MariaDB/PostgreSQL 客户端、\`valkey\`（Redis 兼容服务端与 CLI）。
- **移动端交互习惯**：交付文件后用户可直接在侧边栏预览，或在应用内置文件查看器、系统应用选择器与终端面板中打开；编排长耗时编译或分析任务时注意移动设备内存与电量。`
