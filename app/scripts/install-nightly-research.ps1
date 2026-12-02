# Sets up (or removes) the nightly course research on this computer. See docs/COURSE_RESEARCH_LOCAL.md.
#
#   powershell -File install-nightly-research.ps1 [-At 03:00] [-Count 100]    install or update the task
#   powershell -File install-nightly-research.ps1 -Remove                    remove the task
#
# It creates a Scheduled Task called "Discores course research" that runs for the current user, only while that user is
# logged on (so no password is stored), starts a missed run as soon as the computer is back, and gives each run two hours.
# The task runs run-nightly-research.ps1 from a dedicated clone of the repository in %USERPROFILE%\discores-research\repo
# (created on first install), updated from main at the start of every run.
param(
    [string]$At = '03:00',
    [int]$Count = 100,
    [switch]$Remove
)

$ErrorActionPreference = 'Stop'
$name = 'Discores course research'

if ($Remove) {
    Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
    Write-Host "Removed the task '$name'. The folder $env:USERPROFILE\discores-research is left in place."
    return
}

$work = Join-Path $env:USERPROFILE 'discores-research'
$repo = Join-Path $work 'repo'
New-Item -ItemType Directory -Force -Path $work | Out-Null
if (-not (Test-Path (Join-Path $repo '.git'))) {
    & git clone --quiet https://github.com/bsav0016/Discores.git $repo
    if ($LASTEXITCODE -ne 0) { throw 'git clone failed.' }
}
& git -C $repo fetch --quiet origin main
& git -C $repo checkout --quiet main
& git -C $repo merge --ff-only --quiet origin/main
if ($LASTEXITCODE -ne 0) { throw 'Could not update the clone.' }

$script = Join-Path $repo 'app\scripts\run-nightly-research.ps1'
if (-not (Test-Path $script)) { throw "Not found: $script. Is the nightly research merged into main?" }
if (-not (Test-Path (Join-Path $env:USERPROFILE '.discores-research-key'))) {
    Write-Warning 'There is no research key at ~/.discores-research-key yet; the task will fail until it is there.'
}

$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
    -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`" -Count $Count -Update"
$trigger = New-ScheduledTaskTrigger -Daily -At $At
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Hours 2) -RunOnlyIfNetworkAvailable -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Principal $principal `
    -Description 'Researches a few disc golf courses a night for Discores (see docs/COURSE_RESEARCH_LOCAL.md in the Discores repository).' -Force | Out-Null

$info = Get-ScheduledTask -TaskName $name | Get-ScheduledTaskInfo
Write-Host "Installed '$name': every day at $At, $Count courses a night. Next run: $($info.NextRunTime)"
Write-Host "Logs: $work\logs. Run it now with: Start-ScheduledTask -TaskName '$name'"
