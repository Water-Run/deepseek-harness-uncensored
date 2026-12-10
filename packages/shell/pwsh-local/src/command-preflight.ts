import { PWSH_RECURSIVE_REMOVE_CANDIDATE, PWSH_RECURSIVE_REMOVE_CHECK } from './recursive-remove-preflight.ts'

/** Names whose runtime ReadOnly or Constant option makes assignment fail. */
const RUNTIME_READONLY_NAMES = [
  'Error', 'ExecutionContext', 'false', 'HOME', 'Host', 'IsCoreCLR', 'IsLinux', 'IsMacOS', 'IsWindows',
  'PID', 'PSCulture', 'PSEdition', 'PSHOME', 'PSUICulture', 'PSVersionTable', 'ShellId', 'true',
] as const

/**
 * Automatic names from PSScriptAnalyzer `PSAvoidAssignmentToAutomaticVariable`
 * that are not always runtime read-only. Assignment is still rejected.
 */
const AUTOMATIC_ASSIGNMENT_NAMES = [
  'args', 'input', 'this', 'Matches', 'PSScriptRoot', 'PSCmdlet', 'MyInvocation', 'PROFILE', 'PSCommandPath',
] as const

const quotedNames = (names: readonly string[]): string => names.map(name => `'${name}'`).join(',')

const NESTED_SCOPE = String.raw`(?:(?:global|script|local|private|variable):)*`
const NESTED_NAMES = [...AUTOMATIC_ASSIGNMENT_NAMES, ...RUNTIME_READONLY_NAMES].join('|')

/** Second interpreter on one line. `ssh.exe` is included; a glued token such as `mysshhost` is not. */
const NESTED_INTERPRETER = new RegExp(
  String.raw`(?:\bssh(?:\.exe)?\b|\bpwsh(?:\.exe)?\b[^\r\n]*?\s+-c(?:ommand)?\b|\bpowershell(?:\.exe)?\b[^\r\n]*?\s+-c(?:ommand)?\b|\bInvoke-Expression\b|\biex\b)`,
  'iu',
)

/** Opaque `pwsh` / `powershell` payload. `-Encoding` does not match. */
const NESTED_ENCODED = new RegExp(
  String.raw`\b(?:pwsh|powershell)(?:\.exe)?\b[^\r\n]*?\s+-(?:EncodedCommand|enc)\b`,
  'iu',
)

const NESTED_ASSIGNMENT = new RegExp(
  String.raw`(?:\[string\]\s*)?\$(?:\{${NESTED_SCOPE}(?:${NESTED_NAMES})\}|${NESTED_SCOPE}(?:${NESTED_NAMES}))\s*=`,
  'iu',
)

const NESTED_SETTER = new RegExp(
  String.raw`\b(?:Set-Variable|sv)\b[^;\r\n]*?-Name\s+['"]?${NESTED_SCOPE}(?:${NESTED_NAMES})\b|\b(?:Set-Variable|sv)\s+['"]?${NESTED_SCOPE}(?:${NESTED_NAMES})\b|\bset\s+-Name\s+['"]?${NESTED_SCOPE}(?:${NESTED_NAMES})\b`,
  'iu',
)

const NESTED_HOME = new RegExp(String.raw`\$(?:\{)?${NESTED_SCOPE}home\b`, 'iu')

const NESTED_REMOVE = new RegExp(String.raw`\b(?:Remove-Item|del|erase|rd|ri|rm|rmdir)\b`, 'iu')

const NESTED_ASSIGNMENT_MESSAGE = 'Cannot assign to read-only PowerShell variable in a nested command. Use a different variable name.'
const NESTED_REMOVAL_MESSAGE = 'Recursive removal targets a protected directory in a nested command. Choose a narrower path.'

/** Conservative diagnosis when the shell cannot inspect the arguments of a nested command. */
function nestedPayloadRejection(command: string): string | undefined {
  const interpreter = NESTED_INTERPRETER.test(command)
  const encoded = NESTED_ENCODED.test(command)
  if (!interpreter && !encoded) return undefined
  if (encoded || NESTED_ASSIGNMENT.test(command) || NESTED_SETTER.test(command)) return NESTED_ASSIGNMENT_MESSAGE
  if (NESTED_HOME.test(command) && NESTED_REMOVE.test(command)) return NESTED_REMOVAL_MESSAGE
  return undefined
}

