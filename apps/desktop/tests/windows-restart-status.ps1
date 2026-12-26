<# The private NSIS owner must finish after its window dies, and reap the window on owner death. #>
param([Parameter(Mandatory)][string]$OwnerExe)
$ErrorActionPreference = 'Stop'
$marker = Join-Path (Split-Path $OwnerExe) 'finish-owner'
$release = Join-Path (Split-Path $OwnerExe) 'release-directory'
$released = Join-Path (Split-Path $OwnerExe) 'directory-released'
$installation = Join-Path (Split-Path $OwnerExe) 'install-root'
$backup = "$installation.old"
$light = Join-Path (Split-Path $OwnerExe) 'light'
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Drawing;
public static class RestartNotice {
    [StructLayout(LayoutKind.Sequential)]
    public struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] static extern IntPtr GetDlgItem(IntPtr window, int id);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int GetWindowText(IntPtr window, StringBuilder value, int size);
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr window, IntPtr dc, uint flags);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    public static void Check(IntPtr window, string output, bool light) {
        var previous = SetThreadDpiAwarenessContext(new IntPtr(-4));
        try { Capture(window, output, light); }
        finally { SetThreadDpiAwarenessContext(previous); }
    }
    static void Capture(IntPtr window, string output, bool light) {
        var title = GetDlgItem(window, 76);
        var body = GetDlgItem(window, 1030);
        var text = new StringBuilder(256);
        GetWindowText(title, text, text.Capacity);
        if (text.ToString() != "DeepSeek Harness Uncensored") throw new Exception("Wrong visible title");
        Rect bounds, heading, paragraph;
        if (!GetClientRect(window, out bounds) || !GetWindowRect(title, out heading) ||
            !GetWindowRect(body, out paragraph) || heading.Left != paragraph.Left ||
            heading.Right != paragraph.Right || heading.Bottom >= paragraph.Top ||
            paragraph.Bottom <= paragraph.Top) throw new Exception("Invalid restart notice layout");
        using (var image = new Bitmap(bounds.Right, bounds.Bottom)) {
            using (var g = Graphics.FromImage(image)) {
                IntPtr dc = g.GetHdc();
                try {
                    if (!PrintWindow(window, dc, 1)) throw new Exception("Cannot capture restart notice");
                } finally { g.ReleaseHdc(dc); }
            }
            image.Save(output, System.Drawing.Imaging.ImageFormat.Png);
            var paper = image.GetPixel(bounds.Right / 2, bounds.Bottom / 12);
            if (light ? paper.R < 240 : paper.R > 45) throw new Exception("Wrong theme");
            for (var y = bounds.Bottom * 3 / 4; y < bounds.Bottom; ++y) {
                int accentWidth = 0;
                for (var x = 0; x < bounds.Right; ++x) {
                    var pixel = image.GetPixel(x, y);
                    if (pixel.B - pixel.R > 60) ++accentWidth;
                }
                if (accentWidth > bounds.Right / 6) return;
            }
            throw new Exception("Missing activity indicator");
        }
    }
}
'@
foreach ($interrupt in 'window', 'owner') {
    $theme = if ($interrupt -eq 'window') { 'light' } else { 'dark' }
    if ($theme -eq 'light') { New-Item -ItemType File -Path $light | Out-Null }
    $owner = Start-Process -FilePath $OwnerExe -WindowStyle Hidden -PassThru
    $window = $null
    try {
        $timer = [Diagnostics.Stopwatch]::StartNew()
        do {
            $row = Get-CimInstance Win32_Process -Filter ("ParentProcessId={0} AND Name='rundll32.exe'" -f $owner.Id)
            if ($row) { $window = Get-Process -Id $row.ProcessId -ErrorAction SilentlyContinue }
            if ($window -and $window.MainWindowHandle -ne 0) { break }
            if ($owner.HasExited -or $timer.Elapsed.TotalSeconds -gt 12) { throw 'No status window under the private owner' }
            Start-Sleep -Milliseconds 40
        } while ($true)
        if ($window.MainWindowTitle -cne 'DeepSeek Harness Uncensored') { throw 'Incorrect taskbar title' }
        [RestartNotice]::Check($window.MainWindowHandle, (Join-Path (Split-Path $OwnerExe) "restart-$theme.png"), ($theme -eq 'light'))
        New-Item -ItemType File -Path $release | Out-Null
        while (-not (Test-Path -LiteralPath $released)) {
            if ($owner.HasExited -or $timer.Elapsed.TotalSeconds -gt 15) { throw 'Owner did not release its working directory' }
            Start-Sleep -Milliseconds 40
        }
        # The window is alive while the installer promotes the staged application.
        if ($window.HasExited) { throw 'Status process exited before directory replacement' }
        Move-Item -LiteralPath $installation -Destination $backup
        Move-Item -LiteralPath $backup -Destination $installation
        if ($window.HasExited) { throw 'Status process exited during directory replacement' }
        if ($interrupt -eq 'window') {
            $window.Kill()
            New-Item -ItemType File -Path $marker | Out-Null
            if (-not $owner.WaitForExit(5000) -or $owner.ExitCode -ne 0) { throw 'Window failure changed owner completion' }
        } else {
            $owner.Kill()
            if (-not $owner.WaitForExit(5000)) { throw 'Owner did not exit after termination' }
        }
        if (-not $window.WaitForExit(5000)) { throw 'The status window survived its owner' }
    } finally {
        if (-not $owner.HasExited) { $owner.Kill(); $owner.WaitForExit() }
        if ($window -and -not $window.HasExited) { $window.Kill(); $window.WaitForExit() }
        foreach ($file in @($marker, $release, $released, $light)) {
            if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
        }
        $owner.Dispose()
        if ($window) { $window.Dispose() }
    }
}
