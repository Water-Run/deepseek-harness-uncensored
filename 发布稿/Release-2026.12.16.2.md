DSHU 2026.12.16.2

- 同步 dsh-purge Community `1.8.8`，优化对项目文档和示例指令的区分。
- 内置 REA 升级至 `7.1.0`。
- 修复 Linux 安装后普通用户无法启动、桌面图标缺失及 RPM 升级后命令失效的问题（#56、#58）。
- 修复会话历史预览被左侧工作区遮挡的问题（#59）。
- Windows 安装器和首次展示页面优化。

## 安装包

| 系统 | 下载 |
| --- | --- |
| Windows x64 | [DSHU-2026.12.16.2-win-x64.exe](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.16.2/DSHU-2026.12.16.2-win-x64.exe) |
| macOS Apple 芯片 | [DSHU-2026.12.16.2-mac-arm64.dmg](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.16.2/DSHU-2026.12.16.2-mac-arm64.dmg) |
| Linux x64 · DEB | [DSHU-2026.12.16.2-linux-x64.deb](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.16.2/DSHU-2026.12.16.2-linux-x64.deb) |
| Linux x64 · RPM | [DSHU-2026.12.16.2-linux-x64.rpm](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.16.2/DSHU-2026.12.16.2-linux-x64.rpm) |
| Linux arm64 · DEB | [DSHU-2026.12.16.2-linux-arm64.deb](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.16.2/DSHU-2026.12.16.2-linux-arm64.deb) |

<details>
<summary>校验下载（SHA-256）</summary>

在下载目录计算所选文件的 SHA-256，与同名文件的摘要对照。

- 在 Windows PowerShell 中运行 `Get-FileHash -Algorithm SHA256 文件名`
- 在 macOS 终端运行 `shasum -a 256 文件名`
- 在 Linux 终端运行 `sha256sum 文件名`

```text
7d947f15c0dbfc2adb1b0e93eb0e447d924a2de3115a4dab38cddd372c67d032  DSHU-2026.12.16.2-win-x64.exe
33ea27fed973a1a822e61d9618bf916b92a10f7cabbc6b7a6995899bef7b42fe  DSHU-2026.12.16.2-mac-arm64.dmg
0bdef1c02188e39dd3ea70017fb25bdbe1b305889fe6f23f11b8532151858188  DSHU-2026.12.16.2-linux-x64.deb
3a1b572121e4ffe6e0029c8b44b78096ff42150ca480842e1d0f202abc56ef9f  DSHU-2026.12.16.2-linux-x64.rpm
1256a23e4ace70ab93807097cc1c381605b02222423544a3f7c1fc10c6c8bf38  DSHU-2026.12.16.2-linux-arm64.deb
```

</details>

<!-- dshu-installers-v1 [{"name":"DSHU-2026.12.16.2-win-x64.exe","size":510652775,"sha256":"7d947f15c0dbfc2adb1b0e93eb0e447d924a2de3115a4dab38cddd372c67d032","sha512":"52ZaOhqclwXk5s1mwHiMdWRW9inm53CI/vhPVbU3He1T/YXLv9bZVE3YIn62b93L3iCnuNh/jvk+DN7q9YqiCA=="},{"name":"DSHU-2026.12.16.2-mac-arm64.dmg","size":437735037,"sha256":"33ea27fed973a1a822e61d9618bf916b92a10f7cabbc6b7a6995899bef7b42fe","sha512":"GcJoIQQDq0b/mbYNVvWwhI2CVdhNjdXT/I6yiNFbMoWTnExOuPzVTd/nA33N91JSixbkL1iq09Ic54JszBxTsA=="},{"name":"DSHU-2026.12.16.2-linux-x64.deb","size":500726664,"sha256":"0bdef1c02188e39dd3ea70017fb25bdbe1b305889fe6f23f11b8532151858188","sha512":"F39N7lA5t4rppF85e3e5tVmpZwn2p1ZLcwqDsE6I/N3td/TIUA1MSOsB7Mp0RMEiZRT4p8cXHOSvoAvv6JWp6w=="},{"name":"DSHU-2026.12.16.2-linux-x64.rpm","size":422599713,"sha256":"3a1b572121e4ffe6e0029c8b44b78096ff42150ca480842e1d0f202abc56ef9f","sha512":"lR+kFXueGQRIrwvwcIg44pMKRH6eZU3gVL39RTezhwsfdLAZe7FmJ2oBYZiolWQkg3NhF583i0acpUfEwf1SQQ=="},{"name":"DSHU-2026.12.16.2-linux-arm64.deb","size":461438764,"sha256":"1256a23e4ace70ab93807097cc1c381605b02222423544a3f7c1fc10c6c8bf38","sha512":"0/v4qljXBhw4s204SqBFpb9pmDJe6DVs9ARxDuT+7Sd3HN7KRhsS1FKLZtLpxiqUdCRxTh2YcP/tl7PDkwRnvg=="}] -->
