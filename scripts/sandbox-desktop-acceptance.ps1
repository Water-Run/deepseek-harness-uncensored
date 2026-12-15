<#
  In-sandbox acceptance for a packaged Windows desktop installer.

  Runs inside Windows Sandbox from a mapped payload folder: installs the
  installer silently, launches the product, and decides whether the shipped
  application reaches a usable shell. The verdict is a JSON document in the
  mapped output folder so the host orchestrator can read it after the sandbox
  shuts down.

  This guards against a boot that installs and starts but never reaches a
  usable shell: the renderer reports a boot failure, a native error dialog sits
  over the window, or the window stays blank. A live process and a window are
  therefore not enough; the window content must also be non-uniform, which is
  false for a window that never painted its shell.
#>
[CmdletBinding(DefaultParameterSetName = 'Acceptance')]
param(
  [Parameter(Mandatory = $true, ParameterSetName = 'Acceptance')][string]$InstallerPath,
  [Parameter(Mandatory = $true)][string]$OutDir,
  [Parameter(Mandatory = $true, ParameterSetName = 'Accessibility')][long]$ProbeWindow,
  [string]$ExeName = 'DeepSeek Harness Uncensored.exe',
  [string]$ProductName = 'DeepSeek Harness Uncensored',
  [int]$BootTimeoutSeconds = 240,
  [int]$SettleSeconds = 6,
  [double]$MinimumContentSpread = 10
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

if ($PSCmdlet.ParameterSetName -eq 'Accessibility') {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  $window = [System.Windows.Automation.AutomationElement]::FromHandle([IntPtr]$ProbeWindow)
  $cache = New-Object System.Windows.Automation.CacheRequest
  $cache.Add([System.Windows.Automation.AutomationElement]::NameProperty)
  $scope = $cache.Activate()
  try {
    $elements = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants,
      [System.Windows.Automation.Condition]::TrueCondition)
    $names = @($elements | ForEach-Object { $_.Cached.Name } | Where-Object { $_ })
    ConvertTo-Json -InputObject $names -Compress |
      Set-Content -LiteralPath (Join-Path $OutDir 'accessible-names.json') -Encoding UTF8
    # A fresh profile must acknowledge the introduction before the workspace can be inspected.
    $welcomeReceipt = Join-Path $OutDir 'welcome-action.txt'
    if ($names -contains $ProductName -and
        ($names -contains '更自由的探索未至之境' -or $names -contains 'Explore the Unknown, More Freely') -and
        -not (Test-Path -LiteralPath $welcomeReceipt)) {
      $actions = @($elements | Where-Object {
        $_.Cached.Name -in @('开始', 'Start', '直接进入', 'Enter DSHU') -and
        $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button -and
        $_.Current.IsEnabled -and -not $_.Current.IsOffscreen
      })
      if ($actions.Count -eq 1) {
        $invoke = $actions[0].GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
        $invoke.Invoke()
        Set-Content -LiteralPath $welcomeReceipt -Encoding UTF8 -Value $actions[0].Cached.Name
      }
    }
  } finally {
    $scope.Dispose()
  }
  exit 0
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

function Read-AccessibleNames([IntPtr]$handle) {
  $arguments = '-NoProfile -ExecutionPolicy Bypass -File "{0}" -ProbeWindow {1} -OutDir "{2}"' -f $PSCommandPath, $handle.ToInt64(), $OutDir
  $probe = Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList $arguments -WindowStyle Hidden -PassThru
  try {
    if (-not $probe.WaitForExit(8000)) {
      # UI Automation calls into the application and can block on its renderer.
      if (-not $probe.HasExited) { $probe.Kill() }
      return
    }
    if ($probe.ExitCode -eq 0) {
      $observed = Get-Content -LiteralPath (Join-Path $OutDir 'accessible-names.json') -Raw -Encoding UTF8 | ConvertFrom-Json
      foreach ($name in $observed) { Write-Output $name }
    }
  } finally {
    $probe.Dispose()
  }
}

$findings = New-Object System.Collections.ArrayList
$steps = New-Object System.Collections.ArrayList

function Add-Step([string]$name, [bool]$ok, [string]$detail) {
  [void]$steps.Add([ordered]@{ name = $name; ok = $ok; detail = $detail; at = (Get-Date).ToUniversalTime().ToString('o') })
  if (-not $ok) { [void]$findings.Add("$name - $detail") }
  Write-Output ("[{0}] {1}{2}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $name, $(if ($detail) { " - $detail" } else { '' }))
  ConvertTo-Json -InputObject @($steps) -Depth 4 |
    Set-Content -LiteralPath (Join-Path $OutDir 'steps.json') -Encoding UTF8
}

function Write-Verdict([string]$state, [string]$reason) {
  $verdict = [ordered]@{
    state = $state
    reason = $reason
    product = $ProductName
    installer = $InstallerPath
    finishedAt = (Get-Date).ToUniversalTime().ToString('o')
    steps = $steps
    findings = $findings
  }
  $pending = Join-Path $OutDir 'verdict.pending'
  $verdict | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $pending -Encoding UTF8
  Move-Item -LiteralPath $pending -Destination (Join-Path $OutDir 'verdict.json')
}

# Window capture through the window's own paint path: PrintWindow with
# PW_RENDERFULLCONTENT copies the compositor surface, so a renderer that never
# painted yields a uniform image instead of the desktop behind the window.
function Initialize-Capture {
  if ('DshuWindowCapture' -as [type]) { return $true }
  $source = @'
using System;
using System.Runtime.InteropServices;
public static class DshuWindowCapture {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd, IntPtr hdcBlt, uint flags);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
}
'@
  try { Add-Type -TypeDefinition $source -ErrorAction Stop; return $true } catch { return $false }
}

function Get-WindowSpread([IntPtr]$handle, [string]$path) {
  Add-Type -AssemblyName System.Drawing -ErrorAction Stop
  $rect = New-Object DshuWindowCapture+RECT
  if (-not [DshuWindowCapture]::GetWindowRect($handle, [ref]$rect)) { return @{ ok = $false; spread = 0.0 } }
  $width = $rect.Right - $rect.Left
  $height = $rect.Bottom - $rect.Top
  if ($width -lt 200 -or $height -lt 200) { return @{ ok = $false; spread = 0.0 } }
  $bitmap = New-Object System.Drawing.Bitmap $width, $height
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $hdc = $graphics.GetHdc()
  $painted = [DshuWindowCapture]::PrintWindow($handle, $hdc, 2)
  $graphics.ReleaseHdc($hdc)
  $graphics.Dispose()
  if (-not $painted) { $bitmap.Dispose(); return @{ ok = $false; spread = 0.0 } }
  if ($path) { $bitmap.Save($path, [System.Drawing.Imaging.ImageFormat]::Png) }
  $values = New-Object System.Collections.ArrayList
  for ($y = 0; $y -lt $height; $y += 12) {
    for ($x = 0; $x -lt $width; $x += 12) {
      $pixel = $bitmap.GetPixel($x, $y)
      [void]$values.Add([double](($pixel.R + $pixel.G + $pixel.B) / 3.0))
    }
  }
  $bitmap.Dispose()
  if ($values.Count -lt 16) { return @{ ok = $false; spread = 0.0 } }
  $mean = ($values | Measure-Object -Average).Average
  $variance = 0.0
  foreach ($value in $values) { $variance += [Math]::Pow($value - $mean, 2) }
  $spread = [Math]::Sqrt($variance / $values.Count)
  return @{ ok = $true; spread = [Math]::Round($spread, 2) }
}

# Electron hosts its window in one of several processes launched from the
# install directory, so window discovery follows the product's images rather
# than only the process this script started.
function Get-ProductProcesses([string]$installRoot) {
  $list = New-Object System.Collections.ArrayList
  foreach ($candidate in Get-Process -ErrorAction SilentlyContinue) {
    try {
      if ($candidate.Path -and $candidate.Path.StartsWith($installRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
        [void]$list.Add($candidate)
      }
    } catch { }
  }
  return $list
}

$errorPattern = 'Failed to load plugins|did not activate|missed the module table|应用无法启动|已意外停止|web boot:'

Set-Content -LiteralPath (Join-Path $OutDir 'started.txt') -Value (Get-Date).ToUniversalTime().ToString('o') -Encoding UTF8
Write-Output "installer: $InstallerPath"
Write-Output "output: $OutDir"

$captureAvailable = Initialize-Capture
$installRoot = $null
$bootFailure = $null

try {
  # 1. Silent install. A non-zero exit code means the package itself is broken.
  $install = Start-Process -FilePath $InstallerPath -ArgumentList '/S' -WindowStyle Hidden -PassThru
  try {
    if (-not $install.WaitForExit(240000)) { throw 'Installer did not exit within four minutes' }
    Add-Step 'install' ($install.ExitCode -eq 0) "exit code $($install.ExitCode)"
    if ($install.ExitCode -ne 0) { throw "Installer exited with code $($install.ExitCode)" }
  } finally {
    $install.Dispose()
  }

  # 2. Resolve the installed launcher rather than assuming the per-user path.
  $candidates = @(
    (Join-Path $env:LOCALAPPDATA "Programs\$ProductName\$ExeName"),
    (Join-Path ${env:ProgramFiles} "$ProductName\$ExeName")
  )
  $exe = $candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  if (-not $exe) {
    $exe = Get-ChildItem -Path (Join-Path $env:LOCALAPPDATA 'Programs') -Filter $ExeName -Recurse -ErrorAction SilentlyContinue |
      Select-Object -First 1 -ExpandProperty FullName
  }
  Add-Step 'launcher-present' ([bool]$exe) ($(if ($exe) { $exe } else { 'no launcher found after install' }))
  if (-not $exe) { Write-Verdict 'fail' 'launcher missing'; exit 1 }
  $installRoot = Split-Path -Parent $exe

  $logsDir = Join-Path $env:APPDATA "$ProductName\logs"

  # 3. Launch, then watch for a boot failure surface or a painted window.
  $started = Get-Date
  # The offline fixture opens the workspace without a real account or credential.
  $env:DEEPSEEK_API_KEY = 'sk-' + [Guid]::NewGuid().ToString('N')
  $process = Start-Process -FilePath $exe -ArgumentList '--force-renderer-accessibility' -PassThru
  Add-Step 'launch' $true "pid $($process.Id)"
  $windowSeen = $false
  $responding = $false
  $shellText = $null
  $spread = 0.0
  $spreadObserved = $false
  $observedTexts = @()

  while (((Get-Date) - $started).TotalSeconds -lt $BootTimeoutSeconds) {
    Start-Sleep -Seconds 3
    $process.Refresh()
    if ($process.HasExited) {
      $bootFailure = "process exited with code $($process.ExitCode)"
      break
    }

    if (Test-Path -LiteralPath $logsDir) {
      $crash = Get-ChildItem -LiteralPath $logsDir -Filter 'crash-*-web-boot.log' -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
      if ($crash) {
        $body = Get-Content -LiteralPath $crash.FullName -Raw
        $bootFailure = "renderer boot log: $($crash.Name)`n$($body.Substring(0, [Math]::Min(1500, $body.Length)))"
        break
      }
    }

    $productProcesses = Get-ProductProcesses $installRoot
    $titled = @($productProcesses | Where-Object { $_.MainWindowHandle -ne 0 -and $_.Responding })
    if ($titled.Count -gt 0) {
      $windowSeen = $true
      $responding = $true
      if ($captureAvailable) {
        $capture = Get-WindowSpread $titled[0].MainWindowHandle (Join-Path $OutDir 'window.png')
        if ($capture.ok) {
          $spreadObserved = $true
          $spread = $capture.spread
          if ($spread -ge $MinimumContentSpread) {
            $observedTexts = @(Read-AccessibleNames $titled[0].MainWindowHandle)
            $errorText = $observedTexts | Where-Object { $_ -match $errorPattern } | Select-Object -First 3
            if ($errorText) {
              $bootFailure = "shell reported a boot failure: $($errorText -join ' | ')"
              break
            }
            $shellText = $observedTexts | Where-Object { $_ -match '(新会话|New session|选择工作区|Choose a workspace|Select workspace)' } | Select-Object -First 1
            if ($shellText) { break }
          }
        }
      }
    }
  }

  Add-Step 'window' $windowSeen $(if ($windowSeen) { 'a product window is visible' } else { 'no product window within the boot window' })
  Add-Step 'responding' $responding $(if ($responding) { 'the window reports itself responsive' } else { 'no responsive product window' })
  Add-Step 'window-content' ($spreadObserved -and $spread -ge $MinimumContentSpread) $(if ($spreadObserved) { "window pixel spread $spread" } else { 'window capture unavailable' })
  Add-Step 'shell-text' ([bool]$shellText) $(if ($shellText) { 'localized shell text found' } else { "workspace text unavailable ($($observedTexts.Count) accessible names)" })
  Add-Step 'boot-failure-absent' ([string]::IsNullOrEmpty($bootFailure)) ($(if ($bootFailure) { $bootFailure } else { 'no boot failure surface' }))

  # 4. Capture evidence for a human reader.
  try {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $bounds = [System.Windows.Forms.SystemInformation]::VirtualScreen
    $bitmap = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
    $bitmap.Save((Join-Path $OutDir 'screen.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    $graphics.Dispose()
    $bitmap.Dispose()
  } catch {
    Write-Output "screenshot unavailable: $($_.Exception.Message)"
  }

  if (Test-Path -LiteralPath $logsDir) {
    Copy-Item -LiteralPath $logsDir -Destination (Join-Path $OutDir 'logs') -Recurse -Force -ErrorAction SilentlyContinue
  }
  Get-Process | Where-Object { $_.ProcessName -like '*DeepSeek*' } |
    Select-Object ProcessName, Id, Responding, MainWindowTitle |
    ConvertTo-Json -Depth 3 | Set-Content -LiteralPath (Join-Path $OutDir 'processes.json') -Encoding UTF8

  Start-Sleep -Seconds $SettleSeconds
} catch {
  Add-Step 'acceptance' $false $_.Exception.Message
}

$failed = @($steps | Where-Object { -not $_.ok })
if ($failed.Count -eq 0) {
  Write-Verdict 'pass' 'packaged application reached a usable shell'
  exit 0
}
Write-Verdict 'fail' ($findings -join '; ')
exit 1
