# 发布前真机验收

发布一个安装包之前，必须在一个真正的安装环境里跑完这份清单；烟测只驱动 Host 与主载荷，看不到渲染层没建起模块图、包只带 `src/`、服务 pending 这类缺陷。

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

## 2026-12-06 记录

`2026.12.05.0` 修复 `sessionController unavailable` 后，在 macOS（Mac Studio，arm64，`/Applications`）与 Windows x64 上跑自动部分：两处都是 392 个包入口齐全、无导入失败、四模式可选、shell 可访问、`sessionController` 正常，5/5 通过。模型回复与破甲两项因本机没有可用的 `DEEPSEEK_API_KEY` 报 SKIP，尚未取得真实回复证据。
