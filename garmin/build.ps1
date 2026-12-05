<#
Builds the Discores Garmin watch app with the Connect IQ SDK, and can run it in the simulator.

  .\build.ps1                    build for the default device (Debug)
  .\build.ps1 -Run               build, then start the simulator and load the app
  .\build.ps1 -Device fenix7pro  build for another device

Needs: the Connect IQ SDK (installed with the SDK Manager), Java 17+ on PATH or in JAVA_HOME,
and a developer key. The key is NOT in this repo; set CIQ_DEVELOPER_KEY to its path.
Written to work when the SDK path has spaces (the SDK's own .bat wrappers do not).
#>
param(
    [string]$Device = "fenix7",
    [switch]$Run
)
$ErrorActionPreference = "Stop"

$sdk = (Get-Content "$env:APPDATA\Garmin\ConnectIQ\current-sdk.cfg" -Raw).Trim()
if (-not (Test-Path "$sdk\bin\monkeybrains.jar")) { throw "Connect IQ SDK not found at '$sdk'. Install it with the SDK Manager." }

$java = if ($env:JAVA_HOME) { "$env:JAVA_HOME\bin\java.exe" } else { (Get-Command java -ErrorAction Stop).Source }
$key = $env:CIQ_DEVELOPER_KEY
if (-not $key -or -not (Test-Path $key)) { throw "Set CIQ_DEVELOPER_KEY to the path of your developer_key.der (kept outside the repo)." }

Push-Location $PSScriptRoot
try {
    New-Item -ItemType Directory -Force bin | Out-Null
    # the -D options are quoted because Windows PowerShell 5.1 splits them at the dot otherwise
    & $java -Xms1g '-Dfile.encoding=UTF-8' '-Dapple.awt.UIElement=true' -jar "$sdk\bin\monkeybrains.jar" `
        -d $Device -f monkey.jungle -o bin\Discores.prg -y $key -w -l 3
    if ($LASTEXITCODE -ne 0) { throw "Build failed." }

    if ($Run) {
        if (-not (Get-Process simulator -ErrorAction SilentlyContinue)) {
            Start-Process "$sdk\bin\simulator.exe" -WorkingDirectory "$sdk\bin"
            Start-Sleep -Seconds 6
        }
        & $java -classpath "$sdk\bin\monkeybrains.jar" com.garmin.monkeybrains.monkeydodeux.MonkeyDoDeux `
            -f bin\Discores.prg -d $Device -s "$sdk\bin\shell.exe"
    }
} finally { Pop-Location }
