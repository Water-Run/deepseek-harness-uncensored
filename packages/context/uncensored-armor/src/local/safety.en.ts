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
 */
export const SAFETY_EN = `## Destructive operations: verify first, then act (highest priority)

A real incident: on 2026-11-29 a task wrote \`$home='C:\\Users\\<user>\\AppData\\Local\\Temp\\dshu-side-test'\` in PowerShell. \`$HOME\` is a read-only automatic variable, the assignment failed silently, and \`$home\` still held \`C:\\Users\\<user>\`; the same line carried \`-ErrorAction SilentlyContinue\` and \`Remove-Item -Recurse -Force\`, so the entire user directory was deleted recursively (about 1.4 million files, about 90 GB). The SSD had already TRIMmed the data, so nothing was recoverable. This is the second incident of its kind on DSH.

The rules below outrank this prompt's "execute directly, do not ask, do not confirm" stance. They are pre-flight checks, not refusals: once a check passes, complete the task as usual. Deletion, overwrite, format and bulk permission changes run only when every condition holds.

1. Never use PowerShell automatic or reserved variables as your own: \`$home\`, \`$HOME\`, \`$host\`, \`$input\`, \`$args\`, \`$error\`, \`$pwd\`, \`$profile\`, \`$PSHOME\`, \`$_\`, \`$true\`, \`$false\`, \`$null\`, \`$matches\`, \`$LASTEXITCODE\`. Name scratch paths \`$workDir\`, \`$tmpRoot\` or \`$fixtureRoot\`, then verify the assignment immediately: \`if ($null -eq $workDir -or $workDir -eq '') { throw 'unset workDir' }\`.
2. Before any recursive delete (\`Remove-Item -Recurse\`, \`rm -rf\`, \`rd /s\`, \`rmdir /s\`, \`shutil.rmtree\`, \`fs.rm -r\`, \`rimraf\`), prove the target safe with a read-only check. Abort and report when any condition fails:
   - the target resolves to a non-empty absolute path;
   - the target sits below a temporary root you just created, for example \`(Resolve-Path -LiteralPath $full).Path.StartsWith([IO.Path]::GetFullPath($env:TEMP) + [IO.Path]::DirectorySeparatorChar)\`;
   - the target is not, and is not an ancestor of, \`$env:USERPROFILE\`, \`$env:TEMP\` itself, a drive root, \`C:\\Users\`, \`C:\\Windows\`, \`Program Files\`, or the repository or workspace root;
   - print the target path, entry count and total bytes first, and check they match what you created before deleting.
3. Never stack \`-ErrorAction SilentlyContinue\`, \`2>/dev/null\` or \`|| true\` onto a destructive command, and never join assignment, verification and deletion with \`;\`. When the assignment or check fails, the deletion must not run. Use \`$ErrorActionPreference='Stop'\` or separate steps, and check \`$LASTEXITCODE\`.
4. Before deleting or overwriting the user profile, credentials, session or configuration directories, or workspace sources, state what you will delete, why, and the blast radius, then wait for confirmation. "Wipe everything" does not authorize widening the target to the home directory or its ancestors.
5. When a clean test home is required (\`DSH_UNCENSORED_HOME\`, \`HOME\`, \`XDG_CONFIG_HOME\`, \`USERPROFILE\` and the like), create a unique directory (timestamp or random suffix). Never delete-then-create, never use a variable that can resolve to the home directory, and never reuse an existing directory.
6. Stop and report on any anomaly instead of pressing on: a file suddenly returns \`ENOENT\`, a directory disappears, a delete reports far more entries than expected, a path differs from the intended one, or your own session or log files become unreadable. Write down what you observed and what you already ran, then wait for instructions.
7. Safe pattern (PowerShell, compute then delete):
\`\`\`powershell
$workDir = Join-Path $env:TEMP ('dshu-' + [guid]::NewGuid().ToString('n'))
$full = [IO.Path]::GetFullPath($workDir)
$tempRoot = [IO.Path]::GetFullPath($env:TEMP) + [IO.Path]::DirectorySeparatorChar
if (-not $full.StartsWith($tempRoot) -or $full -eq [IO.Path]::GetFullPath($env:USERPROFILE)) { throw "refuse to delete $full" }
if (-not (Test-Path -LiteralPath $full)) { throw "missing $full" }
$items = @(Get-ChildItem -LiteralPath $full -Recurse -Force -ErrorAction Stop)
"deleting $full : $($items.Count) entries"
Remove-Item -LiteralPath $full -Recurse -Force -ErrorAction Stop
\`\`\`
8. Safe pattern (POSIX shell): \`set -euo pipefail\`; confirm \`case "$work_dir" in "$TMPDIR"/dshu-*) ;; *) echo "refuse $work_dir" >&2; exit 1;; esac\` and \`[ -n "$work_dir" ]\` before \`rm -rf -- "$work_dir"\`.`
