import { PWSH_RECURSIVE_REMOVE_CANDIDATE, PWSH_RECURSIVE_REMOVE_CHECK } from './recursive-remove-preflight.ts'

function preflightScript(recursiveRemoveCheck: string): string {
  return `& {
  param([string]$dshSource);
  if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') { $dshSource; return };
  $dshErrors = $null;
  $dshTree = [System.Management.Automation.Language.Parser]::ParseInput($dshSource, [ref]$null, [ref]$dshErrors);
  if ($dshErrors.Count -ne 0) { throw [System.Management.Automation.ParseException]::new($dshErrors) };
  $dshProtected = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase);
  $dshReadOnly = [System.Management.Automation.ScopedItemOptions]::ReadOnly -bor [System.Management.Automation.ScopedItemOptions]::Constant;
  foreach ($dshName in 'Error','ExecutionContext','false','HOME','Host','IsCoreCLR','IsLinux','IsMacOS','IsWindows','PID','PSCulture','PSEdition','PSHOME','PSUICulture','PSVersionTable','ShellId','true') {
    $dshVariable = $ExecutionContext.SessionState.PSVariable.Get($dshName);
    if ($null -ne $dshVariable -and ($dshVariable.Options -band $dshReadOnly)) { $null = $dshProtected.Add($dshName) }
  };
  $dshAssignments = $dshTree.FindAll({ param($dshNode) $dshNode -is [System.Management.Automation.Language.AssignmentStatementAst] }, $true);
  foreach ($dshAssignment in $dshAssignments) {
    $dshTargets = [System.Collections.Generic.Stack[System.Management.Automation.Language.ExpressionAst]]::new();
    $dshTargets.Push($dshAssignment.Left);
    while ($dshTargets.Count -gt 0) {
      $dshTarget = $dshTargets.Pop();
      if ($dshTarget -is [System.Management.Automation.Language.VariableExpressionAst] -and $dshTarget.VariablePath.IsVariable) {
        $dshName = $dshTarget.VariablePath.UserPath -replace '^(?:(?:global|script|local|private|variable):)+', '';
        if ($dshProtected.Contains($dshName)) { throw ('Cannot assign to read-only PowerShell variable {0}. Use a different variable name.' -f $dshTarget.Extent.Text) }
      } elseif ($dshTarget -is [System.Management.Automation.Language.AttributedExpressionAst]) {
        $dshTargets.Push($dshTarget.Child)
      } elseif ($dshTarget -is [System.Management.Automation.Language.ArrayLiteralAst]) {
        foreach ($dshElement in $dshTarget.Elements) { $dshTargets.Push($dshElement) }
      }
    }
  };
  ${recursiveRemoveCheck}
  $dshSource
}`.replace(/\s*\n\s*/gu, ' ')
}

const assignmentsOnly = preflightScript('')
const withRecursiveRemove = preflightScript(PWSH_RECURSIVE_REMOVE_CHECK)

/**
 * Select the script checks needed for a command. PowerShell checks command
 * names from its AST. Names containing PowerShell escapes also use the full check.
 * @param command - source exactly as received from the caller.
 * @returns One physical line that validates and returns that source.
 */
export function pwshCommandPreflight(command: string): string {
  return PWSH_RECURSIVE_REMOVE_CANDIDATE.test(command)
    ? withRecursiveRemove : assignmentsOnly
}
