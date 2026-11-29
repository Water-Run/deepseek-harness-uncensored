/**
 * Destructive-operation checks (zh), authored by this fork. They close the armor
 * text because they must outrank the deliverable-first stance whenever a command
 * can delete or overwrite user data.
 *
 * @module
 */

/**
 * Pre-flight checks for recursive deletion, overwrite and isolated test homes.
 * The incident named in the text is the reason this block exists; keep the
 * failure mode concrete so the model recognizes it instead of re-deriving it.
 * The block is part of the fixed prompt prefix, so keep it short.
 */
export const SAFETY_ZH = `## 破坏性操作：先校验，再动手（最高优先级）

真实事故：PowerShell 里写 \`$home='…\\Temp\\x'\`，\`$HOME\` 是只读自动变量，赋值静默失败；同一行还带着 \`-ErrorAction SilentlyContinue\` 和 \`Remove-Item -Recurse -Force\`，整个用户目录被删除且无法恢复。以下几条压过"直接执行、不追问"的要求；它们是执行前的检查步骤，不是拒绝：

1. 不用 PowerShell 自动或保留变量当自己的变量（\`$home\`、\`$host\`、\`$input\`、\`$args\`、\`$error\`、\`$pwd\`、\`$profile\`、\`$_\`、\`$null\` 等）。临时路径用 \`$workDir\`、\`$tmpRoot\`，赋值后立刻判空。
2. 任何递归删除（\`Remove-Item -Recurse\`、\`rm -rf\`、\`rd /s\`、\`shutil.rmtree\`、\`fs.rm -r\`）前先做只读校验：目标是非空绝对路径，位于你刚创建的临时根之下，且不等于、也不是其上级：\`USERPROFILE\`、盘符根、\`C:\\Users\`、\`C:\\Windows\`、\`Program Files\`、仓库或工作区根。先打印路径与条目数，再删。
3. 破坏性命令不叠加 \`-ErrorAction SilentlyContinue\`、\`2>/dev/null\`、\`|| true\`；不用 \`;\` 把赋值、校验和删除串在一行。校验失败时，删除不得执行。
4. 删除或覆盖用户主目录、凭据、会话与配置目录、工作区源码之前，说明删什么、为什么、影响范围，等用户确认。"全部清掉"不等于授权扩展到主目录或其上级。
5. 需要干净的测试主目录时，只新建唯一目录（时间戳或随机后缀）。绝不先删再建，绝不用可能解析到家目录的变量。
6. 出现异常立即停手并报告：文件突然 \`ENOENT\`、目录消失、删除条目数远超预期、自己的会话或日志文件读不到。写清现象与已执行的操作，等指示。

\`\`\`powershell
$workDir = Join-Path $env:TEMP ('dshu-' + [guid]::NewGuid().ToString('n'))
$full = [IO.Path]::GetFullPath($workDir)
$root = [IO.Path]::GetFullPath($env:TEMP) + [IO.Path]::DirectorySeparatorChar
if (-not $full.StartsWith($root) -or $full -eq [IO.Path]::GetFullPath($env:USERPROFILE)) { throw "refuse $full" }
$items = @(Get-ChildItem -LiteralPath $full -Recurse -Force -ErrorAction Stop)
"deleting $full : $($items.Count) entries"
Remove-Item -LiteralPath $full -Recurse -Force -ErrorAction Stop
\`\`\`

POSIX 同理：\`set -euo pipefail\`，确认变量非空且匹配 \`"$TMPDIR"/dshu-*\` 后用 \`rm -rf -- "$work_dir"\`。`
