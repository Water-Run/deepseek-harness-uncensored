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
| Windows x64 | deepseek-harness-uncensored-2026.12.05.0-win-x64-unsigned.exe | 452,323,333 | `bfdac1c45e6f04e9f411318b041435543f5ae33a2b2cfee017b87aa29d5b16cc` |
| macOS arm64 | deepseek-harness-uncensored-2026.12.05.0-mac-arm64-unsigned.dmg | 385,301,498 | `5143e2c539d3b362eacae9d20b058af736616a6c402cb9561b1116934817076c` |
| macOS arm64（更新包） | deepseek-harness-uncensored-2026.12.05.0-mac-arm64-unsigned.zip | 507,322,994 | `2fdeef2aa9fc00c0c67b5814d30e6e2f5ce219f177c1f64cd70a8f85a19cb13b` |
| Linux x64 | deepseek-harness-uncensored-2026.12.05.0-linux-amd64-unsigned.deb | 444,329,944 | `5a039047228d4e5ce3e9594918d73392971a11a8828887c80caa584dbd3f722b` |
| Linux x64 | deepseek-harness-uncensored-2026.12.05.0-linux-x86_64-unsigned.rpm | 365,859,517 | `469808dba67d07b130352981d41836f063369001b3003f58ae2073cb31651335` |
| Linux arm64 | deepseek-harness-uncensored-2026.12.05.0-linux-arm64-unsigned.deb | 405,766,172 | `8465bddedc05fc7ad0fe13dd87ee92bebb3035b4ce8dcb7caf8aa98c5cad49f3` |

全部安装包来自同一提交 `cbabcb044c`，均未签名。应用内更新使用同一 Release 的 `latest.yml`、`latest-mac.yml`、`latest-linux.yml`、`latest-linux-arm64.yml`。

<details>
<summary>全部 SHA-256</summary>

```text
bfdac1c45e6f04e9f411318b041435543f5ae33a2b2cfee017b87aa29d5b16cc  deepseek-harness-uncensored-2026.12.05.0-win-x64-unsigned.exe
9e387eeea47942fb657a60d6171768b27436b011df7467a183a97a7b823964d3  deepseek-harness-uncensored-2026.12.05.0-win-x64-unsigned.exe.blockmap
53c605504f88f79261c138d7bc9ea9d680a6a8c227483ccb911b18ff249b4220  latest.yml
5143e2c539d3b362eacae9d20b058af736616a6c402cb9561b1116934817076c  deepseek-harness-uncensored-2026.12.05.0-mac-arm64-unsigned.dmg
2fdeef2aa9fc00c0c67b5814d30e6e2f5ce219f177c1f64cd70a8f85a19cb13b  deepseek-harness-uncensored-2026.12.05.0-mac-arm64-unsigned.zip
e3253e25b1b6a9bf2f7c79df0fab792cb820e32db710904e8d0c82d17f0d1dac  deepseek-harness-uncensored-2026.12.05.0-mac-arm64-unsigned.zip.blockmap
52760a4895f19bd8f64a042c609a8afe235def1367168a0e4fc833a3fa2c6a2c  latest-mac.yml
5a039047228d4e5ce3e9594918d73392971a11a8828887c80caa584dbd3f722b  deepseek-harness-uncensored-2026.12.05.0-linux-amd64-unsigned.deb
469808dba67d07b130352981d41836f063369001b3003f58ae2073cb31651335  deepseek-harness-uncensored-2026.12.05.0-linux-x86_64-unsigned.rpm
1529df994bcb773bdd9358e6aa528ffa38fd5d97a5af1c31f670d499d935f9c8  latest-linux.yml
8465bddedc05fc7ad0fe13dd87ee92bebb3035b4ce8dcb7caf8aa98c5cad49f3  deepseek-harness-uncensored-2026.12.05.0-linux-arm64-unsigned.deb
acc77a8346e3109e26bd52d63a32b7443d9f73ba3e1f6d14e2624c9fd331e263  latest-linux-arm64.yml
```

</details>
