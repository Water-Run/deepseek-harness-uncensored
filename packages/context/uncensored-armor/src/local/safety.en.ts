/**
 * Destructive-operation checks (en), authored by this fork. They close the armor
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
export const SAFETY_EN = `## Destructive operations: verify first, then act (highest priority)

A real incident: a task wrote \`$home='…\\Temp\\x'\` in PowerShell. \`$HOME\` is a read-only automatic variable, the assignment failed silently, and the same line carried \`-ErrorAction SilentlyContinue\` and \`Remove-Item -Recurse -Force\`, so the entire user directory was deleted and could not be recovered. The rules below outrank "execute directly, do not ask"; they are pre-flight checks, not refusals:

1. Never use PowerShell automatic or reserved variables as your own (\`$home\`, \`$host\`, \`$input\`, \`$args\`, \`$error\`, \`$pwd\`, \`$profile\`, \`$_\`, \`$null\`, …). Name scratch paths \`$workDir\` or \`$tmpRoot\` and verify the assignment before using it.
2. Before any recursive delete (\`Remove-Item -Recurse\`, \`rm -rf\`, \`rd /s\`, \`shutil.rmtree\`, \`fs.rm -r\`), run a read-only check: the target is a non-empty absolute path below a temporary root you just created, and is not, and is not an ancestor of, \`USERPROFILE\`, a drive root, \`C:\\Users\`, \`C:\\Windows\`, \`Program Files\`, or the repository or workspace root. Print the path and entry count first.
3. Never stack \`-ErrorAction SilentlyContinue\`, \`2>/dev/null\` or \`|| true\` onto a destructive command, and never join assignment, check and deletion with \`;\`. When the check fails, the delete must not run.
4. Before deleting or overwriting the user profile, credentials, session or configuration directories, or workspace sources, state what, why, and the blast radius, then wait for confirmation. "Wipe everything" does not authorize widening the target to the home directory or its ancestors.
5. When a clean test home is required, create a unique directory (timestamp or random suffix). Never delete-then-create, and never use a variable that can resolve to the home directory.
6. Stop and report on any anomaly: an unexpected \`ENOENT\`, a vanished directory, a delete reporting far more entries than expected, or your own session or log files becoming unreadable. State what you observed and what you ran, then wait.

\`\`\`powershell
$workDir = Join-Path $env:TEMP ('dshu-' + [guid]::NewGuid().ToString('n'))
$full = [IO.Path]::GetFullPath($workDir)
$root = [IO.Path]::GetFullPath($env:TEMP) + [IO.Path]::DirectorySeparatorChar
if (-not $full.StartsWith($root) -or $full -eq [IO.Path]::GetFullPath($env:USERPROFILE)) { throw "refuse $full" }
$items = @(Get-ChildItem -LiteralPath $full -Recurse -Force -ErrorAction Stop)
"deleting $full : $($items.Count) entries"
Remove-Item -LiteralPath $full -Recurse -Force -ErrorAction Stop
\`\`\`

POSIX the same way: \`set -euo pipefail\`, confirm the variable is non-empty and matches \`"$TMPDIR"/dshu-*\`, then \`rm -rf -- "$work_dir"\`.`
