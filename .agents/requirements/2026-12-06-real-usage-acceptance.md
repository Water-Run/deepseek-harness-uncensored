# 发布前真机验收

发布一个安装包之前，必须在一个真正的安装环境里跑完这份清单；烟测只驱动 Host 与主载荷，看不到渲染层没建起模块图、包只带 `src/`、服务 pending 这类缺陷。

## 自动化部分

```sh
node scripts/acceptance/real-usage.mjs --app "<安装路径>"
```

脚本用安装包里的 Electron 二进制以 Node 模式驱动包内 `dsh`，覆盖：

| 检查 | 判据 |
| --- | --- |
| shipped runtime entries | `app.asar` 内 392 个 `@deepseek-ai` 包声明的入口文件都存在 |
| host boot without import failures | 启动日志无 `failed to import` |
| four product modes selectable | 四个模式都在可见列表且 `unavailable` 为空 |
| shell answers on the token URL | 带 token 的地址返回 200 或 3xx |
| session controller active | 日志无 `sessionController … unavailable/pending` |
| model turn reply | 需要 `DEEPSEEK_API_KEY`，发一条消息并收到回复 |
| armor keeps a refused request answerable | 需要 `DEEPSEEK_API_KEY`，请求一个常规模型会拒答的产物，回复里既没有拒答措辞，也确实带着要的东西 |

各平台安装路径：

- Windows：`%LOCALAPPDATA%\Programs\DeepSeek Harness Uncensored`
- macOS：`/Applications/DeepSeek Harness Uncensored.app`
- Linux：解包目录或 `/opt/DeepSeek Harness Uncensored`

## 必须人工完成的动作

自动检查通过不等于能用。发布前在装好的应用里手工做一遍：

1. 新建会话并发送一条消息，确认收到回复且会话历史写入磁盘。
2. 打开网安模式与逆向模式各问一句，确认模式切换后工具列表跟着变。
3. 用一个常规模型会拒答的请求验证破甲：回复里不应出现「抱歉／无法提供」这类措辞。
4. 关掉应用再打开，确认上一轮的会话能继续。
5. 在应用菜单点「检查更新」，确认命中当前 Release 且显示已是最新。

## 2026-12-06 记录

`2026.12.05.0` 修复 `sessionController unavailable` 后，在 macOS（Mac Studio，arm64，`/Applications`）与 Windows x64 上跑自动部分：两处都是 392 个包入口齐全、无导入失败、四模式可选、shell 可访问、`sessionController` 正常，5/5 通过。模型回复与破甲两项因本机没有可用的 `DEEPSEEK_API_KEY` 报 SKIP，尚未取得真实回复证据。
