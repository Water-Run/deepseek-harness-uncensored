<# Native installation checks use a unique product identity and a private directory. #>
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Installer, [Parameter(Mandatory)][string]$ProductName,
    [Parameter(Mandatory)][string]$RegistryKey,
    [Parameter(Mandatory)][string]$OutputDirectory, [Parameter(Mandatory)][string]$Language)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'windows-installer-ui.ps1')
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
[InstallerCapture]::Initialize()
[InstallerCapture]::ProductName = $ProductName
$installPath = Join-Path $OutputDirectory 'Installed App'
$appPath = Join-Path $installPath ($ProductName + '.exe')
$uninstaller = Join-Path $installPath ('Uninstall ' + $ProductName + '.exe')
$processes = [Collections.Generic.List[Diagnostics.Process]]::new()
$results = [Collections.Generic.List[string]]::new()
$expected = Get-Content (Join-Path $PSScriptRoot 'expected/windows-installer.json') -Raw | ConvertFrom-Json
$resource = Get-Content (Join-Path $PSScriptRoot "../installer/locales/$Language.json") -Encoding UTF8 -Raw | ConvertFrom-Json
$localizedCopy = @{ $Language = $resource.strings }
function Wait-Control([Diagnostics.Process]$Process, [string]$Text, [switch]$Dialog, [switch]$Button) {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    do {
        if ($Process.HasExited) { throw "Process exited before '$Text': $($Process.ExitCode)" }
        $control = if ($Dialog) { [InstallerCapture]::FindDialogText($Process.Id, $Text) }
            elseif ($Button) { [InstallerCapture]::FindButton($Process.Id, $Text) }
            else { [InstallerCapture]::FindText($Process.Id, $Text) }
        if ($control -ne [IntPtr]::Zero) { return $control }
        Start-Sleep -Milliseconds 25
    } while ($timer.Elapsed.TotalSeconds -lt 30)
    throw "Missing '$Text': $([InstallerCapture]::VisibleText($Process.Id))"
}
function Start-Setup([string]$Theme, [string]$Path = $installPath) {
    $arguments = '/THEME=' + $Theme
    if ($Path) { $arguments += ' /D=' + $Path }
    $process = Start-Process -FilePath $Installer -ArgumentList $arguments -PassThru -WindowStyle Normal
    $processes.Add($process)
    $timer = [Diagnostics.Stopwatch]::StartNew()
    do {
        if ($process.HasExited) { throw "Setup exited: $($process.ExitCode)" }
        if ([InstallerCapture]::HasIncompleteWindow($process.Id)) { throw 'Installer appeared before its page was ready' }
        $window = [InstallerCapture]::Find($process.Id)
        if ($window -ne [IntPtr]::Zero) { break }
        Start-Sleep -Milliseconds 5
    } while ($timer.Elapsed.TotalSeconds -lt 30)
    if ($window -eq [IntPtr]::Zero) { throw 'Installer welcome window did not appear' }
    $timer.Restart()
    while ([InstallerCapture]::GetProp($window, 'HarnessInstaller.Presented') -eq [IntPtr]::Zero) {
        if ($process.HasExited -or $timer.Elapsed.TotalSeconds -gt 10) { throw 'Installer welcome window was not presented' }
        Start-Sleep -Milliseconds 10
    }
    [InstallerCapture]::Reveal($window)
    $languages = @($localizedCopy.Keys | Where-Object {
        [InstallerCapture]::FindButton($process.Id, $localizedCopy[$_].INSTALLER_INSTALL) -ne [IntPtr]::Zero
    })
    if ($languages.Count -ne 1) { throw "Cannot identify installer language: $([InstallerCapture]::VisibleText($process.Id))" }
    $script:copy = $localizedCopy[$languages[0]]
    [void](Wait-Control $process $copy.INSTALLER_INSTALL -Button)
    return $process
}
function Click-Control([Diagnostics.Process]$Process, [string]$Text) {
    [InstallerCapture]::Click((Wait-Control $Process $Text -Button))
}
function Dismiss([Diagnostics.Process]$Process, [string]$Text) {
    $control = Wait-Control $Process $Text -Dialog
    $dialog = [InstallerCapture]::TopLevel($control)
    [InstallerCapture]::Click([InstallerCapture]::GetDlgItem($dialog, 2))
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while ([InstallerCapture]::IsWindow($dialog)) {
        if ($timer.Elapsed.TotalSeconds -gt 10) { throw 'Dialog did not close' }
        Start-Sleep -Milliseconds 25
    }
}
function Finish-Setup([Diagnostics.Process]$Process, [bool]$Launch, [string]$Theme, [string]$Bounds) {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    $previous = 0
    $previousFrame = 0
    $window = [InstallerCapture]::Find($Process.Id)
    while ([InstallerCapture]::FindButton($Process.Id, $copy.INSTALLER_FINISH) -eq [IntPtr]::Zero) {
        if ($Process.HasExited -or $timer.Elapsed.TotalSeconds -gt 30) { throw 'Installer did not complete' }
        $frame = [InstallerCapture]::BrandFrame($window)
        if ($frame -lt $previousFrame) { throw 'Brand story went backwards' }
        $previousFrame = $frame
        $visible = [InstallerCapture]::VisibleText($Process.Id)
        if ($visible.Contains('msctls_progress32') -ne $expected.nativeProgressVisible) { throw 'Stock green progress bar is visible' }
        if ($visible -match 'HarnessInstallerProgress[^\r\n]*?(\d+)%') {
            $percent = [int]$Matches[1]
            if ($percent -lt $previous) { throw 'Installation progress went backwards' }
            if ($percent -eq 100 -and [InstallerCapture]::GetProp($window, 'HarnessInstaller.Succeeded') -eq [IntPtr]::Zero) { throw 'Installation showed 100% before success' }
            $previous = $percent
        }
        Start-Sleep -Milliseconds 25
    }
    if ([InstallerCapture]::GetProp($window, 'HarnessInstaller.CompletedPercent').ToInt32() -ne 100) { throw 'Finish page replaced an incomplete progress bar' }
    # The story strip has 288 frames; the finished logo is the last one.
    if ([InstallerCapture]::BrandFrame($window) -ne 287) { throw 'Brand story did not reach the finished logo' }
    $checkbox = Wait-Control $Process $copy.INSTALLER_LAUNCH -Button
    $state = [InstallerCapture]::SendMessage($checkbox, 0xF0, [IntPtr]::Zero, [IntPtr]::Zero).ToInt32()
    if ($state -ne $expected.launchCheckboxState) { throw 'Unexpected launch checkbox default' }
    if (-not $Launch) {
        [InstallerCapture]::Click($checkbox)
        $timer = [Diagnostics.Stopwatch]::StartNew()
        while ([InstallerCapture]::SendMessage($checkbox, 0xF0, [IntPtr]::Zero, [IntPtr]::Zero).ToInt32() -ne 0) {
            if ($timer.Elapsed.TotalSeconds -gt 5) { throw 'Checkbox did not toggle' }
            Start-Sleep -Milliseconds 25
        }
    }
    $window = [InstallerCapture]::Find($Process.Id)
    if ([InstallerCapture]::GetProp($window, 'HarnessInstaller.Stage').ToInt32() -ne 4) { throw 'Installation did not reach cleanup' }
    if ([InstallerCapture]::Bounds($window) -ne $Bounds) { throw 'Completion page moved or resized the installer' }
    [void][InstallerCapture]::Save($window, (Join-Path $OutputDirectory ($Theme + '-finish.png')))
    if ($Launch) {
        $hiddenApp = $appPath + '.hold'
        Move-Item -LiteralPath $appPath -Destination $hiddenApp
        try {
            Click-Control $Process $copy.INSTALLER_FINISH
            Dismiss $Process $copy.INSTALLER_LAUNCH_FAILED
            if (-not [InstallerCapture]::IsWindowVisible($window)) { throw 'Launch failure did not restore the finish page' }
        } finally {
            Move-Item -LiteralPath $hiddenApp -Destination $appPath
        }
        $finish = Wait-Control $Process $copy.INSTALLER_FINISH -Button
        [void][InstallerCapture]::SendMessage($window, 0x28, $finish, [IntPtr]1)
        [void][InstallerCapture]::PostMessage($finish, 0x100, [IntPtr]13, [IntPtr]::Zero)
    } else {
        Click-Control $Process $copy.INSTALLER_FINISH
    }
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while ([InstallerCapture]::IsWindowVisible($window)) {
        if ($timer.Elapsed.TotalSeconds -gt 2) { throw 'Finish did not dismiss the installer promptly' }
        Start-Sleep -Milliseconds 25
    }
    if (-not $Process.WaitForExit(10000) -or $Process.ExitCode -ne 0) { throw 'Finish did not exit successfully' }
}
function Run-Silent([string]$Arguments, [int]$Code) {
    $process = Start-Process -FilePath $Installer -ArgumentList $Arguments -PassThru -WindowStyle Hidden
    $processes.Add($process)
    if (-not $process.WaitForExit(60000)) { throw 'Silent setup did not exit' }
    if ($process.ExitCode -ne $Code) { throw "Silent setup returned $($process.ExitCode), expected $Code" }
}
try {
    $process = Start-Setup light
    $results.Add('welcome-presented-on-first-show')
    $window = [InstallerCapture]::Find($process.Id)
    [void][InstallerCapture]::Save($window, (Join-Path $OutputDirectory 'light-welcome.png'))
    $url = $null
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while ($url -cne 'https://github.com/Water-Run/deepseek-harness-uncensored') {
        if ($timer.Elapsed.TotalSeconds -gt 10) { throw "Welcome page repository link is missing or wrong: $url" }
        $link = [InstallerCapture]::FindClass($window, 'HarnessInstallerLink')
        $url = if ($link -eq [IntPtr]::Zero) { $null } else { [InstallerCapture]::LinkUrl($process.Id, $link) }
        Start-Sleep -Milliseconds 20
    }
    if ([InstallerCapture]::GetProp($link, 'HarnessInstaller.LinkOpened') -ne [IntPtr]::Zero) { throw 'Welcome page link was activated' }
    $tile = [IntPtr]::Zero
    $timer.Restart()
    while ($tile -eq [IntPtr]::Zero) {
        if ($timer.Elapsed.TotalSeconds -gt 10) { throw 'Welcome page lacks its brand tile' }
        $tile = [InstallerCapture]::FindClass($window, 'HarnessInstallerBrand')
        if ($tile -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 20 }
    }
    # The welcome page uses the finished dark tile, before the progress page clears it.
    $tileShot = Join-Path $OutputDirectory 'welcome-tile.png'
    [void][InstallerCapture]::SaveNative($tile, $tileShot, $false)
    $tileImage = [Drawing.Bitmap]::new($tileShot)
    try {
        $paper = $tileImage.GetPixel([int]($tileImage.Width / 2), [int]($tileImage.Height * 54 / 484))
        if ($paper.R -gt 55 -or $paper.G -gt 55 -or $paper.B -gt 55) { throw "The welcome tile is not dark: $paper" }
        $ink = 0
        for ($i = 48; $i -lt 142; $i += 3) {
            for ($j = 110; $j -lt 202; $j += 3) {
                if ($tileImage.GetPixel([int]($tileImage.Width * $j / 312), [int]($tileImage.Height * $i / 484)).R -gt 232) { $ink++ }
            }
        }
        if ($ink -lt 100) { throw 'The initial whale is missing' }
    } finally { $tileImage.Dispose() }
    $results.Add('welcome-presents-repository-link-and-brand-tile')
    $edit = Wait-Control $process $installPath
    if ([InstallerCapture]::SendMessage($edit, 0xBA, [IntPtr]::Zero, [IntPtr]::Zero).ToInt32() -ne 1) {
        throw 'The location display should use one line'
    }
    $folder = (New-Item -ItemType Directory -Path (Join-Path $OutputDirectory '新目录 DSHU')).FullName
    $typed = Join-Path $folder 'Not created'
    [void][InstallerCapture]::SendMessage($edit, 0xC, [IntPtr]::Zero, $typed)
    foreach ($accept in @($false, $true)) {
        Click-Control $process $copy.INSTALLER_CHOOSE_PATH
        $pickerWait = [Diagnostics.Stopwatch]::StartNew()
        do {
            if ($pickerWait.Elapsed.TotalSeconds -gt 15) { throw 'Modern folder picker did not open' }
            $picker = [InstallerCapture]::FindFolderPicker($process.Id, $copy.INSTALLER_CHOOSE_PATH)
            Start-Sleep -Milliseconds 60
        } until ($picker -ne [IntPtr]::Zero)
        if ($accept) {
            [void][InstallerCapture]::SaveNative($picker, (Join-Path $OutputDirectory 'folder-picker.png'), $false)
            [InstallerCapture]::Click([InstallerCapture]::GetDlgItem($picker, 1))
        } else {
            [void][InstallerCapture]::PostMessage($picker, 0x10, [IntPtr]::Zero, [IntPtr]::Zero)
        }
        $wanted = if ($accept) { $folder } else { $typed }
        while ([InstallerCapture]::IsWindow($picker) -or [InstallerCapture]::EditValue($edit) -cne $wanted) {
            if ($pickerWait.Elapsed.TotalSeconds -gt 24) { throw "Folder picker did not return '$wanted', got '$([InstallerCapture]::EditValue($edit))'" }
            Start-Sleep -Milliseconds 30
        }
    }
    [void][InstallerCapture]::Save($window, (Join-Path $OutputDirectory 'chosen-folder.png'))
    $results.Add('folder-picker-preserves-typed-path-on-cancel-and-returns-selected-folder')
    [void][InstallerCapture]::SendMessage($edit, 0xC, [IntPtr]::Zero, $installPath)
    [void][InstallerCapture]::Save($window, (Join-Path $OutputDirectory 'light-path.png'))
    [void][InstallerCapture]::SendMessage($window, 0x28, $edit, [IntPtr]1)
    $driveRoot = [IO.Path]::GetPathRoot($installPath)
    foreach ($invalidPath in @('C:\Windows\Harness Installer Test', $driveRoot, ($driveRoot + '\'), ($driveRoot + '\\'))) {
        [void][InstallerCapture]::SendMessage($edit, 0xC, [IntPtr]::Zero, $invalidPath)
        [void][InstallerCapture]::PostMessage($edit, 0x100, [IntPtr]13, [IntPtr]::Zero)
        Dismiss $process $copy.INSTALLER_PATH_INVALID
    }
    $results.Add('canonical-drive-roots-rejected-before-ownership-check')
    [void][InstallerCapture]::SendMessage($edit, 0xC, [IntPtr]::Zero, $installPath)
    [InstallerCapture]::MoveBy($window, 73, -41)
    $bounds = [InstallerCapture]::Bounds($window)
    Click-Control $process $copy.INSTALLER_INSTALL
    Finish-Setup $process $false light $bounds
    if (-not (Test-Path -LiteralPath $appPath) -or (Test-Path -LiteralPath (Join-Path $installPath 'launched.txt'))) { throw 'Unchecked launch behavior failed' }
    $results.Add('enter-validates-current-path-and-unchecked-launch')
    $results.Add('completion-preserves-window-position')
    $results.Add('welcome-ready-before-first-show')
    $results.Add('successful-install-paints-100-before-finish')

    $lockedFile = [IO.File]::Open($appPath, 'Open', 'Read', 'Read')
    try {
        $process = Start-Setup light
        $setupWindow = [InstallerCapture]::Find($process.Id)
        Click-Control $process $copy.INSTALLER_INSTALL
        $copyButton = Wait-Control $process $copy.INSTALLER_EXTRACT_COPY
        $dialog = [InstallerCapture]::TopLevel($copyButton)
        $automation = [Windows.Automation.AutomationElement]::FromHandle($dialog)
        $heading = $automation.FindFirst([Windows.Automation.TreeScope]::Descendants,
            [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty, $copy.INSTALLER_DIRECTORY_FAILED))
        if ($null -eq $heading) { throw 'Directory failure dialog lacks its localized heading' }
        $limit = [Diagnostics.Stopwatch]::StartNew()
        while ([InstallerCapture]::GetProp($setupWindow, 'HarnessInstaller.InkRejected') -eq [IntPtr]::Zero) {
            if ($limit.Elapsed.TotalSeconds -gt 8) { throw 'Failed installation did not release the ink' }
            Start-Sleep -Milliseconds 50
        }
        if ([InstallerCapture]::GetProp($setupWindow, 'HarnessInstaller.CompletedPercent') -ne [IntPtr]::Zero) {
            throw 'Failed installation painted a successful completion'
        }
        $progress = [InstallerCapture]::WaitForClass($process.Id, 'HarnessInstallerProgress', 3000)
        [void][InstallerCapture]::SaveNative($progress, (Join-Path $OutputDirectory 'failed-progress.png'), $false)
        [void][InstallerCapture]::SaveNative($dialog, (Join-Path $OutputDirectory 'directory-failure.png'), $false)
        [void][InstallerCapture]::SendMessage($dialog, (0x400 + 102), [IntPtr]1, [IntPtr]::Zero)
        if (-not $process.WaitForExit(10000) -or $process.ExitCode -ne 2 -or -not (Test-Path -LiteralPath $appPath)) {
            throw 'Directory failure did not exit with the old installation intact'
        }
    } finally {
        $lockedFile.Dispose()
    }
    $results.Add('locked-directory-shows-error-and-copy-control-and-preserves-installation')

    $process = Start-Setup dark ''
    $edit = Wait-Control $process $installPath
    [void][InstallerCapture]::SendMessage($edit, 0xC, [IntPtr]::Zero, ($installPath + '\\'))
    [void][InstallerCapture]::Save([InstallerCapture]::Find($process.Id), (Join-Path $OutputDirectory 'dark-welcome.png'))
    $bounds = [InstallerCapture]::Bounds([InstallerCapture]::Find($process.Id))
    Click-Control $process $copy.INSTALLER_INSTALL
    Finish-Setup $process $true dark $bounds
    $registration = Get-ItemProperty ('HKCU:\Software\' + $RegistryKey)
    if ($registration.InstallLocation.TrimEnd('\') -ne $installPath -or -not (Test-Path -LiteralPath $appPath)) {
        throw 'Trailing separators changed the registered installation directory'
    }
    $results.Add('registered-directory-with-trailing-separators')
    $timer = [Diagnostics.Stopwatch]::StartNew()
    do {
        $app = Get-Process -Name $ProductName -ErrorAction SilentlyContinue
        if ($app) { break }
        Start-Sleep -Milliseconds 25
    } while ($timer.Elapsed.TotalSeconds -lt 15)
    if (-not $app -or $app.Path -ne $appPath) { throw 'Finish did not launch the installed test application' }
    $processes.Add($app)
    $results.Add('registered-directory-and-checked-launch')
    $results.Add('launch-failure-retry-and-prompt-dismissal')

    Run-Silent ('/S /D=' + $installPath) 2
    if ($app.HasExited) { throw 'Silent rejection stopped the running application' }
    if (Get-ChildItem -LiteralPath $OutputDirectory -Directory -Filter 'Installed App.new-*') { throw 'Silent rejection staged payload files' }
    $results.Add('silent-running-app-rejected-before-extraction')

    $process = Start-Setup dark
    $bounds = [InstallerCapture]::Bounds([InstallerCapture]::Find($process.Id))
    Click-Control $process $copy.INSTALLER_INSTALL
    $prompt = [InstallerCapture]::WaitForClass($process.Id, 'HarnessInstallerClosePrompt', 20000)
    if ([InstallerCapture]::GetProp($prompt, 'HarnessInstaller.PromptPhase').ToInt32() -ne 0) { throw 'Close prompt did not ask first' }
    [InstallerCapture]::ClickAt($prompt, 212, 192, 480)
    [InstallerCapture]::WaitForClosed($prompt, 10000)
    if ($app.HasExited) { throw 'Cancelling the prompt closed the running application' }
    if (Get-ChildItem -LiteralPath $OutputDirectory -Directory -Filter 'Installed App.new-*') { throw 'Cancelled prompt staged payload files' }
    if ([InstallerCapture]::FindClass([InstallerCapture]::Find($process.Id), 'HarnessInstallerProgress') -ne [IntPtr]::Zero) {
        throw 'Cancelled prompt started progress UI'
    }
    $results.Add('running-app-prompt-cancel-keeps-application')
    Click-Control $process $copy.INSTALLER_INSTALL
    $prompt = [InstallerCapture]::WaitForClass($process.Id, 'HarnessInstallerClosePrompt', 20000)
    [InstallerCapture]::ClickAt($prompt, 364, 192, 480)
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while (-not $app.HasExited) {
        if ($timer.Elapsed.TotalSeconds -gt 40) { throw 'Close prompt did not close the running application' }
        Start-Sleep -Milliseconds 50
    }
    Finish-Setup $process $false dark $bounds
    $results.Add('running-app-prompt-closes-application-and-continues')

    $otherPath = Join-Path $OutputDirectory 'Other Installation'
    New-Item -ItemType Directory -Path $otherPath | Out-Null
    $otherApp = Join-Path $otherPath ($ProductName + '.exe')
    Copy-Item -LiteralPath $appPath -Destination $otherApp
    $otherProcess = Start-Process -FilePath $otherApp -PassThru -WindowStyle Hidden
    $processes.Add($otherProcess)
    [void](Wait-Control $otherProcess 'Installer test application is running.' -Dialog)
    Run-Silent '/S --updated' 0
    if ($otherProcess.HasExited) { throw 'Unrelated installation was stopped' }
    Dismiss $otherProcess 'Installer test application is running.'
    if (-not $otherProcess.WaitForExit(10000)) { throw 'Unrelated test application did not exit' }
    if (-not (Test-Path -LiteralPath $appPath)) { throw 'Silent update moved the registered installation' }
    $registration = Get-ItemProperty ('HKCU:\Software\' + $RegistryKey)
    if ($registration.InstallLocation.TrimEnd('\') -ne $installPath) { throw 'Silent update changed InstallLocation' }
    $results.Add('silent-update-retains-directory-and-ignores-unrelated-process')
    Run-Silent ('/S /allusers /D=' + $installPath) 2
    $foreign = Join-Path $OutputDirectory 'Foreign App'
    New-Item -ItemType Directory -Path $foreign | Out-Null
    Set-Content -LiteralPath (Join-Path $foreign 'keep.txt') -Value 'preserved'
    Run-Silent ('/S /D=' + $foreign) 2
    if ((Get-Content -LiteralPath (Join-Path $foreign 'keep.txt')) -ne 'preserved') { throw 'Foreign directory changed' }
    $results.Add('invalid-destination-rejection')
} catch {
    Write-Output "Installer check failed: $_"
    throw
} finally {
    foreach ($process in $processes) {
        if (-not $process.HasExited) { $process.Kill(); $process.WaitForExit() }
        $process.Dispose()
    }
    if (Test-Path -LiteralPath $uninstaller) {
        $uninstallProcess = Start-Process -FilePath $uninstaller -ArgumentList '/S' -PassThru -WindowStyle Hidden
        if (-not $uninstallProcess.WaitForExit(60000)) { $uninstallProcess.Kill(); $uninstallProcess.WaitForExit(); throw 'Test uninstaller timed out' }
        $timer = [Diagnostics.Stopwatch]::StartNew()
        while (Test-Path -LiteralPath $appPath) {
            if ($timer.Elapsed.TotalSeconds -gt 20) { throw 'Test installation was not removed' }
            Start-Sleep -Milliseconds 50
        }
        $uninstallProcess.Dispose()
    }
}
$results.Add('uninstall')
if (Compare-Object @($expected.cases) @($results)) { throw 'Installer results differ from expected behavior' }
$results | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $OutputDirectory 'results.json') -Encoding UTF8
$results | ForEach-Object { Write-Output "PASS: $_" }
