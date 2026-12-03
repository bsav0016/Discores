# One night's course research, run by a Windows Scheduled Task (see docs/COURSE_RESEARCH_LOCAL.md).
#
#   powershell -File run-nightly-research.ps1 [-Count 100] [-BatchSize 2] [-MaxBudgetUsd 2] [-Update] [-CoursesFile courses.json]
#
# What it does, in order:
#   1. (with -Update) brings this repository clone up to date;
#   2. asks the database for the next courses (they are marked as handed out) with node app/scripts/course-research.js next
#      (or, with -CoursesFile, uses the list of { id, name, area } in that file: for a hand-picked run, such as one state or country;
#      those courses are not marked as handed out, so mark them in course_research_tried yourself if they should not come up again);
#   3. runs Claude in print mode with ONLY the web search and page-reading tools (no shell, no files, no other connectors),
#      giving it a few courses at a time (-BatchSize) and app/scripts/course-research-prompt.md. Small batches matter: given 25
#      courses at once Claude skims (about 20 seconds, a finding or two), given 2 it searches and reads properly;
#   4. has node read the JSON list out of each answer, check it against the database's rules and submit it.
# So whatever a web page says, it can only change the findings, and those are checked twice (here and in the database).
# The research key is read by node from ~/.discores-research-key and never goes near Claude. Everything is logged to
# <WorkDir>\logs\<date>.log; logs older than 30 days are deleted.
param(
    [int]$Count = 100,
    [int]$BatchSize = 2,
    [double]$MaxBudgetUsd = 2,   # per Claude call (one batch)
    [string]$CoursesFile = '',
    [string]$WorkDir = (Join-Path $env:USERPROFILE 'discores-research'),
    [switch]$Update
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$logs = Join-Path $WorkDir 'logs'
$run = Join-Path $WorkDir 'run'
New-Item -ItemType Directory -Force -Path $logs, $run | Out-Null
$log = Join-Path $logs ((Get-Date).ToString('yyyy-MM-dd') + '.log')

function Write-Log([string]$text) {
    $line = '{0:HH:mm:ss} {1}' -f (Get-Date), $text
    Add-Content -Path $log -Value $line -Encoding UTF8
    Write-Host $line
}

try {
    Write-Log "Starting: $Count courses, repository $repo"
    Get-ChildItem $logs -Filter '*.log' | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-30) } | Remove-Item -Force

    if ($Update) {
        $before = (& git -C $repo rev-parse HEAD)
        & git -C $repo fetch --quiet origin main
        & git -C $repo merge --ff-only --quiet origin/main
        if ($LASTEXITCODE -ne 0) { throw 'Could not bring the repository up to date (git merge --ff-only failed).' }
        $after = (& git -C $repo rev-parse HEAD)
        Write-Log 'Repository is up to date.'
        # This script was already read from disk before the update, so a new version would only take effect tomorrow night.
        # When the update changed anything, start the updated script now (without -Update, so it cannot loop) and stop here.
        if ($before -ne $after) {
            Write-Log 'The repository changed: running the updated script.'
            $again = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $PSCommandPath, '-Count', $Count, '-BatchSize', $BatchSize,
                '-MaxBudgetUsd', $MaxBudgetUsd, '-WorkDir', $WorkDir)
            if ($CoursesFile) { $again += @('-CoursesFile', $CoursesFile) }
            & powershell.exe @again
            exit $LASTEXITCODE
        }
    }

    # 3. Claude is run with web tools only, a few courses at a time; the answers are read, checked and submitted (step 4).
    $template = Get-Content (Join-Path $repo 'app\scripts\course-research-prompt.md') -Raw -Encoding UTF8
    $claude = (Get-Command claude.cmd -ErrorAction SilentlyContinue).Source
    if (-not $claude) { $claude = Join-Path $env:APPDATA 'npm\claude.cmd' }
    if (-not (Test-Path $claude)) { throw 'The claude command was not found.' }
    $stamp = (Get-Date).ToString('yyyy-MM-dd')
    $sent = 0; $dropped = 0; $failedBatches = 0; $statusCounts = @{}; $batchNo = 0

    # 2. The courses, ten at a time (the database hands out at most 50 per call, and courses it has handed out are never offered
    #    again, so asking in small chunks means a run that stops early, for example at Claude's usage limit, loses at most ten).
    #    The research key is read by node, not by this script.
    $remaining = $Count
    while ($true) {
        if ($CoursesFile) {
            $coursesJson = (Get-Content $CoursesFile -Raw -Encoding UTF8)
        } else {
            if ($remaining -le 0) { break }
            $ask = [Math]::Min($remaining, 10)
            $remaining -= $ask
            $coursesJson = (& node (Join-Path $repo 'app\scripts\course-research.js') next $ask) -join "`n"
            if ($LASTEXITCODE -ne 0) { throw "Could not fetch the courses: $coursesJson" }
        }
        $courses = $coursesJson | ConvertFrom-Json
        if (-not $courses -or @($courses).Count -eq 0) { Write-Log 'No courses left to research.'; break }
        # Courses that are not (yet) real, playable courses are not worth a search.
        $courses = @($courses | Where-Object { $_.name -notmatch '(?i)planned|proposed|no infrastructure|pop-?up|temporary' })
        if ($courses.Count -eq 0) { if ($CoursesFile) { break } else { continue } }
        Write-Log ("Got {0} courses: {1}" -f @($courses).Count, ((@($courses) | ForEach-Object { $_.name }) -join '; '))
        $list = @($courses)
        for ($i = 0; $i -lt $list.Count; $i += $BatchSize) {
            $batchNo++; $n = $batchNo
            $batch = @($list[$i..([Math]::Min($i + $BatchSize, $list.Count) - 1)])
            $batchJson = $batch | ConvertTo-Json -Depth 4
            if ($batch.Count -eq 1) { $batchJson = "[$batchJson]" }
            $prompt = $template.Replace('{{COURSES}}', $batchJson)
            Push-Location $run   # an empty folder: nothing for Claude to read or be confused by
            try {
                # --allowedTools is what lets the two web tools run without a prompt; --permission-mode dontAsk denies anything else.
                $answer = ($prompt | & $claude -p --tools 'WebSearch,WebFetch' --allowedTools 'WebSearch,WebFetch' --permission-mode dontAsk --strict-mcp-config `
                        --disable-slash-commands --no-session-persistence --max-budget-usd $MaxBudgetUsd --output-format text) -join "`n"
                $claudeExit = $LASTEXITCODE
            } finally {
                Pop-Location
            }
            if ($claudeExit -ne 0) {
                $failedBatches++
                Write-Log ("Batch {0}: Claude exited with code {1}. {2}" -f $n, $claudeExit, $answer.Substring(0, [Math]::Min(300, $answer.Length)))
                if ($answer -match '(?i)session limit|usage limit|rate limit') { throw 'Claude usage limit reached; stopping so no more courses are handed out and lost.' }
                continue
            }
            $answerFile = Join-Path $run ("$stamp-answer-$n.txt")
            Set-Content -Path $answerFile -Value $answer -Encoding UTF8
            $result = (& node (Join-Path $repo 'app\scripts\course-research.js') submit-answer $answerFile) -join "`n"
            if ($LASTEXITCODE -ne 0) {
                $failedBatches++
                Write-Log "Batch ${n}: could not submit the findings: $result"
                continue
            }
            $summary = $result | ConvertFrom-Json
            foreach ($r in @($summary.results)) {
                $key = if ($r.status) { $r.status } elseif ($r.error) { 'error' } else { 'skipped' }
                $statusCounts[$key] = 1 + [int]$statusCounts[$key]
            }
            $sent += $summary.sent
            $dropped += @($summary.dropped).Count
            Write-Log ("Batch {0}: {1} courses, {2} findings sent, {3} dropped (answer in {4})" -f $n, $batch.Count, $summary.sent, @($summary.dropped).Count, $answerFile)
            foreach ($d in @($summary.dropped)) { Write-Log ("  dropped: {0} {1}: {2}" -f $d.kind, $d.course_id, $d.problem) }
        }
        if ($CoursesFile) { break }
    }
    $statuses = ($statusCounts.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" }) -join ', '
    Write-Log ("Total: {0} findings sent ({1}); {2} dropped before sending; {3} of {4} batches failed" -f $sent, $statuses, $dropped, $failedBatches, $batchNo)
    if ($failedBatches -gt 0 -and $failedBatches -ge $batchNo) { throw 'Every batch failed.' }
    Write-Log 'Done.'
} catch {
    Write-Log ("FAILED: " + $_.Exception.Message)
    exit 1
}
