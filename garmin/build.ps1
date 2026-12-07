<#
Builds the Discores Garmin watch app with the Connect IQ SDK, can run it in the simulator, and runs the unit tests.

  .\build.ps1                    build for the default device (Debug)
  .\build.ps1 -Run               build, then start the simulator and load the app
  .\build.ps1 -Device fenix7pro  build for another device in the manifest
  .\build.ps1 -All               build for every device in the manifest, and fail if any one fails
  .\build.ps1 -Test              build a test build, run the unit tests in the simulator, and fail on any FAIL
  .\build.ps1 -Release -Device vivoactive4   build the file to copy onto a real watch (bin\release\Discores-vivoactive4.prg)
  .\build.ps1 -Export            build the one file for the Connect IQ Store, for every device (bin\release\Discores.iq)

Needs: the Connect IQ SDK (installed with the SDK Manager), Java 17+ on PATH or in JAVA_HOME,
and a developer key. The key is NOT in this repo; set CIQ_DEVELOPER_KEY to its path.
Written to work when the SDK path has spaces (the SDK's own .bat wrappers do not).
-Jungle and -Output are used by tools\screenshot.ps1 to build a copy that opens on a chosen screen.
#>
param(
    [string]$Device = "fenix7",
    [switch]$All,
    [switch]$Test,
    [switch]$Release,
    [switch]$Export,
    [switch]$Run,
    [string]$Jungle = "monkey.jungle",
    [string]$Output = ""
)
$ErrorActionPreference = "Stop"

$sdk = (Get-Content "$env:APPDATA\Garmin\ConnectIQ\current-sdk.cfg" -Raw).Trim()
if (-not (Test-Path "$sdk\bin\monkeybrains.jar")) { throw "Connect IQ SDK not found at '$sdk'. Install it with the SDK Manager." }

$java = if ($env:JAVA_HOME) { "$env:JAVA_HOME\bin\java.exe" } else { (Get-Command java -ErrorAction Stop).Source }
$key = $env:CIQ_DEVELOPER_KEY
if (-not $key -or -not (Test-Path $key)) { throw "Set CIQ_DEVELOPER_KEY to the path of your developer_key.der (kept outside the repo)." }

# Compiles for one device. Returns $true only if there was no error AND no warning: the compiler only warns about some real
# problems (an unknown device id, a mis-sized icon) and still says BUILD SUCCESSFUL.
function Build-One([string]$id, [string]$out, [string[]]$extra = @()) {
    # the compiler writes warnings to stderr; with 'Stop' PowerShell would turn the first one into a crash instead of reporting it
    $previous = $ErrorActionPreference; $ErrorActionPreference = "Continue"
    # the -D options are quoted because Windows PowerShell 5.1 splits them at the dot otherwise
    $lines = & $java -Xms1g '-Dfile.encoding=UTF-8' '-Dapple.awt.UIElement=true' -jar "$sdk\bin\monkeybrains.jar" `
        -d $id -f $Jungle -o $out -y $key -w -l 3 @extra 2>&1 | ForEach-Object { "$_" }
    $exit = $LASTEXITCODE; $ErrorActionPreference = $previous
    $lines | ForEach-Object { Write-Host $_ }
    return ($exit -eq 0 -and -not ($lines -match 'WARNING|ERROR'))
}

function Start-Simulator() {
    if (-not (Get-Process simulator -ErrorAction SilentlyContinue)) {
        Start-Process "$sdk\bin\simulator.exe" -WorkingDirectory "$sdk\bin"
        Start-Sleep -Seconds 6
    }
}

# Stops an earlier app load, so the simulator is free to load another one.
function Stop-Loader() {
    Get-CimInstance Win32_Process -Filter "Name='java.exe'" |
        Where-Object { $_.CommandLine -match 'MonkeyDoDeux' } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
    # each load leaves its own shell.exe running; they pile up and slow the simulator
    Get-Process shell -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$sdk*" } | Stop-Process -Force
}

function Start-Loader([string]$prg, [string]$id, [string[]]$extra = @(), [string]$log = $null) {
    $arguments = @("-classpath", "`"$sdk\bin\monkeybrains.jar`"", "com.garmin.monkeybrains.monkeydodeux.MonkeyDoDeux",
        "-f", "`"$prg`"", "-d", $id, "-s", "`"$sdk\bin\shell.exe`"") + $extra
    if ($log) {
        return Start-Process $java -ArgumentList $arguments -PassThru -WindowStyle Hidden -RedirectStandardOutput $log
    }
    return Start-Process $java -ArgumentList $arguments -PassThru -WindowStyle Hidden
}

Push-Location $PSScriptRoot
try {
    New-Item -ItemType Directory -Force bin | Out-Null

    if ($All) {
        $ids = ([xml](Get-Content manifest.xml)).GetElementsByTagName("iq:product") | ForEach-Object { $_.GetAttribute("id") }
        $failed = @()
        foreach ($id in $ids) {
            if (Build-One $id "bin\Discores-$id.prg") { Write-Host "ok      $id" } else { Write-Host "FAILED  $id"; $failed += $id }
        }
        if ($failed.Count) { throw "Build failed for: $($failed -join ', ')" }
        Write-Host "All $($ids.Count) devices build."
        return
    }

    if ($Test) {
        # a test build includes the (:test) functions, which a normal build leaves out
        $prg = Join-Path $PSScriptRoot "bin\Discores-test-$Device.prg"
        if (-not (Build-One $Device $prg @("-t"))) { throw "Test build failed." }
        Start-Simulator
        Stop-Loader
        $log = Join-Path $env:TEMP ("ciq-tests-" + [guid]::NewGuid().ToString("N") + ".log")
        $p = Start-Loader $prg $Device @("-t") $log
        if (-not $p.WaitForExit(120000)) { Stop-Process -Id $p.Id -Force; throw "The tests did not finish in 2 minutes." }
        $lines = Get-Content $log
        $lines | ForEach-Object { Write-Host $_ }
        # Garmin's own summary line, e.g. "PASSED (passed=13, failed=0, errors=0)"
        $summary = $lines | Where-Object { $_ -match '^(PASSED|FAILED) \(passed=(\d+), failed=(\d+), errors=(\d+)\)' } | Select-Object -Last 1
        if (-not $summary) { throw "The test run did not print a summary, so nothing can be trusted." }
        $null = $summary -match 'passed=(\d+), failed=(\d+), errors=(\d+)'
        $passed = [int]$Matches[1]; $failedTests = [int]$Matches[2]; $errored = [int]$Matches[3]
        Write-Host "$passed passed, $failedTests failed, $errored errors"
        if ($passed -eq 0) { throw "No tests ran." }
        if ($failedTests -gt 0 -or $errored -gt 0) { throw "$($failedTests + $errored) test(s) failed." }
        return
    }

    if ($Export) {
        # the Store takes one .iq package that holds the release build for every device in the manifest
        New-Item -ItemType Directory -Force bin\release | Out-Null
        $iq = "bin\release\Discores.iq"
        $previous = $ErrorActionPreference; $ErrorActionPreference = "Continue"
        $lines = & $java -Xms1g '-Dfile.encoding=UTF-8' '-Dapple.awt.UIElement=true' -jar "$sdk\bin\monkeybrains.jar" `
            -e -r -f $Jungle -o $iq -y $key -w -l 3 2>&1 | ForEach-Object { "$_" }
        $exit = $LASTEXITCODE; $ErrorActionPreference = $previous
        $lines | ForEach-Object { Write-Host $_ }
        if ($exit -ne 0 -or ($lines -match 'WARNING|ERROR') -or -not (Test-Path $iq)) { throw "Export failed." }
        Write-Host "Built $PSScriptRoot\$iq ($([math]::Round((Get-Item $iq).Length / 1KB)) KB)"
        return
    }

    if ($Release) {
        # a release build leaves out the debug-only code (Demo.mc) and the debug data, so it is the one to put on a watch
        New-Item -ItemType Directory -Force bin\release | Out-Null
        $prg = "bin\release\Discores-$Device.prg"
        if (-not (Build-One $Device $prg @("-r"))) { throw "Release build failed." }
        Write-Host "Built $PSScriptRoot\$prg"
        return
    }

    $prg = if ($Output) { $Output } else { "bin\Discores-$Device.prg" }
    if (-not (Build-One $Device $prg)) { throw "Build failed." }

    if ($Run) {
        Start-Simulator
        Stop-Loader
        & $java -classpath "$sdk\bin\monkeybrains.jar" com.garmin.monkeybrains.monkeydodeux.MonkeyDoDeux `
            -f $prg -d $Device -s "$sdk\bin\shell.exe"
    }
} finally { Pop-Location }
