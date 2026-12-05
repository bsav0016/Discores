<#
Captures the watch screens in the Connect IQ simulator, one picture per screen, without pressing any buttons.

  .\tools\screenshot.ps1                                   every screen on the Fenix 7
  .\tools\screenshot.ps1 -Device instinct2 -State scored   one screen on another device

How it works: it builds a copy of the app whose "DemoState" string names a screen (Demo.mc opens on it; release builds leave Demo
out), loads it into the simulator, and saves a picture of the simulator window only (not the desktop) to bin\screens.
Needs the same setup as build.ps1 (SDK, Java, CIQ_DEVELOPER_KEY).

States: start, saved, first, unscored, scored, twodigit, last, discard, finish, summary, summary-partial, tracking
#>
param(
    [string]$Device = "fenix7",
    [string[]]$State = @("start", "saved", "first", "unscored", "scored", "twodigit", "last", "discard", "finish", "summary", "summary-partial", "tracking"),
    [string]$Out = "bin\screens"
)
$ErrorActionPreference = "Stop"
# "-File" passes a comma list as one string, so split it here
$State = @($State | ForEach-Object { $_ -split "," } | Where-Object { $_ })
$garmin = Split-Path $PSScriptRoot -Parent
$sdk = (Get-Content "$env:APPDATA\Garmin\ConnectIQ\current-sdk.cfg" -Raw).Trim()
$java = if ($env:JAVA_HOME) { "$env:JAVA_HOME\bin\java.exe" } else { (Get-Command java -ErrorAction Stop).Source }

Add-Type -AssemblyName System.Drawing
Add-Type @"
using System; using System.Runtime.InteropServices;
public class SimWindow {
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
}
"@

New-Item -ItemType Directory -Force (Join-Path $garmin $Out) | Out-Null
foreach ($s in $State) {
    # a resource folder that sets the DemoState string, and a jungle that adds it to this device's resources
    $res = Join-Path $garmin "bin\demo-$s"
    New-Item -ItemType Directory -Force $res | Out-Null
    Set-Content -Path (Join-Path $res "strings.xml") -Encoding UTF8 -Value "<strings><string id=`"DemoState`">$s</string></strings>"
    $jungle = Join-Path $garmin "bin\demo-$s.jungle"
    Set-Content -Path $jungle -Encoding ASCII -Value @(
        "$Device.resourcePath = `$($Device.resourcePath);demo-$s")
    $prg = "bin\demo-$Device-$s.prg"
    & (Join-Path $garmin "build.ps1") -Device $Device -Jungle "monkey.jungle;bin/demo-$s.jungle" -Output $prg | Out-Null
    if ($LASTEXITCODE -ne 0 -and $null -ne $LASTEXITCODE) { throw "Build failed for $s" }

    if (-not (Get-Process simulator -ErrorAction SilentlyContinue)) {
        Start-Process "$sdk\bin\simulator.exe" -WorkingDirectory "$sdk\bin"; Start-Sleep 6
    }
    Get-CimInstance Win32_Process -Filter "Name='java.exe'" | Where-Object { $_.CommandLine -match 'MonkeyDoDeux' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
    # each load leaves its own shell.exe running; they pile up and slow the simulator
    Get-Process shell -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$sdk*" } | Stop-Process -Force
    $log =Join-Path $env:TEMP ("ciq-shot-" + [guid]::NewGuid().ToString("N") + ".log")
    $null = Start-Process $java -WindowStyle Hidden -RedirectStandardOutput $log -ArgumentList @("-classpath", "`"$sdk\bin\monkeybrains.jar`"", "com.garmin.monkeybrains.monkeydodeux.MonkeyDoDeux",
        "-f", "`"$(Join-Path $garmin $prg)`"", "-d", $Device, "-s", "`"$sdk\bin\shell.exe`"")
    Start-Sleep 9
    # a crash shows on screen only as a small "IQ!" icon, so read the loader's output and fail on it
    $loaderOutput = (Get-Content $log -ErrorAction SilentlyContinue) -join "`n"
    if ($loaderOutput -match "crash|Error:") { throw "The app crashed on '$s' ($Device):`n$loaderOutput" }

    # only the simulator's own window is captured
    $sim = Get-Process simulator | Select-Object -First 1
    $r = New-Object SimWindow+RECT
    [SimWindow]::GetWindowRect($sim.MainWindowHandle, [ref]$r) | Out-Null
    $bmp = New-Object System.Drawing.Bitmap ($r.R - $r.L), ($r.B - $r.T)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $dc = $g.GetHdc(); [SimWindow]::PrintWindow($sim.MainWindowHandle, $dc, 2) | Out-Null; $g.ReleaseHdc($dc)
    $file = Join-Path $garmin "$Out\$Device-$s.png"
    $bmp.Save($file)
    Write-Host "saved $file"
}
Get-CimInstance Win32_Process -Filter "Name='java.exe'" | Where-Object { $_.CommandLine -match 'MonkeyDoDeux' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Get-Process shell -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$sdk*" } | Stop-Process -Force