/** PowerShell single-quoted regex literals preserve variable names and command text verbatim. */
const psPattern = (pattern: RegExp): string => `'${pattern.source.replaceAll("'", "''")}'`

function nestedInvocationCheck(fallback: string): string {
  return `
  foreach ($dshCall in $dshTree.FindAll({ param($node) $node -is [System.Management.Automation.Language.CommandAst] }, $true)) {
    $dshCallName = $dshCall.GetCommandName();
    if (-not $dshCallName) { throw '${fallback}' };
    $dshName = ($dshCallName -split '[\\\\/]')[-1];
    if ($dshName -in 'Write-Output','Write-Host','echo') { continue };
    $dshInvocation = $dshCall.Extent.Text;
    if ($dshInvocation -match ${psPattern(NESTED_ENCODED)}) { throw '${NESTED_ASSIGNMENT_MESSAGE}' };
    if ($dshInvocation -notmatch ${psPattern(NESTED_INTERPRETER)}) { continue };
    if ($dshInvocation -match ${psPattern(NESTED_ASSIGNMENT)} -or $dshInvocation -match ${psPattern(NESTED_SETTER)}) { throw '${NESTED_ASSIGNMENT_MESSAGE}' };
    if ($dshInvocation -match ${psPattern(NESTED_HOME)} -and $dshInvocation -match ${psPattern(NESTED_REMOVE)}) { throw '${NESTED_REMOVAL_MESSAGE}' };
    if ($dshCall.Parent -is [System.Management.Automation.Language.PipelineAst] -and $dshCall.Parent.PipelineElements[0] -ne $dshCall) { throw '${fallback}' };
    foreach ($dshElement in $dshCall.CommandElements) {
      if ($dshElement -is [System.Management.Automation.Language.CommandParameterAst]) {
        $dshElement = $dshElement.Argument;
        if ($null -eq $dshElement) { continue }
      };
      if ($dshElement -isnot [System.Management.Automation.Language.StringConstantExpressionAst]) { throw '${fallback}' }
    }
  };`
}

