/** Resolve local link targets from item metadata without expanding any deletion paths. */
export const PWSH_RECURSIVE_REMOVE_LINKS = String.raw`
  $dshLinkItems = [System.Collections.Generic.Dictionary[string,object]]::new($dshPathComparer);
  function Resolve-DshPreflightLinkPath {
    param([string]$dshPath);
    $dshSeenLinks = [System.Collections.Generic.List[string]]::new();
    :dshResolvePath while ($dshPath) {
      $dshVolume = [IO.Path]::GetPathRoot($dshPath + $dshSeparator);
      if ($dshPath.Length -le $dshVolume.Length) { return $dshPath };
      if ($dshWindowsPaths) {
        if ($dshVolume -notmatch '^[a-z]:\\$') { return $dshPath };
        if ([IO.DriveInfo]::new($dshVolume).DriveType -notin 'Fixed','Removable','Ram','CDRom') { return $dshPath }
      };
      $dshParts = $dshPath.Substring($dshVolume.Length).Split($dshSeparator);
      $dshItemPath = $dshVolume;
      for ($dshAt = 0; $dshAt -lt $dshParts.Length; $dshAt++) {
        $dshParent = $dshItemPath;
        $dshItemPath = [IO.Path]::Combine($dshParent, $dshParts[$dshAt]);
        $dshItem = $null;
        if (-not $dshLinkItems.TryGetValue($dshItemPath, [ref]$dshItem)) {
          try { $dshItem = Microsoft.PowerShell.Management\Get-Item -LiteralPath ('FileSystem::' + $dshItemPath) -Force -ErrorAction Stop }
          catch [System.Management.Automation.ItemNotFoundException], [System.Management.Automation.DriveNotFoundException], [IO.IOException], [UnauthorizedAccessException] { $dshItem = $null };
          $dshLinkItems.Add($dshItemPath, $dshItem)
        };
        if ($null -eq $dshItem) { return $dshPath };
        if (-not ($dshItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $dshItem.LinkType -notin 'Junction','SymbolicLink') { continue };
        foreach ($dshSeen in $dshSeenLinks) {
          if ($dshSeen.Equals($dshItemPath, $dshPathComparison)) { return $null }
        };
        $dshSeenLinks.Add($dshItemPath);
        $dshLinkTarget = [string](@($dshItem.Target)[0]);
        if (-not $dshLinkTarget) { return $null };
        if (-not [IO.Path]::IsPathRooted($dshLinkTarget)) { $dshLinkTarget = [IO.Path]::Combine($dshParent, $dshLinkTarget) };
        if ($dshAt + 1 -lt $dshParts.Length) {
          $dshTail = $dshParts[($dshAt + 1)..($dshParts.Length - 1)] -join $dshSeparator;
          $dshLinkTarget = [IO.Path]::Combine($dshLinkTarget, $dshTail)
        };
        $dshPath = Get-DshPreflightAbsolutePath $dshLinkTarget;
        continue dshResolvePath
      };
      return $dshPath
    }
  };
`
