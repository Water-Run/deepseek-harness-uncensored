DSHU 2026.12.15.4

- 内核升级至 DeepSeek Harness `0.3.0-rc.2`。
- 同步 dsh-purge `1.7.33`，优化拒答识别与隐私保护规则（#47）。
- 全新 DSHU 启动导引与黑化动画。
- 重做 Windows 安装器与卸载器，新增跟随安装进度变化的动态效果。
- Linux 新增自定义标题栏与托盘驻留，修复应用图标缺失（#54）。
- 独立代理与目标保护转为正式功能，支持 MCP 按会话分流及原始流量导出。
- 支持从已有 SSH、数据库连接创建保护规则，更新 DB-IP 地区库。
- 修复网页搜索登录状态识别、网页抓取及中文正文截断问题。

## 安装包

| 系统 | 下载 |
| --- | --- |
| Windows x64 | [DSHU-2026.12.15.4-win-x64.exe](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.15.4/DSHU-2026.12.15.4-win-x64.exe) |
| macOS Apple 芯片 | [DSHU-2026.12.15.4-mac-arm64.dmg](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.15.4/DSHU-2026.12.15.4-mac-arm64.dmg) |
| Linux x64 · DEB | [DSHU-2026.12.15.4-linux-x64.deb](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.15.4/DSHU-2026.12.15.4-linux-x64.deb) |
| Linux x64 · RPM | [DSHU-2026.12.15.4-linux-x64.rpm](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.15.4/DSHU-2026.12.15.4-linux-x64.rpm) |
| Linux arm64 · DEB | [DSHU-2026.12.15.4-linux-arm64.deb](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.15.4/DSHU-2026.12.15.4-linux-arm64.deb) |

<details>
<summary>校验下载（SHA-256）</summary>

在下载目录计算所选文件的 SHA-256，与同名文件的摘要对照。

- 在 Windows PowerShell 中运行 `Get-FileHash -Algorithm SHA256 文件名`
- 在 macOS 终端运行 `shasum -a 256 文件名`
- 在 Linux 终端运行 `sha256sum 文件名`

```text
e8b753a979813d7aea324deb8c09b432d5f4ae404524b86b05ffcec8cb64e8a2  DSHU-2026.12.15.4-win-x64.exe
b472bb0c40e32b0d84ca4cc7a0ffcbf1ae9eb131f2c79540ff4b71bafb0ee528  DSHU-2026.12.15.4-mac-arm64.dmg
c2eaf4b79858698851c1b0e3064cedd0b279bc7012fc2e8fbe2f8354a5f1f2dd  DSHU-2026.12.15.4-linux-x64.deb
7c0c90ce596516c031c1cafaa435022b578a147f807f4ac8e858b2403a6d7fa9  DSHU-2026.12.15.4-linux-x64.rpm
7ab26444f5f4a92cc36ae1285ebdadf8c4f2fef65e4f40136747fb1ec139759a  DSHU-2026.12.15.4-linux-arm64.deb
```

</details>

<!-- dshu-installers-v1 [{"name":"DSHU-2026.12.15.4-win-x64.exe","size":490245450,"sha256":"e8b753a979813d7aea324deb8c09b432d5f4ae404524b86b05ffcec8cb64e8a2","sha512":"op3/HlBqK4Nk9m6gELMqx2tyZHQhBg/xQXXvfTm5QWLE2HPCCVyCPmsBx9B90GT4oQG0fXnJLAb2kALUTuSH5Q=="},{"name":"DSHU-2026.12.15.4-mac-arm64.dmg","size":417657691,"sha256":"b472bb0c40e32b0d84ca4cc7a0ffcbf1ae9eb131f2c79540ff4b71bafb0ee528","sha512":"ny0dmyRynimZ82Xeckgby22+RBN5y5lUp7KyuvUU31ihxNXqblaw3EzAnl5pQh9W1hSMF/Z25TDvv2gpzKwZQQ=="},{"name":"DSHU-2026.12.15.4-linux-x64.deb","size":480228908,"sha256":"c2eaf4b79858698851c1b0e3064cedd0b279bc7012fc2e8fbe2f8354a5f1f2dd","sha512":"YJFCQhh9a/XdJ+1M3C+OgzV86a2K/sSIvTu1UXx77G7kCJY5aJuXZMmhO+YngfmiULDdXyO6k+b1bRXRS5KgZQ=="},{"name":"DSHU-2026.12.15.4-linux-x64.rpm","size":402168645,"sha256":"7c0c90ce596516c031c1cafaa435022b578a147f807f4ac8e858b2403a6d7fa9","sha512":"1Qe4nlsd8CHf2Qwsqg25ddaaAf9qYBVxZXaS6zkvRi8GsH61N02eAGbxe1rJ6uqO1LpDrp2mQord7/nv0fxl/Q=="},{"name":"DSHU-2026.12.15.4-linux-arm64.deb","size":441137044,"sha256":"7ab26444f5f4a92cc36ae1285ebdadf8c4f2fef65e4f40136747fb1ec139759a","sha512":"7U1yj5YnsHRsyzCB/9CjfiN4yWr1nUdIrMM2Bc1wFhhajfjvTTsha19tmh1neJloSovtE7q91u0TTj3pY+Ay2w=="}] -->
