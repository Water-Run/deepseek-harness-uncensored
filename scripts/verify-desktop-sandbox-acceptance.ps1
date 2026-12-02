<#
  Windows Sandbox acceptance for a packaged desktop installer.

  A packaged Windows application can install, start, and still never reach a
  usable shell: the shipped client bundle can fail its module graph, so the
  window shows a boot report instead of the UI. Runtime smoke tests that drive
  the CLI or the primary runtime cannot see that failure. This script installs
  the release installer inside a disposable Windows Sandbox, launches the
  product, and decides from the live window whether the shell is usable.

  Usage:
    pwsh -NoProfile -File scripts/verify-desktop-sandbox-acceptance.ps1 -Installer <path-to-exe>

  Exit codes: 0 accepted, 1 rejected, 2 no verdict before the timeout.
#>
param(
  [Parameter(Mandatory = $true)][string]$Installer,
  [string]$ResultRoot,
  [string]$Version,
  [ValidateRange(1, 3600)][int]$TimeoutSeconds = 1200,
  [switch]$KeepSandbox
)

$ErrorActionPreference = 'Stop'

$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Split-Path -Parent $scriptRoot
$sandboxScript = Join-Path $scriptRoot 'sandbox-desktop-acceptance.ps1'
$sandboxCli = Get-Command 'wsb.exe' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1

if (-not (Test-Path -LiteralPath $sandboxScript)) { throw "missing sandbox step script: $sandboxScript" }
if (-not $sandboxCli) {
  throw 'Windows Sandbox acceptance requires the wsb command on Windows 11 version 24H2 or later.'
}

$installerPath = (Resolve-Path -LiteralPath $Installer).Path
if (-not $ResultRoot) { $ResultRoot = Join-Path $repoRoot '.artifacts/sandbox-acceptance' }
$label = if ($Version) { $Version } else { [IO.Path]::GetFileNameWithoutExtension($installerPath) }
$sandboxId = [Guid]::NewGuid().ToString()
$runDir = Join-Path ([IO.Path]::GetFullPath($ResultRoot)) $sandboxId
$payloadDir = Join-Path $runDir 'payload'
$outDir = Join-Path $runDir 'out'
New-Item -ItemType Directory -Force -Path $payloadDir, $outDir | Out-Null

$sha256 = (Get-FileHash -LiteralPath $installerPath -Algorithm SHA256).Hash
$installerName = [IO.Path]::GetFileName($installerPath)
$stagedInstaller = Join-Path $payloadDir 'installer.exe'
Copy-Item -LiteralPath $installerPath -Destination $stagedInstaller
if ((Get-FileHash -LiteralPath $stagedInstaller -Algorithm SHA256).Hash -ne $sha256) {
  throw "Installer changed while being copied: $installerPath"
}
# Windows PowerShell in the guest needs the BOM to read localized matching text as UTF-8.
Get-Content -LiteralPath $sandboxScript -Raw -Encoding utf8 |
  Set-Content -LiteralPath (Join-Path $payloadDir 'sandbox-desktop-acceptance.ps1') -Encoding utf8BOM

function ConvertTo-XmlText([string]$value) {
  return [System.Security.SecurityElement]::Escape($value)
}

$wsb = @"
<Configuration>
  <VGpu>Disable</VGpu>
  <Networking>Disable</Networking>
  <ClipboardRedirection>Disable</ClipboardRedirection>
  <AudioInput>Disable</AudioInput>
  <VideoInput>Disable</VideoInput>
  <PrinterRedirection>Disable</PrinterRedirection>
  <MappedFolders>
    <MappedFolder>
      <HostFolder>$(ConvertTo-XmlText $payloadDir)</HostFolder>
      <SandboxFolder>C:\dshu-payload</SandboxFolder>
      <ReadOnly>true</ReadOnly>
    </MappedFolder>
    <MappedFolder>
      <HostFolder>$(ConvertTo-XmlText $outDir)</HostFolder>
      <SandboxFolder>C:\dshu-out</SandboxFolder>
      <ReadOnly>false</ReadOnly>
    </MappedFolder>
  </MappedFolders>
  <LogonCommand>
    <Command>powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\dshu-payload\sandbox-desktop-acceptance.ps1 -InstallerPath C:\dshu-payload\installer.exe -OutDir C:\dshu-out</Command>
  </LogonCommand>
</Configuration>
"@

$wsbPath = Join-Path $runDir 'acceptance.wsb'
Set-Content -LiteralPath $wsbPath -Value $wsb -Encoding UTF8

$record = [ordered]@{
  startedAt = (Get-Date).ToUniversalTime().ToString('o')
  installer = $installerPath
  installerName = $installerName
  sha256 = $sha256
  version = $label
  sandboxId = $sandboxId
  runDir = $runDir
  wsb = $wsbPath
}
$record | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $runDir 'host-run.json') -Encoding UTF8

Write-Output "acceptance run: $runDir"
Write-Output "installer sha256: $sha256"
$verdictPath = Join-Path $outDir 'verdict.json'
$verdict = $null
& $sandboxCli.Source start --id $sandboxId --config $wsb
if ($LASTEXITCODE -ne 0) { throw "Could not start Windows Sandbox $sandboxId. Evidence: $runDir" }
try {
  & $sandboxCli.Source connect --id $sandboxId
  if ($LASTEXITCODE -ne 0) { throw "Could not connect to Windows Sandbox $sandboxId. Evidence: $runDir" }
  $elapsed = [Diagnostics.Stopwatch]::StartNew()
  while ($elapsed.Elapsed.TotalSeconds -lt $TimeoutSeconds) {
    if (Test-Path -LiteralPath $verdictPath) {
      $verdict = Get-Content -LiteralPath $verdictPath -Raw | ConvertFrom-Json
      break
    }
    Start-Sleep -Seconds 1
  }
} finally {
  if (-not $KeepSandbox) {
    & $sandboxCli.Source stop --id $sandboxId
    if ($LASTEXITCODE -ne 0) { throw "Could not stop Windows Sandbox $sandboxId. Evidence: $runDir" }
  }
}

if ($null -eq $verdict) {
  $timeout = [ordered]@{ state = 'timeout'; waitedSeconds = $TimeoutSeconds; runDir = $runDir; at = (Get-Date).ToUniversalTime().ToString('o') }
  $timeout | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath (Join-Path $runDir 'timeout.json') -Encoding UTF8
  Write-Output 'FAIL: no verdict from the sandbox before the timeout'
  Write-Output "evidence: $runDir"
  exit 2
}

$verdictString = $verdict | ConvertTo-Json -Depth 8
Set-Content -LiteralPath (Join-Path $runDir 'verdict.snapshot.json') -Value $verdictString -Encoding UTF8

Write-Output ''
Write-Output ("state: {0}" -f $verdict.state)
foreach ($step in $verdict.steps) {
  $mark = if ($step.ok) { 'PASS' } else { 'FAIL' }
  Write-Output ("  [{0}] {1}{2}" -f $mark, $step.name, $(if ($step.detail) { " - $($step.detail)" } else { '' }))
}
if ($verdict.reason) { Write-Output ("reason: {0}" -f $verdict.reason) }
Write-Output "evidence: $runDir"

if ($verdict.state -eq 'pass') {
  Write-Output "ACCEPTED: $installerName"
  exit 0
}
Write-Output "REJECTED: $installerName"
exit 1
