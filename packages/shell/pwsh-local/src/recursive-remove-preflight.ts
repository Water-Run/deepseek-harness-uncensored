import { PWSH_RECURSIVE_REMOVE_LINKS } from './recursive-remove-links.ts'

const removeItemNames = ['Remove-Item', 'del', 'erase', 'rd', 'ri', 'rm', 'rmdir'] as const
const commandNames = [...removeItemNames, 'Microsoft.PowerShell.Management\\Remove-Item']
  .map(name => `'${name}'`).join(',')

/** Cheap selection of scripts that may need the full recursive-removal check. */
export const PWSH_RECURSIVE_REMOVE_CANDIDATE = new RegExp(`\\b(?:${removeItemNames.join('|')})\\b|` + '`', 'iu')

/** Check statically identifiable targets of recursive Remove-Item calls. */
export const PWSH_RECURSIVE_REMOVE_CHECK = String.raw`
  $dshWindowsPaths = [Environment]::OSVersion.Platform -eq 'Win32NT';
  $dshSeparator = [IO.Path]::DirectorySeparatorChar;
  $dshPathComparison = if ($dshWindowsPaths) { [StringComparison]::OrdinalIgnoreCase } else { [StringComparison]::Ordinal };
  $dshPathComparer = if ($dshWindowsPaths) { [StringComparer]::OrdinalIgnoreCase } else { [StringComparer]::Ordinal };
  function Get-DshPreflightPathText {
    param([string]$dshPath);
    $dshPath = $dshPath -replace '^(?:Microsoft\.PowerShell\.Core\\)?FileSystem::', '';
    if ($dshWindowsPaths) {
      $dshPath = $dshPath -replace '^\\\\\?\\UNC\\', '\\';
      $dshPath = $dshPath -replace '^\\\\\?\\(?=[a-z]:)', '';
      if ($dshPath -notmatch '^(?:[a-z]:[\\/]|[\\/]{2}[^\\/]+[\\/][^\\/]+)') { return }
      $dshPath = $dshPath.Replace('/', $dshSeparator)
    } elseif (-not $dshPath.StartsWith('/')) { return };
    $dshPath
  };
  function Get-DshPreflightAbsolutePath {
    param([string]$dshPath);
    $dshPath = Get-DshPreflightPathText $dshPath;
    if (-not $dshPath) { return };
    try {
      $dshFullPath = [IO.Path]::GetFullPath($dshPath);
      $dshTrimmed = $dshFullPath.TrimEnd($dshSeparator, [IO.Path]::AltDirectorySeparatorChar);
      if ($dshTrimmed) { $dshTrimmed } else { $dshFullPath }
    }
    catch [ArgumentException] { return }
    catch [NotSupportedException] { return }
    catch [IO.PathTooLongException] { return }
  };
  ${PWSH_RECURSIVE_REMOVE_LINKS}
  function Get-DshPreflightRootVariable {
    param([string]$dshPath);
    if ($dshPath -match '^(?:(?:global|script|local|private|variable):)*home$') { return $HOME };
    if ($dshPath -match '^env:(USERPROFILE|APPDATA|LOCALAPPDATA|SystemRoot|WINDIR|ProgramData|ProgramFiles|ProgramFiles\(x86\)|DSH_HOME|DSH_UNCENSORED_HOME)$') {
      [Environment]::GetEnvironmentVariable($Matches[1])
    }
  };
  function Get-DshPreflightTarget {
    param($dshExpression);
    if ($dshExpression -is [System.Management.Automation.Language.ArrayLiteralAst]) {
      foreach ($dshItem in $dshExpression.Elements) { Get-DshPreflightTarget $dshItem };
      return
    };
    if ($dshExpression -is [System.Management.Automation.Language.StringConstantExpressionAst]) {
      $dshExpression.Value;
      return
    };
    if ($dshExpression -is [System.Management.Automation.Language.VariableExpressionAst]) {
      Get-DshPreflightRootVariable $dshExpression.VariablePath.UserPath;
      return
    };
    if ($dshExpression -is [System.Management.Automation.Language.ExpandableStringExpressionAst]) {
      $dshValue = $dshExpression.Value;
      foreach ($dshNested in $dshExpression.NestedExpressions) {
        if ($dshNested -isnot [System.Management.Automation.Language.VariableExpressionAst]) { return };
        $dshRoot = Get-DshPreflightRootVariable $dshNested.VariablePath.UserPath;
        if (-not $dshRoot) { return };
        $dshValue = $dshValue.Replace($dshNested.Extent.Text, $dshRoot)
      };
      $dshValue
    }
  };
  $dshRoots = @($HOME, $env:USERPROFILE, $env:APPDATA, $env:LOCALAPPDATA, $env:SystemRoot, $env:WINDIR, $env:ProgramData, $env:ProgramFiles, [Environment]::GetEnvironmentVariable('ProgramFiles(x86)'), [Environment]::SystemDirectory, $env:DSH_HOME, $env:DSH_UNCENSORED_HOME);
  if ($HOME) { $dshRoots += [IO.Path]::Combine($HOME, '.dsh-uncensored') };
  $dshRoots = @(foreach ($dshRoot in $dshRoots) { if ($dshRoot) { Get-DshPreflightAbsolutePath $dshRoot } });
  $dshRootAliases = @{ Ready = $false; Paths = @() };
  function Get-DshPreflightRootAliases {
    if (-not $dshRootAliases.Ready) {
      $dshRootAliases.Paths = @(foreach ($dshRoot in ($dshRoots | Microsoft.PowerShell.Utility\Select-Object -Unique)) {
        $dshResolvedRoot = Resolve-DshPreflightLinkPath $dshRoot;
        if ($dshResolvedRoot -and -not $dshResolvedRoot.Equals($dshRoot, $dshPathComparison)) { $dshResolvedRoot }
      });
      $dshRootAliases.Ready = $true
    };
    $dshRootAliases.Paths
  };
  function Test-DshPreflightProtectedPath {
    param([string]$dshTarget, [string[]]$dshCandidates);
    if (-not $dshTarget) { return $false };
    $dshDrive = Get-DshPreflightAbsolutePath ([IO.Path]::GetPathRoot($dshTarget + $dshSeparator));
    if ($dshTarget.Equals($dshDrive, $dshPathComparison)) { return $true };
    foreach ($dshRoot in $dshCandidates) {
      if ($dshRoot.Equals($dshTarget, $dshPathComparison) -or $dshRoot.StartsWith($dshTarget + $dshSeparator, $dshPathComparison)) { return $true }
    };
    $false
  };
  $dshWildcardOptions = [System.Management.Automation.WildcardOptions]::CultureInvariant;
  if ($dshWindowsPaths) { $dshWildcardOptions = $dshWildcardOptions -bor [System.Management.Automation.WildcardOptions]::IgnoreCase };
  function Test-DshPreflightWildcardPrefix {
    param([string]$dshPrefix, [System.Management.Automation.WildcardPattern[]]$dshMatchers, [bool]$dshAllContents, [string[]]$dshCandidates);
    if (-not $dshPrefix) { return $false };
    $dshPrefixDir = $dshPrefix.TrimEnd($dshSeparator) + $dshSeparator;
    $dshDrive = Get-DshPreflightAbsolutePath ([IO.Path]::GetPathRoot($dshPrefixDir));
    if ($dshAllContents -and $dshMatchers.Length -eq 1 -and $dshPrefix.Equals($dshDrive, $dshPathComparison)) { return $true };
    foreach ($dshRoot in $dshCandidates) {
      $dshCandidate = $dshRoot;
      while ($dshCandidate) {
        $dshWholeDirectory = $dshCandidate.Equals($dshRoot, $dshPathComparison);
        if ($dshCandidate.Equals($dshPrefix, $dshPathComparison)) {
          if ($dshWholeDirectory -and $dshAllContents -and $dshMatchers.Length -eq 1) { return $true };
          break
        };
        if (-not $dshCandidate.StartsWith($dshPrefixDir, $dshPathComparison)) { break };
        $dshRelative = $dshCandidate.Substring($dshPrefixDir.Length).Split($dshSeparator);
        $dshMatchesRoot = $dshRelative.Length -eq $dshMatchers.Length;
        $dshMatchesContents = $dshWholeDirectory -and $dshAllContents -and $dshRelative.Length + 1 -eq $dshMatchers.Length;
        if ($dshMatchesRoot -or $dshMatchesContents) {
          $dshMatches = $true;
          for ($dshPartIndex = 0; $dshPartIndex -lt $dshRelative.Length; $dshPartIndex++) {
            if (-not $dshMatchers[$dshPartIndex].IsMatch($dshRelative[$dshPartIndex])) { $dshMatches = $false; break }
          };
          if ($dshMatches) { return $true }
        };
        $dshCandidate = Get-DshPreflightAbsolutePath ([IO.Path]::GetDirectoryName($dshCandidate))
      }
    }
    $false
  };
  function Test-DshPreflightWildcardRoot {
    param([string]$dshPattern);
    $dshParts = $dshPattern.TrimEnd($dshSeparator).Split($dshSeparator);
    $dshFirstPattern = 1;
    while ($dshFirstPattern -lt $dshParts.Length -and -not [System.Management.Automation.WildcardPattern]::ContainsWildcardCharacters($dshParts[$dshFirstPattern])) {
      $dshFirstPattern++
    };
    if ($dshFirstPattern -ge $dshParts.Length) { return $false };
    $dshPrefixText = ($dshParts[0..($dshFirstPattern - 1)] -join $dshSeparator) + $dshSeparator;
    $dshPrefix = Get-DshPreflightAbsolutePath ([System.Management.Automation.WildcardPattern]::Unescape($dshPrefixText));
    if (-not $dshPrefix) { return $false };
    $dshPatterns = $dshParts[$dshFirstPattern..($dshParts.Length - 1)];
    if ($dshPatterns -contains '..' -or $dshPatterns -contains '.' -or $dshPatterns -contains '') { return $false };
    try {
      $dshMatchers = @(foreach ($dshPatternPart in $dshPatterns) {
        [System.Management.Automation.WildcardPattern]::new($dshPatternPart, $dshWildcardOptions)
      });
      $dshAllContents = $dshPatterns[-1] -eq '*';
      if (Test-DshPreflightWildcardPrefix $dshPrefix $dshMatchers $dshAllContents $dshRoots) { return $true };
      $dshResolvedPrefix = Resolve-DshPreflightLinkPath $dshPrefix;
      if ($dshResolvedPrefix -and $dshResolvedPrefix.Equals($dshPrefix, $dshPathComparison)) { $dshResolvedPrefix = $null };
      if (Test-DshPreflightWildcardPrefix $dshResolvedPrefix $dshMatchers $dshAllContents $dshRoots) { return $true };
      $dshAliases = @(Get-DshPreflightRootAliases);
      return $dshAliases.Length -gt 0 -and (
        (Test-DshPreflightWildcardPrefix $dshPrefix $dshMatchers $dshAllContents $dshAliases) -or
        (Test-DshPreflightWildcardPrefix $dshResolvedPrefix $dshMatchers $dshAllContents $dshAliases)
      );
    } catch [System.Management.Automation.WildcardPatternException] { return $false };
    $false
  };
  $dshDeletes = $dshTree.FindAll({
    param($dshNode);
    $dshNode -is [System.Management.Automation.Language.CommandAst] -and $dshNode.GetCommandName() -in ${commandNames}
  }, $true);
  foreach ($dshDelete in $dshDeletes) {
    $dshElements = $dshDelete.CommandElements;
    $dshRecurse = $false;
    $dshPreview = $false;
    $dshPathArgs = @();
    $dshLiteralPath = $false;
    $dshPositional = $null;
    for ($dshIndex = 1; $dshIndex -lt $dshElements.Count; $dshIndex++) {
      $dshElement = $dshElements[$dshIndex];
      if ($dshElement -isnot [System.Management.Automation.Language.CommandParameterAst]) {
        if ($null -eq $dshPositional) { $dshPositional = $dshElement };
        continue
      };
      $dshParameter = $dshElement.ParameterName;
      if ('Recurse'.StartsWith($dshParameter, [StringComparison]::OrdinalIgnoreCase)) {
        $dshRecurse = $null -eq $dshElement.Argument -or $dshElement.Argument.Extent.Text -ne '$false';
        continue
      };
      if ('WhatIf'.StartsWith($dshParameter, [StringComparison]::OrdinalIgnoreCase)) {
        $dshPreview = $null -eq $dshElement.Argument -or $dshElement.Argument.Extent.Text -eq '$true';
        continue
      };
      if ($dshParameter -in 'Force','Confirm','Verbose','Debug') { continue };
      $dshArgument = $dshElement.Argument;
      if ($null -eq $dshArgument -and $dshIndex + 1 -lt $dshElements.Count -and $dshElements[$dshIndex + 1] -isnot [System.Management.Automation.Language.CommandParameterAst]) {
        $dshIndex++;
        $dshArgument = $dshElements[$dshIndex]
      };
      if ($null -eq $dshArgument) { continue };
      if ($dshParameter -in 'PSPath','LP' -or 'LiteralPath'.StartsWith($dshParameter, [StringComparison]::OrdinalIgnoreCase)) {
        $dshLiteralPath = $true;
        $dshPathArgs += $dshArgument
      } elseif ('Path'.StartsWith($dshParameter, [StringComparison]::OrdinalIgnoreCase)) { $dshPathArgs += $dshArgument }
    };
    if (-not $dshRecurse -or $dshPreview) { continue };
    if ($dshPathArgs.Count -eq 0 -and $null -ne $dshPositional) { $dshPathArgs += $dshPositional };
    foreach ($dshArgument in $dshPathArgs) {
      foreach ($dshTargetText in (Get-DshPreflightTarget $dshArgument)) {
        $dshTargetText = Get-DshPreflightPathText $dshTargetText;
        if (-not $dshTargetText) { continue };
        if (-not $dshLiteralPath) {
          if ([System.Management.Automation.WildcardPattern]::ContainsWildcardCharacters($dshTargetText)) {
            if (Test-DshPreflightWildcardRoot $dshTargetText) { throw ('Recursive removal pattern reaches a protected directory ({0}). Choose a narrower path.' -f $dshArgument.Extent.Text) };
            continue
          };
          $dshTargetText = [System.Management.Automation.WildcardPattern]::Unescape($dshTargetText)
        };
        $dshTarget = Get-DshPreflightAbsolutePath $dshTargetText;
        if (-not $dshTarget) { continue };
        $dshMessage = 'Recursive removal targets a protected directory ({0}). Choose a narrower path.' -f $dshArgument.Extent.Text;
        if (Test-DshPreflightProtectedPath $dshTarget $dshRoots) { throw $dshMessage };
        $dshResolvedTarget = Resolve-DshPreflightLinkPath $dshTarget;
        if ($dshResolvedTarget -and $dshResolvedTarget.Equals($dshTarget, $dshPathComparison)) { $dshResolvedTarget = $null };
        if (Test-DshPreflightProtectedPath $dshResolvedTarget $dshRoots) { throw $dshMessage };
        $dshAliases = @(Get-DshPreflightRootAliases);
        if ($dshAliases.Length -gt 0 -and (
          (Test-DshPreflightProtectedPath $dshTarget $dshAliases) -or (Test-DshPreflightProtectedPath $dshResolvedTarget $dshAliases)
        )) { throw $dshMessage }
      }
    }
  }
`
