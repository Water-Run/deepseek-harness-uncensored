DSHU 2026.12.07.0

- 内置 REA 升到 `7.0.0`（随包 Kuna 反编译器）, 并优化调用的积极性
- 破甲内核升到 dsh-purge Community `1.7.26`
- 修复插件列表页报「本页面的插件未能完成同步」（#40、#42）
- 修复团队模式建完任务却没有子智能体（#39）
- 安装包新增无界面导出命令（#37、#31）

升级前请备份资料目录。已有会话保留原预设 ID，仍可正常打开。本版为未签名包，应用内更新不可用，请覆盖安装。

## 安装包

| 系统 | 下载 |
| --- | --- |
| Windows x64 | [DSHU-2026.12.07.0-win-x64.exe](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.07.0/DSHU-2026.12.07.0-win-x64.exe) |
| macOS Apple 芯片 | [DSHU-2026.12.07.0-mac-arm64.dmg](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.07.0/DSHU-2026.12.07.0-mac-arm64.dmg) |
| Linux x64 · DEB | [DSHU-2026.12.07.0-linux-x64.deb](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.07.0/DSHU-2026.12.07.0-linux-x64.deb) |
| Linux x64 · RPM | [DSHU-2026.12.07.0-linux-x64.rpm](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.07.0/DSHU-2026.12.07.0-linux-x64.rpm) |
| Linux arm64 · DEB | [DSHU-2026.12.07.0-linux-arm64.deb](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.07.0/DSHU-2026.12.07.0-linux-arm64.deb) |

<details>
<summary>校验下载（SHA-256）</summary>

在下载目录计算所选文件的 SHA-256，与同名文件的摘要对照。

- 在 Windows PowerShell 中运行 `Get-FileHash -Algorithm SHA256 文件名`
- 在 macOS 终端运行 `shasum -a 256 文件名`
- 在 Linux 终端运行 `sha256sum 文件名`

```text
384953d8eabc162e48c72e44367141d92ad91060a5d856f003d92c11f92c8a08  DSHU-2026.12.07.0-win-x64.exe
8485e60f941fa534d6c1deae7f7cacc4000c3c0f532ddd0e68e21d8cee75216f  DSHU-2026.12.07.0-mac-arm64.dmg
46a3125c29c4885ebaca2cac4b019bb895c7390e9a96aa7045752950b5d27971  DSHU-2026.12.07.0-linux-x64.deb
390fa75f8a636190b233b369834a802820e8ea7dd6234ed680a58408e515fe87  DSHU-2026.12.07.0-linux-x64.rpm
5b62a13cd2cc975aa8f4b28eee7b2a2e6207057f751231e049c363feee6493cd  DSHU-2026.12.07.0-linux-arm64.deb
```

</details>

<!-- dshu-installers-v1 [{"name":"DSHU-2026.12.07.0-win-x64.exe","size":480540626,"sha256":"384953d8eabc162e48c72e44367141d92ad91060a5d856f003d92c11f92c8a08","sha512":"MOH+Wu2jN2J7E9cRnv7ysGGlOMGIejVX9JO3UBrT+GeP6XrpXqNZhOH9pEnhAdYzZYM1B9NQPZSnbf6IjCQeDA=="},{"name":"DSHU-2026.12.07.0-mac-arm64.dmg","size":412273001,"sha256":"8485e60f941fa534d6c1deae7f7cacc4000c3c0f532ddd0e68e21d8cee75216f","sha512":"whapaDJnzRiwgEYtwBTY0KoQWkg/gck0nCvFNHPKl3DdrmpnWGeM9RUEPvzCy/1NnAPI30eGezIGCjQPXNhyBg=="},{"name":"DSHU-2026.12.07.0-linux-x64.deb","size":471979728,"sha256":"46a3125c29c4885ebaca2cac4b019bb895c7390e9a96aa7045752950b5d27971","sha512":"1vq7P3zaMRlEbPkH0f9B+W5o7yhdnxJ/WY/S2dnd9ldvf6eIOLS6YVcizvQSeehQ+gE96MOeYOsWKpVaK3IsHw=="},{"name":"DSHU-2026.12.07.0-linux-x64.rpm","size":392400529,"sha256":"390fa75f8a636190b233b369834a802820e8ea7dd6234ed680a58408e515fe87","sha512":"xsy12/fR6kJmUopYegk+DJlq4V19gZxuOTsmfqcPuCLtLvbM8+OtWKE/hgCmoTD9OchRx2+WkjrJoPRA89S6Fw=="},{"name":"DSHU-2026.12.07.0-linux-arm64.deb","size":432558120,"sha256":"5b62a13cd2cc975aa8f4b28eee7b2a2e6207057f751231e049c363feee6493cd","sha512":"laKDRcTBskx0T7Oe3DywwP7jf7Ukod2ZUXUx39LM/q3/B99QPAefb0/ShFB+cyDsKslmIOfL6lk9G1Xzk/cb3A=="}] -->
