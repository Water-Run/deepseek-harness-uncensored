DSHU 2026.12.31.0

- 内核升级至 DeepSeek Harness `0.4.0-rc.2`，dsh-purge Community 同步至 `v1.9.11`。
- 新增 Android 原生支持：内置预置开发环境的 Fedora 45（PRoot）包括终端及带一系列内置工具的文件管理，适配手机竖屏、横屏与平板大屏三套UI交互及其它功能。
- 新增「赞助」入口。你可以在此表达对DSHU的支持。
- 新增本会话费用面板，提供可刷选的请求时间线、宽屏双栏与竖屏单栏布局、费用概览、趋势与多维统计、热力图及实时计费流水。
- 优化桌面更新重启提示、首次加载等待样式与模式卡片键鼠拖拽排序，侧栏账号菜单等样式。
- 修复 macOS 自动更新签名校验与本地网络权限（#74）、模型列表排版（#75，@kanhuiji100）、输入预测首行换行及 Linux arm64 安装路径等问题。
- 本版起开启六平台同步发布（#53、#60）、移除 Release 中的 macOS `.zip` 附件，更新索引直接指向 `.dmg`。

本版将工作区与自动化任务存储升级至 v3，升级会自动迁移并保留全部工作区、置顶与历史对话，但迁后资料无法直接降级回 `2026.12.25.0`；各平台升级前请先退出应用并备份资料目录。macOS `2026.12.25.0` 及之前版本因未签名构建校验问题（#74，且 `2026.11.23.0` 依赖 `.zip`）无法自动更新，请手动下载本版 `.dmg` 覆盖安装一次，升级后后续版本均可直接通过 `.dmg` 自动更新。

## 安装包

| 系统 | 下载 |
| --- | --- |
| Windows x64 | [DSHU-2026.12.31.0-win-x64.exe](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.31.0/DSHU-2026.12.31.0-win-x64.exe) |
| macOS Apple 芯片 | [DSHU-2026.12.31.0-mac-arm64.dmg](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.31.0/DSHU-2026.12.31.0-mac-arm64.dmg) |
| Linux x64 · DEB | [DSHU-2026.12.31.0-linux-x64.deb](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.31.0/DSHU-2026.12.31.0-linux-x64.deb) |
| Linux x64 · RPM | [DSHU-2026.12.31.0-linux-x64.rpm](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.31.0/DSHU-2026.12.31.0-linux-x64.rpm) |
| Linux arm64 · DEB | [DSHU-2026.12.31.0-linux-arm64.deb](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.31.0/DSHU-2026.12.31.0-linux-arm64.deb) |
| Android arm64 | [DSHU-2026.12.31.0-android-arm64.apk](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.31.0/DSHU-2026.12.31.0-android-arm64.apk) |

<details>
<summary>校验下载（SHA-256）</summary>

在下载目录计算所选文件的 SHA-256，与同名文件的摘要对照。

- 在 Windows PowerShell 中运行 `Get-FileHash -Algorithm SHA256 文件名`
- 在 macOS 终端运行 `shasum -a 256 文件名`
- 在 Linux 终端运行 `sha256sum 文件名`

```text
94840a23e6372908e63bef5ec632e30759e6418d94eb0aea8e714586023bfde7  DSHU-2026.12.31.0-win-x64.exe
f91f1e776c4662af92505445ba71b28f2a8286feaa8447daf0263802028f924e  DSHU-2026.12.31.0-mac-arm64.dmg
158a70cc8117655be387b50a68681fb8682b474f4e55cdbfceebf11db3939cfc  DSHU-2026.12.31.0-linux-x64.deb
06e7ce6532285a27b153f8edf9a03c038099612d7f888dc25535dc5bbef7c2f6  DSHU-2026.12.31.0-linux-x64.rpm
850271a243fbbc7753ef74369e0a64cdced1144e257737d11324208dade8ea68  DSHU-2026.12.31.0-linux-arm64.deb
d20c223a5ee2291fda96fcdfc400740418f65ecdcb5263fcfbd96abb5b14a62a  DSHU-2026.12.31.0-android-arm64.apk
```

</details>

<!-- dshu-installers-v1 [{"name":"DSHU-2026.12.31.0-win-x64.exe","size":476054350,"sha256":"94840a23e6372908e63bef5ec632e30759e6418d94eb0aea8e714586023bfde7","sha512":"S5vRHgolkTceUKDK9PNnpFVBYLZpMDHBY9Ht99k8T2JgFuZBwyx30o7PmD3Y6glE5mOu/jFblJiAwkbxapubfQ=="},{"name":"DSHU-2026.12.31.0-mac-arm64.dmg","size":405135803,"sha256":"f91f1e776c4662af92505445ba71b28f2a8286feaa8447daf0263802028f924e","sha512":"aKrUmoAka2AiIsoPzV59Yh1lYIHDv86Md0Fgz9S71Ckw8QinduOmKAMk8+hm2hraZl0wdh7nAyCaOzpXJuvkFA=="},{"name":"DSHU-2026.12.31.0-linux-x64.deb","size":469883004,"sha256":"158a70cc8117655be387b50a68681fb8682b474f4e55cdbfceebf11db3939cfc","sha512":"7DW/Xa/yhMoW2WJntKPRubO3BtBWgsO4b5An1t+MzrtyphtKRHJGY2GnpzpA9fsMduARjAraCbM8rAxbZY2BHg=="},{"name":"DSHU-2026.12.31.0-linux-x64.rpm","size":394363685,"sha256":"06e7ce6532285a27b153f8edf9a03c038099612d7f888dc25535dc5bbef7c2f6","sha512":"ONW0ZhA4vUDL7W7gCmMeyDkGxTHAn++cuQugbqhDuWPLKOM+2b4Iwc4xlTTq/3Ji7TDDz/vK+WuANf5t9eZTpw=="},{"name":"DSHU-2026.12.31.0-linux-arm64.deb","size":430180292,"sha256":"850271a243fbbc7753ef74369e0a64cdced1144e257737d11324208dade8ea68","sha512":"M//q/ra16oiexncLCx2ljyLj/9WsPlaUrMmpNQYbAQeQuDpnf41dyLKqy1Dhqa4OkzuXu5hHSXaCpu+4qFmOgg=="},{"name":"DSHU-2026.12.31.0-android-arm64.apk","size":809814895,"sha256":"d20c223a5ee2291fda96fcdfc400740418f65ecdcb5263fcfbd96abb5b14a62a","sha512":"/m0KGWa8udqpgJu0fTkNaeU7A8BdKNlUEFaEdJ2UDyx2ZGR7ZNRrXT7izwP8+v45963hjardf8offIXyFauUwg=="}] -->
