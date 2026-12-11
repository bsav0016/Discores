# A pilot run of the new-course discovery search (docs/COURSE_DISCOVERY.md): for each state, asks Claude to search the open
# web for real disc golf courses that neither Overture, OSM nor Foursquare have found, with two independent sources
# required for anything it proposes. NOT a scheduled task yet and NOT wired into the nightly enrichment job - this is
# deliberately a manual, small-subset run so the results can be checked by eye before this ever runs unattended or covers
# every state. Nothing here writes to the database: each state gets a review file of proposed and dropped candidates; a
# proposed course still needs a human to decide, geocode precisely if needed, and load it the same way an Overture or OSM
# refresh is loaded (a hand-written SQL file run in the Supabase SQL editor).
#
# -Deep switches to discover-courses-deep-prompt.md: a second pass that works county by county and town by town instead
# of state-wide, for the courses a state-wide search misses entirely (a small town's course with no news coverage, only
# ever listed on its own town's parks page). Costs more per state, so it defaults to a higher budget. Always re-reads the
# state's current courses first (discover-courses.js known), so anything already loaded from an earlier pass is excluded.
#
#   powershell -File run-discover-courses.ps1 [-States HI,AK,ND,WY,RI] [-Deep] [-MaxBudgetUsd 2] [-WorkDir ...]
#
# Needs the `claude` CLI and the same public Supabase URL/anon key every other script here uses (app/eas.json covers it).
param(
    [string[]]$States = @('HI', 'AK', 'ND', 'WY', 'RI'),   # the pilot subset: the five US states with the fewest courses today,
                                                            # chosen to keep this first run small and cheap to check by eye
    [switch]$Deep,
    [double]$MaxBudgetUsd = $(if ($Deep) { 6 } else { 2 }),   # per state (one Claude call); a deep, county-by-county pass needs more turns
    [string]$WorkDir = (Join-Path $env:USERPROFILE 'discores-research')
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$scripts = Join-Path $repo 'app\scripts'
$run = Join-Path $WorkDir 'discover'
New-Item -ItemType Directory -Force -Path $run | Out-Null
$stamp = (Get-Date).ToString('yyyy-MM-dd') + $(if ($Deep) { '-deep' } else { '' })
$log = Join-Path $run "$stamp.log"
function Write-Log([string]$text) {
    $line = '{0:HH:mm:ss} {1}' -f (Get-Date), $text
    Add-Content -Path $log -Value $line -Encoding UTF8
    Write-Host $line
}

$claude = (Get-Command claude.cmd -ErrorAction SilentlyContinue).Source
if (-not $claude) { $claude = Join-Path $env:APPDATA 'npm\claude.cmd' }
if (-not (Test-Path $claude)) { throw 'The claude command was not found.' }
$promptFile = if ($Deep) { 'discover-courses-deep-prompt.md' } else { 'discover-courses-prompt.md' }
$template = Get-Content (Join-Path $scripts $promptFile) -Raw -Encoding UTF8

Write-Log "Starting a$(if ($Deep) { ' deep' } else { '' }) discovery pilot for: $($States -join ', ')"
foreach ($state in $States) {
    $state = $state.ToUpper()
    $known = & node (Join-Path $scripts 'discover-courses.js') known $state
    if ($LASTEXITCODE -ne 0) { Write-Log "${state}: could not read its current courses: $known"; continue }
    $prompt = $template.Replace('{{STATE}}', $state).Replace('{{KNOWN}}', $known)

    Push-Location $run   # an empty-ish folder: nothing for Claude to read or be confused by
    try {
        $answer = ($prompt | & $claude -p --tools 'WebSearch,WebFetch' --allowedTools 'WebSearch,WebFetch' --permission-mode dontAsk --strict-mcp-config `
                --disable-slash-commands --no-session-persistence --max-budget-usd $MaxBudgetUsd --output-format text) -join "`n"
        $claudeExit = $LASTEXITCODE
    } finally {
        Pop-Location
    }
    if ($claudeExit -ne 0) {
        Write-Log "${state}: Claude exited with code ${claudeExit}. $($answer.Substring(0, [Math]::Min(300, $answer.Length)))"
        if ($answer -match '(?i)session limit|usage limit|rate limit') { throw 'Claude usage limit reached; stopping so the rest of the pilot is not run against an exhausted budget.' }
        continue
    }
    $answerFile = Join-Path $run "$stamp-answer-$state.txt"
    Set-Content -Path $answerFile -Value $answer -Encoding UTF8

    $reviewFile = Join-Path $run "$stamp-review-$state.json"
    $result = & node (Join-Path $scripts 'discover-courses.js') review $state $answerFile $reviewFile
    if ($LASTEXITCODE -ne 0) { Write-Log "${state}: could not check the answer: $result"; continue }
    $summary = $result | ConvertFrom-Json
    Write-Log "${state}: $($summary.proposed) proposed, $($summary.dropped) dropped (answer: $answerFile, review: $reviewFile)"
}
Write-Log 'Pilot run done. Read each review file by hand before loading anything.'
