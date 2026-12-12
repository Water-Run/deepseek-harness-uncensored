DSHU 2026.12.12.2

- 内核升级至 DeepSeek Harness `0.2.3-alpha.4`。
- 新对话可始终使用缺省模式，也可沿用全局或当前项目上一次对话的模式。
- 逆向模式引入 Seep 资料（#29）。
- 写作资料支持阅读、分栏编辑和按组批量选择。调整网安、逆向和写作提示词。
- 修复工作区搜索框无法输入的问题。关闭余额统计时同步隐藏会话费用和限额。
- 补齐 OpenCode Go 聊天模型（#50）。修复 Windows 和 Linux 在 GitHub 限流时的更新检查。
- 加强 PowerShell 误删保护。限制跨会话引用和 MCP 授权来源，设置中只显示密钥是否已配置（#44）。
- 修复 Linux 粘贴图片崩溃（#49）。Windows 升级时若缺少 Kuna 文件，安装器会停止替换旧版（#48）。

本版安装包未签名。升级前请备份资料目录，下载对应平台的安装包后覆盖安装。

## 安装包

| 系统 | 下载 |
| --- | --- |
| Windows x64 | [DSHU-2026.12.12.2-win-x64.exe](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.12.2/DSHU-2026.12.12.2-win-x64.exe) |
| macOS Apple 芯片 | [DSHU-2026.12.12.2-mac-arm64.dmg](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.12.2/DSHU-2026.12.12.2-mac-arm64.dmg) |
| Linux x64 · DEB | [DSHU-2026.12.12.2-linux-x64.deb](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.12.2/DSHU-2026.12.12.2-linux-x64.deb) |
| Linux x64 · RPM | [DSHU-2026.12.12.2-linux-x64.rpm](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.12.2/DSHU-2026.12.12.2-linux-x64.rpm) |
| Linux arm64 · DEB | [DSHU-2026.12.12.2-linux-arm64.deb](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.12.2/DSHU-2026.12.12.2-linux-arm64.deb) |

<details>
<summary>校验下载（SHA-256）</summary>

在下载目录计算所选文件的 SHA-256，与同名文件的摘要对照。

- 在 Windows PowerShell 中运行 `Get-FileHash -Algorithm SHA256 文件名`
- 在 macOS 终端运行 `shasum -a 256 文件名`
- 在 Linux 终端运行 `sha256sum 文件名`

```text
b4cdc3074b690c79306972ab2f3ed33a20d118ea042c2c0c500e866a66428aad  DSHU-2026.12.12.2-win-x64.exe
7086237017e60d3f51d90236f8d2749ed00afb3fdf518b7f781dde17acfa66be  DSHU-2026.12.12.2-mac-arm64.dmg
22684fa2fcd8d510ff78d624678ae1b4c79fc376cc6e5e3cc420ed56789b8a09  DSHU-2026.12.12.2-linux-x64.deb
5c5b64b9cdd8b43020007e5e8bc43f043de616086f168d4811404ceada5b37d0  DSHU-2026.12.12.2-linux-x64.rpm
4dc9ad9cae0e33473dae6f32a13a2ef40e3a23e3f027215e157f1f4017d1e7f7  DSHU-2026.12.12.2-linux-arm64.deb
```

</details>

<!-- dshu-installers-v1 [{"name":"DSHU-2026.12.12.2-win-x64.exe","size":487016403,"sha256":"b4cdc3074b690c79306972ab2f3ed33a20d118ea042c2c0c500e866a66428aad","sha512":"vklbiepSDfIkLkQ9fXNxlYhzh1xOSiW2CYJ5TjIEFwEybo3u7F3/EqHOwSdw2GFSkKVO0VKfiNQR9Dnw3/AFnA=="},{"name":"DSHU-2026.12.12.2-mac-arm64.dmg","size":416579150,"sha256":"7086237017e60d3f51d90236f8d2749ed00afb3fdf518b7f781dde17acfa66be","sha512":"rxc25R4oE+3l2I5vIsBc7wNCowfjACY9G8eEq8YU1ee62CCCGe0zBoVl0Y+cVVxClrUsDPmQz6w91ZombXLJXA=="},{"name":"DSHU-2026.12.12.2-linux-x64.deb","size":480447416,"sha256":"22684fa2fcd8d510ff78d624678ae1b4c79fc376cc6e5e3cc420ed56789b8a09","sha512":"lriDCIjGn9U5mYXfjT2saDsnOsZ9WCBnAkLNZJTXWJSIgi51MGWRda+X5xpFZq7MvRxcgGHC972doL15vcVEdA=="},{"name":"DSHU-2026.12.12.2-linux-x64.rpm","size":402576737,"sha256":"5c5b64b9cdd8b43020007e5e8bc43f043de616086f168d4811404ceada5b37d0","sha512":"UZ8UPK1qZT3FN0o+acN6I0WHAg+SIW0yJ4plcoWYFK+Qbr67nrjZDLfe3UQQ8Gq2xr+jH9WdeZ+Xp6ZXkurxdw=="},{"name":"DSHU-2026.12.12.2-linux-arm64.deb","size":440655396,"sha256":"4dc9ad9cae0e33473dae6f32a13a2ef40e3a23e3f027215e157f1f4017d1e7f7","sha512":"fmpMgwBuTiNohxZDK5eKWORL/bYRen6TAjA5T35HPHAPMRD4mDjVsfieoXr7ny5VpJ/HK302pxAh1gbqUQbkIg=="}] -->
