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
| Windows x64 | DSHU-2026.12.05.0-win-x64.exe | 452,323,333 | `bfdac1c45e6f04e9f411318b041435543f5ae33a2b2cfee017b87aa29d5b16cc` |
| macOS arm64 | DSHU-2026.12.05.0-mac-arm64.dmg | 385,301,498 | `5143e2c539d3b362eacae9d20b058af736616a6c402cb9561b1116934817076c` |
| macOS arm64（更新包） | DSHU-2026.12.05.0-mac-arm64.zip | 507,322,994 | `2fdeef2aa9fc00c0c67b5814d30e6e2f5ce219f177c1f64cd70a8f85a19cb13b` |
| Linux x64 | DSHU-2026.12.05.0-linux-x64.deb | 444,329,944 | `5a039047228d4e5ce3e9594918d73392971a11a8828887c80caa584dbd3f722b` |
| Linux x64 | DSHU-2026.12.05.0-linux-x64.rpm | 365,859,517 | `469808dba67d07b130352981d41836f063369001b3003f58ae2073cb31651335` |
| Linux arm64 | DSHU-2026.12.05.0-linux-arm64.deb | 405,766,172 | `8465bddedc05fc7ad0fe13dd87ee92bebb3035b4ce8dcb7caf8aa98c5cad49f3` |

全部安装包来自同一提交 `cbabcb044c`，均未签名。应用内更新使用同一 Release 的 `latest.yml`、`latest-mac.yml`、`latest-linux.yml`、`latest-linux-arm64.yml`；更新器按 `<版本>-<平台>-<架构>` 选包，资产名与说明里的校验表必须一致。

<details>
<summary>全部 SHA-256</summary>

```text
bfdac1c45e6f04e9f411318b041435543f5ae33a2b2cfee017b87aa29d5b16cc  DSHU-2026.12.05.0-win-x64.exe
9e387eeea47942fb657a60d6171768b27436b011df7467a183a97a7b823964d3  DSHU-2026.12.05.0-win-x64.exe.blockmap
825914ee6f33dea7048983bcaa809d7cf0ffe97c06a78b6a89df760de5f4c043  latest.yml
5143e2c539d3b362eacae9d20b058af736616a6c402cb9561b1116934817076c  DSHU-2026.12.05.0-mac-arm64.dmg
2fdeef2aa9fc00c0c67b5814d30e6e2f5ce219f177c1f64cd70a8f85a19cb13b  DSHU-2026.12.05.0-mac-arm64.zip
e3253e25b1b6a9bf2f7c79df0fab792cb820e32db710904e8d0c82d17f0d1dac  DSHU-2026.12.05.0-mac-arm64.zip.blockmap
594f5fb601f8f8842010b40bbb3871af80e870ec4ebde34a2a9d464dbcc85cc0  latest-mac.yml
5a039047228d4e5ce3e9594918d73392971a11a8828887c80caa584dbd3f722b  DSHU-2026.12.05.0-linux-x64.deb
469808dba67d07b130352981d41836f063369001b3003f58ae2073cb31651335  DSHU-2026.12.05.0-linux-x64.rpm
4e58cde2b05c515881ac184401294960621eb7d0efa83129faa1f558fd668b00  latest-linux.yml
8465bddedc05fc7ad0fe13dd87ee92bebb3035b4ce8dcb7caf8aa98c5cad49f3  DSHU-2026.12.05.0-linux-arm64.deb
e3ff6616cf18fb8053069a519bc0d8ede57d462b2d0648783141204326eb3c14  latest-linux-arm64.yml
```

</details>
