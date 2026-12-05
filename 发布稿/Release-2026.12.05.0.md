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

| 系统 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| Windows x64 | `deepseek-harness-uncensored-2026.12.05.0-win-x64-unsigned.exe` | 452,323,333 | `bfdac1c45e6f04e9f411318b041435543f5ae33a2b2cfee017b87aa29d5b16cc` |
| Linux x64（DEB） | `deepseek-harness-uncensored-2026.12.05.0-linux-amd64-unsigned.deb` | 444,329,944 | `5a039047228d4e5ce3e9594918d73392971a11a8828887c80caa584dbd3f722b` |
| Linux x64（RPM） | `deepseek-harness-uncensored-2026.12.05.0-linux-x86_64-unsigned.rpm` | 365,859,517 | `469808dba67d07b130352981d41836f063369001b3003f58ae2073cb31651335` |
| Linux x64（tar.gz） | `deepseek-harness-uncensored-2026.12.05.0-linux-x64-unsigned.tar.gz` | 552,292,429 | `b7b349ec533ab759d21eaaa7facaf8832d1730bc7e765e6a846715caaf4f995c` |
| Linux arm64（DEB） | `deepseek-harness-uncensored-2026.12.05.0-linux-arm64-unsigned.deb` | 405,766,172 | `8465bddedc05fc7ad0fe13dd87ee92bebb3035b4ce8dcb7caf8aa98c5cad49f3` |
| Linux arm64（tar.gz） | `deepseek-harness-uncensored-2026.12.05.0-linux-arm64-unsigned.tar.gz` | 528,790,985 | `08d09e0a4cb48ca31bf227ce87d73cdff57a962e4093c17f085423649a99ed90` |
| macOS arm64（DMG） | `deepseek-harness-uncensored-2026.12.05.0-mac-arm64-unsigned.dmg` | 385,301,498 | `5143e2c539d3b362eacae9d20b058af736616a6c402cb9561b1116934817076c` |
| macOS arm64（ZIP） | `deepseek-harness-uncensored-2026.12.05.0-mac-arm64-unsigned.zip` | 507,322,994 | `2fdeef2aa9fc00c0c67b5814d30e6e2f5ce219f177c1f64cd70a8f85a19cb13b` |

全部安装包未签名。Windows 包在 Windows Sandbox 内完成安装与启动验收；Linux 与 macOS 包在各自平台完成打包运行时烟测（四模式可选、Office 技能与转换通过）。应用内更新使用同一 Release 的 `latest*.yml`。
