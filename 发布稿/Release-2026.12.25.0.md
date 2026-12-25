DSHU 2026.12.25.0

- 内核升级至 DeepSeek Harness `0.3.0-rc.5`，dsh-purge Community 同步至 `1.8.24`。
- 网安模式新增 PayloadsAllTheThings 全量 144 篇文档与 24 个主题的离线防御摘编。
- 桌面更新改用双栏品牌独立窗口并在账号旁提供金属更新按钮，支持暂停、取消、切换线路和断流续传（#66）。
- 内置工具和文档增加可选的更积极使用的选项。
- 网安、逆向和写作模式可拖动或用键盘排序。
- 桌面窗口新增「设置 → 远程」面板，可查看访问地址、扫码登录、审批配对与管理设备（#70）。
- 增加对模型类型的检测和提示（#67）。
- 移除网安模式真实目标保护功能。

## 安装包

| 系统 | 下载 |
| --- | --- |
| Windows x64 | [DSHU-2026.12.25.0-win-x64.exe](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.25.0/DSHU-2026.12.25.0-win-x64.exe) |
| macOS Apple 芯片 | [DSHU-2026.12.25.0-mac-arm64.dmg](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.25.0/DSHU-2026.12.25.0-mac-arm64.dmg) |
| Linux x64 · DEB | [DSHU-2026.12.25.0-linux-x64.deb](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.25.0/DSHU-2026.12.25.0-linux-x64.deb) |
| Linux x64 · RPM | [DSHU-2026.12.25.0-linux-x64.rpm](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.25.0/DSHU-2026.12.25.0-linux-x64.rpm) |
| Linux arm64 · DEB | [DSHU-2026.12.25.0-linux-arm64.deb](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.25.0/DSHU-2026.12.25.0-linux-arm64.deb) |

<details>
<summary>校验下载（SHA-256）</summary>

在下载目录计算所选文件的 SHA-256，与同名文件的摘要对照。

- 在 Windows PowerShell 中运行 `Get-FileHash -Algorithm SHA256 文件名`
- 在 macOS 终端运行 `shasum -a 256 文件名`
- 在 Linux 终端运行 `sha256sum 文件名`

```text
76fc984e09e00255dd3ab49e7411135a53c3d9d989c43094442c8e5d68e7ae81  DSHU-2026.12.25.0-win-x64.exe
44b069d3d28078d631d98c031117ad6b1cce74eadbcd26244b7a2432e2a8b67a  DSHU-2026.12.25.0-mac-arm64.dmg
88c6f907f9cd2d604906652650c5fbcb3128081036cc24bb8ed194c758f0d19c  DSHU-2026.12.25.0-linux-x64.deb
0233850ed5fc164cb9c814c49da56872f4f7e48ac16ed30d409ef79f08f2d99f  DSHU-2026.12.25.0-linux-x64.rpm
be9165eb45529a42d8b5d239fe89ec6c72bf8b9201f9e27ec7d27a803dd0f027  DSHU-2026.12.25.0-linux-arm64.deb
```

</details>

<!-- dshu-installers-v1 [{"name":"DSHU-2026.12.25.0-win-x64.exe","size":476111536,"sha256":"76fc984e09e00255dd3ab49e7411135a53c3d9d989c43094442c8e5d68e7ae81","sha512":"AKR0hl0re+i4I4XmFQk+pdoJkXTyQ5V97tkF4IC4l7BwdtuphUpUFw3EHVx3CAcQvAsqBtdT/vgnWDhiWAKdUw=="},{"name":"DSHU-2026.12.25.0-mac-arm64.dmg","size":404685488,"sha256":"44b069d3d28078d631d98c031117ad6b1cce74eadbcd26244b7a2432e2a8b67a","sha512":"565EU4R4i3Gv4pGhpJmrHL9kn9kGkCf9f7M4oLMLm0S3IE2ZNykGtn8oj4a0Ieai/TKeQ6N7n1qtRp/FDD+Hig=="},{"name":"DSHU-2026.12.25.0-linux-x64.deb","size":469561096,"sha256":"88c6f907f9cd2d604906652650c5fbcb3128081036cc24bb8ed194c758f0d19c","sha512":"SmVCvDksrFMRjOuX7gtzH859CZTNugt3ckwm2ao7v99WtoNm9cNu2KYD2kKTn2VgbqHfSqt9H9keA44LwM+vlQ=="},{"name":"DSHU-2026.12.25.0-linux-x64.rpm","size":394479305,"sha256":"0233850ed5fc164cb9c814c49da56872f4f7e48ac16ed30d409ef79f08f2d99f","sha512":"bB/Z9CLkLq7EW7+JSMGb+HwNmN+2jv8uJjcO5+a1YTgxQFiTlyAoGHJP58Ncksr+O+XliSlVBfMFAX94ADrxCQ=="},{"name":"DSHU-2026.12.25.0-linux-arm64.deb","size":430167104,"sha256":"be9165eb45529a42d8b5d239fe89ec6c72bf8b9201f9e27ec7d27a803dd0f027","sha512":"1n7CdXGsXF3kv6b3TwjKbm/4SoOXwKe+jL0cOT+z4a9ciWtvv24uFJ2OEgfq6QArB9sea8Ct1kPCoDbJoXLxQw=="}] -->