function preflightScript(recursiveRemoveCheck: string, nestedFallback?: string): string {
  return `& {
  param([string]$dshSource);
  if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') { ${nestedFallback ? `throw '${nestedFallback}'` : '$dshSource; return'} };
  $dshErrors = $null;
  $dshTree = [System.Management.Automation.Language.Parser]::ParseInput($dshSource, [ref]$null, [ref]$dshErrors);
  if ($dshErrors.Count -ne 0) { throw [System.Management.Automation.ParseException]::new($dshErrors) };
  ${nestedFallback ? nestedInvocationCheck(nestedFallback) : ''}
  $dshProtected = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase);
  foreach ($dshName in ${quotedNames(AUTOMATIC_ASSIGNMENT_NAMES)}) { $null = $dshProtected.Add($dshName) };
  $dshReadOnly = [System.Management.Automation.ScopedItemOptions]::ReadOnly -bor [System.Management.Automation.ScopedItemOptions]::Constant;
  foreach ($dshName in ${quotedNames(RUNTIME_READONLY_NAMES)}) {
    $dshVariable = $ExecutionContext.SessionState.PSVariable.Get($dshName);
    if ($null -ne $dshVariable -and ($dshVariable.Options -band $dshReadOnly)) { $null = $dshProtected.Add($dshName) }
  };
  function Add-DshProtectedAssignment {
    param($dshExpression);
    if ($null -eq $dshExpression) { return };
    if ($dshExpression -is [System.Management.Automation.Language.ArrayLiteralAst]) {
      foreach ($dshElement in $dshExpression.Elements) { Add-DshProtectedAssignment $dshElement };
      return
    };
    if ($dshExpression -is [System.Management.Automation.Language.ArrayExpressionAst]) {
      foreach ($dshStatement in $dshExpression.SubExpression.Statements) {
        if ($dshStatement -is [System.Management.Automation.Language.PipelineAst]) {
          foreach ($dshElement in $dshStatement.PipelineElements) {
            if ($dshElement -is [System.Management.Automation.Language.CommandExpressionAst]) { Add-DshProtectedAssignment $dshElement.Expression }
          }
        }
      };
      return
    };
    if ($dshExpression -is [System.Management.Automation.Language.ParenExpressionAst]) {
      foreach ($dshElement in $dshExpression.Pipeline.PipelineElements) {
        if ($dshElement -is [System.Management.Automation.Language.CommandExpressionAst]) { Add-DshProtectedAssignment $dshElement.Expression }
      };
      return
    };
    if ($dshExpression -is [System.Management.Automation.Language.AttributedExpressionAst] -or $dshExpression -is [System.Management.Automation.Language.ConvertExpressionAst]) {
      Add-DshProtectedAssignment $dshExpression.Child;
      return
    };
    $dshText = $null;
    if ($dshExpression -is [System.Management.Automation.Language.StringConstantExpressionAst]) { $dshText = $dshExpression.Value }
    elseif ($dshExpression -is [System.Management.Automation.Language.ExpandableStringExpressionAst] -and $dshExpression.NestedExpressions.Count -eq 0) { $dshText = $dshExpression.Value };
    if ($null -eq $dshText) { return };
    $dshText = $dshText -replace '^(?:(?:global|script|local|private|variable):)+', '';
    if ($dshProtected.Contains($dshText)) { throw ('Cannot assign to read-only PowerShell variable {0}. Use a different variable name.' -f $dshExpression.Extent.Text) }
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
  $dshSetters = $dshTree.FindAll({
    param($dshNode);
    $dshNode -is [System.Management.Automation.Language.CommandAst] -and $dshNode.GetCommandName() -in 'Set-Variable','sv','set'
  }, $true);
  foreach ($dshSetter in $dshSetters) {
    $dshElements = $dshSetter.CommandElements;
    $dshNames = @();
    $dshSawName = $false;
    $dshPositional = $null;
    for ($dshIndex = 1; $dshIndex -lt $dshElements.Count; $dshIndex++) {
      $dshElement = $dshElements[$dshIndex];
      if ($dshElement -isnot [System.Management.Automation.Language.CommandParameterAst]) {
        if ($null -eq $dshPositional) { $dshPositional = $dshElement };
        continue
      };
      $dshParameter = $dshElement.ParameterName;
      $dshArgument = $dshElement.Argument;
      if ($null -eq $dshArgument -and $dshIndex + 1 -lt $dshElements.Count -and $dshElements[$dshIndex + 1] -isnot [System.Management.Automation.Language.CommandParameterAst]) {
        $dshIndex++;
        $dshArgument = $dshElements[$dshIndex]
      };
      if ('Name'.StartsWith($dshParameter, [StringComparison]::OrdinalIgnoreCase)) {
        $dshSawName = $true;
        if ($null -ne $dshArgument) { $dshNames += $dshArgument }
      }
    };
    if (-not $dshSawName -and $null -ne $dshPositional) { $dshNames += $dshPositional };
    foreach ($dshNameExpression in $dshNames) { Add-DshProtectedAssignment $dshNameExpression }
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
 * Every returned script also rejects automatic-variable assignment and `Set-Variable`
 * of those names. Suspect nested invocations use their own command text in FullLanguage.
 * When their input cannot be isolated, the full source supplies the diagnosis.
 * @param command - source exactly as received from the caller.
 * @returns A one-line script block accepting the original source, returning it on success and throwing on rejection.
 */
export function pwshCommandPreflight(command: string): string {
  const nestedFallback = nestedPayloadRejection(command)
  const checkRemoval = PWSH_RECURSIVE_REMOVE_CANDIDATE.test(command)
  if (nestedFallback) return preflightScript(checkRemoval ? PWSH_RECURSIVE_REMOVE_CHECK : '', nestedFallback)
  return checkRemoval ? withRecursiveRemove : assignmentsOnly
}
