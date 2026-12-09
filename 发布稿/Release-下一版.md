DSHU 下一版草稿（版本号取发版当天 `YYYY.MM.DD.N`，相对 `v2026.12.07.0`）

- 安装器与卸载器界面重做：欢迎页带仓库链接和品牌渐变，发现应用在运行时可以关闭后继续安装，卸载改为确认、进度、完成三页
- PowerShell 递归删除增加三层保护：命令先设置 `$ErrorActionPreference = 'Stop'`，拒绝给自动变量赋值，并只按用户命令拒绝藏在 `ssh`、`pwsh -Command`、`powershell -Command` 或 `Invoke-Expression` 里的赋值和 `$HOME` 删除；`pwsh -EncodedCommand` 与 `-enc` 因载荷无法检查而拒绝
- 安装包将带上尚未进入 `v2026.12.07.0` 的 Daybreak 权限与凭据修复，以及 PR #44 已合入的三批
- 关于页列出 Seep 知识文本的提交，并说明随包的只是参考文本，不含 MCP 服务和分析引擎

升级前请备份资料目录。卸载界面不删除数据；只有命令行 `/DELETE_APP_DATA=1` 会删除数据目录。本版为未签名包，应用内更新不可用，请覆盖安装。
