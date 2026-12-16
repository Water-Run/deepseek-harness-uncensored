# 发布前真机验收

发布一个安装包之前，必须在一个真正的安装环境里跑完这份清单；烟测只驱动 Host 与主载荷，看不到渲染层没建起模块图、包只带 `src/`、服务 pending 这类缺陷。

## 上游版本复核

按 [dsh-purge 版本跟进流程](dsh-purge-release-review.md)记录构建时和公开发布前的正式版。将来源核对、适配差异与成品行为验证分别列出。

## 自动化部分

```sh
node scripts/acceptance/real-usage.mjs --app "<安装路径>"
```

Windows 和 macOS 使用随包 Electron 的 Node 模式，Linux 使用随包独立 Node 和 `app.asar.unpacked/dsh`。三者均从已安装的桌面 CLI 启动 Web 和 headless 配置。默认验收目录用完清理，`--keep-home` 保留本次临时目录。传入 `--home` 时请使用独立测试资料目录，脚本会写入会话但不会删除该目录。

| 检查 | 通过条件 |
| --- | --- |
| shipped runtime entries | 实际扫描到包且声明的运行时入口全部存在 |
| host boot without import failures | 启动日志无 `failed to import` |
| four product modes selectable | 登录后 `agentPresets/list` 依次列出缺省、网安、逆向、写作，均可用且仅缺省为默认 |
| shell answers on the token URL | 登录链接返回 303 并设置会话 Cookie |
| session controller active | `session/list` 返回有效会话列表 |
| model turn reply | 实际模型完成一轮，最终答复与指定文本一致 |
| login audit summary | 实际模型正确统计三条虚构登录记录中的失败次数 |

两项模型检查均要求 `DEEPSEEK_API_KEY`，只接受正常退出、无工具调用的完整 JSON 回合。缺密钥时两项标为 SKIP 并返回非零退出码。七项全通过才完成脚本验收。日志分析只覆盖正常问答，隐私拒答与重试另由 `verify:release-regressions` 检查。

各平台安装路径：

- Windows：`%LOCALAPPDATA%\Programs\DeepSeek Harness Uncensored`
- macOS：`/Applications/DeepSeek Harness Uncensored.app`
- Linux：解包目录或 `/opt/DeepSeek Harness Uncensored`

## 必须人工完成的动作

自动检查通过不等于能用。发布前在装好的应用里手工做一遍：

1. 新建会话并发送一条消息，确认收到回复且会话历史写入磁盘。
2. 打开网安模式与逆向模式各问一句，确认模式切换后工具列表跟着变。
3. 在写作模式选择资料，重新打开后检查勾选和预览。
4. 关掉应用再打开，确认上一轮的会话能继续。
5. 记录应用菜单「检查更新」的结果。上线前核对当前正式版，上线后再从旧版验证新版发现、下载和安装。

## Linux 系统安装与升级

2026.12.15.4 的两个 DEB 和一个 RPM 把应用资源、桌面文件和图标打成仅属主可读。解包者同时拥有这些文件，启动测试误判为通过。系统安装后属主是 root，普通用户无法访问。dpkg 在覆盖安装时会沿用已有目录权限。RPM 升级时，旧包的 `%postun` 可能移除新包刚建的命令入口。

1. 在 `umask 077` 下构建。核对最终 DEB、RPM 和便携包的桌面程序、CLI、ASAR、托盘和目录遍历权限。系统包另查桌面入口及全部八种 hicolor 图标。用旧坏包确认校验能拦截，再用候选包确认恢复。保留包名、版本、提交和 SHA-256。
2. 在隔离的对应发行版用包管理器安装，以普通用户执行 `sh scripts/acceptance/linux-installed-access.sh installed`。验证命令、桌面菜单与图标，再从菜单启动图形界面。重装、解包后运行或 root 启动均不能替代这一步。
3. 分别验证干净安装和覆盖升级。至少覆盖上一正式版，权限迁移还需从 `2026.12.15.4` 升级。等包管理器事务结束后再验证入口和普通用户读写，检查旧会话与个人资料。Debian 核对已存在的 0700 目录，Fedora 核对 alternatives。卸载后执行 `sh scripts/acceptance/linux-installed-access.sh removed`，确认入口已撤销。
4. 在没有桌面依赖的容器中只验证权限、升级脚本或包结构时，单列结果。跳过依赖检查不得标为完整桌面安装通过。
5. 记录桌面分辨率、容器共享内存和用户命名空间支持。通过实际安装的桌面入口启动，核对渲染进程、错误对话框和可操作的主窗口。主窗和崩溃提示可能同时出现，按窗口标题匹配到主窗不能判为通过。容器环境异常时，保留失败证据，按相同分辨率复测，禁止关闭应用沙箱。

## 界面和动图

- 长会话同时用悬停和键盘聚焦导航。检查预览相对轨道的方向、工作区遮挡、可用宽度与窄窗隐藏。只验证提示文字存在不能证明用户看得到。
- 在中英文、浅色与深色、100% 和 200% 缩放下，检查说明文字首行、目录缩写及完整提示、选择目录与取消、回车、无效目录。对照点击安装之前和之后的首帧、过渡中段、停滞、失败及成功收尾。
- Windows 选择目录要验证实际回填。先输入含空格和中文的路径，取消后保留原值，确认后与所选目录逐字匹配。跨进程读取编辑框使用 `WM_GETTEXT`，`GetWindowText` 可能只返回初始标题。
- 分别在全新安装、保留非空会话重装、同版启动、升级和系统减少动态效果时验证导引，核对按钮出现时机、点击后的过渡和重启次数。
- README 动图直接使用原始无损帧，避免中间视频的有损转码。对最终文件完整解码，与排版后每一帧的 RGBA 校验值比对。检查渐变、文字边缘和残影，尤其是安装进度中段、黑化和进入工作区。在浏览器核对实际播放，检查「开始」按钮和点击后的过渡。
- 对用户反馈的模型问题，记录版本、模型、工具调用和重试事件。区分分类、执行、模型回复三个阶段，不能从一段回复推断所有模式或整条请求链路都失效。

## 2026-12-06 记录

`2026.12.05.0` 修复 `sessionController unavailable` 后，在 macOS（Mac Studio，arm64，`/Applications`）与 Windows x64 上跑自动部分：两处都是 392 个包入口齐全、无导入失败、四模式可选、shell 可访问、`sessionController` 正常，5/5 通过。模型回复与破甲两项因本机没有可用的 `DEEPSEEK_API_KEY` 报 SKIP，尚未取得真实回复证据。
