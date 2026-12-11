# Sets up (or removes) the nightly course DISCOVERY on this computer - a separate Scheduled Task from "Discores
# course research" (install-nightly-research.ps1), since discovery asserts a brand-new course exists rather than
# confirming a fact about one already known, and runs its own script with its own budget and schedule.
#
#   powershell -File install-nightly-discovery.ps1 [-At 02:00] [-StatesPerNight 2]    install or update the task
#   powershell -File install-nightly-discovery.ps1 -Remove                           remove the task
#
# It creates a Scheduled Task called "Discores course discovery" that runs for the current user, only while that user
# is logged on (so no password is stored), starts a missed run as soon as the computer is back, and gives each run two
# hours. The task runs run-nightly-discovery.ps1 from the same dedicated repository clone the research task uses
# (%USERPROFILE%\discores-research\repo, created on first install if neither task has run yet), updated from main at
# the start of every run, and pushes straight to production with the Supabase CLI already authenticated on this
# machine - there is no separate key for this task the way the research job has one.
param(
    [string]$At = '02:00',
    [int]$StatesPerNight = 2,
    [switch]$Remove
)

$ErrorActionPreference = 'Stop'
$name = 'Discores course discovery'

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

$script = Join-Path $repo 'app\scripts\run-nightly-discovery.ps1'
if (-not (Test-Path $script)) { throw "Not found: $script. Is nightly discovery merged into main?" }
& npx --yes supabase projects list | Out-Null   # no 2>&1: see run-nightly-discovery.ps1's note on $ErrorActionPreference='Stop' + native-command stderr
if ($LASTEXITCODE -ne 0) { Write-Warning 'The Supabase CLI does not look authenticated on this machine yet; the task will fail to push until `supabase login` has been run as this user.' }

$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
    -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`" -StatesPerNight $StatesPerNight -Update"
$trigger = New-ScheduledTaskTrigger -Daily -At $At
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Hours 2) -RunOnlyIfNetworkAvailable -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Principal $principal `
    -Description 'Searches the web for new disc golf courses a few states a night and pushes well-sourced, well-geocoded finds straight to production (see app/scripts/run-nightly-discovery.ps1 in the Discores repository).' -Force | Out-Null

$info = Get-ScheduledTask -TaskName $name | Get-ScheduledTaskInfo
Write-Host "Installed '$name': every day at $At, $StatesPerNight state(s) a night. Next run: $($info.NextRunTime)"
Write-Host "Logs: $work\discover\nightly-<date>.log. Rotation state: $work\discovery-rotation.json. Run it now with: Start-ScheduledTask -TaskName '$name'"
