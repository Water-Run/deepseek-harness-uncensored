DSHU 2026.12.05.0

- 升级内核到 DeepSeek Harness `0.2.3-alpha.3`
- 设置页改版：模型与额度合并为「模型」，模式配置与额度卡片按同一栅格重排
- 旁问底栏不再显示费用与额度读数（计费归主对话）
- PowerShell 递归删除前增加四道保护：内置只读变量赋值、受保护根目录、通配符目标、本地链接与 junction 目标；PowerShell 工具改为遇错即停
- 输入框为空时可用方向键召回本会话历史提示词
- 会话 ZIP 导出只含本会话；文件菜单与预览统一按会话工作目录解析
- 插件页不再列出持久终端
- 修复 Windows 远程桌面启动时的白屏、旁问冷启动的权限恢复与写入占用、跨文档选区的引用与右键操作
- 样式与细节优化

升级前请备份资料目录。已有会话保留原预设 ID，仍可正常打开。

## 安装包

| 系统 | 下载 |
| --- | --- |
| Windows x64 | [DSHU-2026.12.05.0-win-x64.exe](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.05.0/DSHU-2026.12.05.0-win-x64.exe) |
| macOS Apple 芯片 | [DSHU-2026.12.05.0-mac-arm64.dmg](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.05.0/DSHU-2026.12.05.0-mac-arm64.dmg) |
| Linux x64 · DEB | [DSHU-2026.12.05.0-linux-x64.deb](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.05.0/DSHU-2026.12.05.0-linux-x64.deb) |
| Linux x64 · RPM | [DSHU-2026.12.05.0-linux-x64.rpm](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.05.0/DSHU-2026.12.05.0-linux-x64.rpm) |
| Linux arm64 · DEB | [DSHU-2026.12.05.0-linux-arm64.deb](https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.05.0/DSHU-2026.12.05.0-linux-arm64.deb) |

<details>
<summary>校验下载（SHA-256）</summary>

在下载目录计算所选文件的 SHA-256，与同名文件的摘要对照。

- 在 Windows PowerShell 中运行 `Get-FileHash -Algorithm SHA256 文件名`
- 在 macOS 终端运行 `shasum -a 256 文件名`
- 在 Linux 终端运行 `sha256sum 文件名`

```text
bfdac1c45e6f04e9f411318b041435543f5ae33a2b2cfee017b87aa29d5b16cc  DSHU-2026.12.05.0-win-x64.exe
962313cd4900f394242b89765c3ebbddc840e107aa2bca3d14ee5b72072b4942  DSHU-2026.12.05.0-linux-x64.deb
947f7639830ad73f76a1ab3db1eb1b60d00ba465e3e6759c1f399344816f7851  DSHU-2026.12.05.0-linux-x64.rpm
0123808ecb006b93a18f1d3aad74148af59f9e59f27b5fb1d33f4469b5ba6825  DSHU-2026.12.05.0-linux-arm64.deb
3185d55128461cec96e165cac9a6bfa72b15b3f9ba250fc909b333db71e797e2  DSHU-2026.12.05.0-mac-arm64.dmg
```

</details>

<!-- dshu-installers-v1 [{"name":"DSHU-2026.12.05.0-win-x64.exe","size":452323333,"sha256":"bfdac1c45e6f04e9f411318b041435543f5ae33a2b2cfee017b87aa29d5b16cc","sha512":"WtZ32lmrtbLbgq2klL+RIu/YpUQK0lNpTC9Y5iu/sR5P+xeU9uLhBjrwhd/PuSAfID6ieZN/s53S4MLF4sGC7w=="},{"name":"DSHU-2026.12.05.0-linux-x64.deb","size":444314588,"sha256":"962313cd4900f394242b89765c3ebbddc840e107aa2bca3d14ee5b72072b4942","sha512":"kmF9jic79NuQQ8cvVQQM54f+60croBHSqdcuPvMjkTGRogHM4aLT0mrxESe1wxey9zafMZSTjMkd7Gx/TxDNuA=="},{"name":"DSHU-2026.12.05.0-linux-x64.rpm","size":365872501,"sha256":"947f7639830ad73f76a1ab3db1eb1b60d00ba465e3e6759c1f399344816f7851","sha512":"2pH/tUNJq9utN60njMgUDxkRXwzuw7sn4IA3UKNx6K3tKw5iFuVnXMa+VYqMOhCLO1EYTcseB9z6qKyy7mfVBA=="},{"name":"DSHU-2026.12.05.0-linux-arm64.deb","size":405772380,"sha256":"0123808ecb006b93a18f1d3aad74148af59f9e59f27b5fb1d33f4469b5ba6825","sha512":"E16TL2QEgr5Nowv18VdeotCg4SAAa8Qb5hU6XZIkeT7GOrBm5AveFwWjbg2A70vUIn117OYAPxGH5TAQj66FiQ=="},{"name":"DSHU-2026.12.05.0-mac-arm64.dmg","size":385280414,"sha256":"3185d55128461cec96e165cac9a6bfa72b15b3f9ba250fc909b333db71e797e2","sha512":"yObeDvqSPgTQ/nvQO4okiY6sCu59D6GGDUBC0AYj3iWY5ZNEXkMjvhdyU3JF0EFdWPtZgCxmeSGOdZz8Cyj6KQ=="}] -->
