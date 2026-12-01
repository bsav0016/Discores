# One night's course research, run by a Windows Scheduled Task (see docs/COURSE_RESEARCH_LOCAL.md).
#
#   powershell -File run-nightly-research.ps1 [-Count 25] [-MaxBudgetUsd 6] [-Update] [-CoursesFile courses.json]
#
# What it does, in order:
#   1. (with -Update) brings this repository clone up to date;
#   2. asks the database for the next courses (they are marked as handed out) with node app/scripts/course-research.js next
#      (or, with -CoursesFile, uses the list of { id, name, area } in that file: for a hand-picked run, such as one state or country;
#      those courses are not marked as handed out, so mark them in course_research_tried yourself if they should not come up again);
#   3. runs Claude in print mode with ONLY the web search and page-reading tools (no shell, no files, no other connectors),
#      giving it the courses and app/scripts/course-research-prompt.md;
#   4. has node read the JSON list out of the answer, check it against the database's rules and submit it.
# So whatever a web page says, it can only change the findings, and those are checked twice (here and in the database).
# The research key is read by node from ~/.discores-research-key and never goes near Claude. Everything is logged to
# <WorkDir>\logs\<date>.log; logs older than 30 days are deleted.
param(
    [int]$Count = 25,
    [double]$MaxBudgetUsd = 6,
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
        & git -C $repo fetch --quiet origin main
        & git -C $repo merge --ff-only --quiet origin/main
        if ($LASTEXITCODE -ne 0) { throw 'Could not bring the repository up to date (git merge --ff-only failed).' }
        Write-Log 'Repository is up to date.'
    }

    # 2. The courses. The research key is read by node, not by this script.
    if ($CoursesFile) {
        $coursesJson = (Get-Content $CoursesFile -Raw -Encoding UTF8)
    } else {
        $coursesJson = (& node (Join-Path $repo 'app\scripts\course-research.js') next $Count) -join "`n"
        if ($LASTEXITCODE -ne 0) { throw "Could not fetch the courses: $coursesJson" }
    }
    $courses = $coursesJson | ConvertFrom-Json
    if (-not $courses -or @($courses).Count -eq 0) { Write-Log 'No courses left to research. Done.'; return }
    Write-Log ("Got {0} courses: {1}" -f @($courses).Count, ((@($courses) | ForEach-Object { $_.name }) -join '; '))

    # 3. Claude, with web tools only.
    $template = Get-Content (Join-Path $repo 'app\scripts\course-research-prompt.md') -Raw -Encoding UTF8
    $prompt = $template.Replace('{{COURSES}}', $coursesJson)
    $claude = (Get-Command claude.cmd -ErrorAction SilentlyContinue).Source
    if (-not $claude) { $claude = Join-Path $env:APPDATA 'npm\claude.cmd' }
    if (-not (Test-Path $claude)) { throw 'The claude command was not found.' }

    Push-Location $run   # an empty folder: nothing for Claude to read or be confused by
    try {
        # --allowedTools is what lets the two web tools run without a prompt; --permission-mode dontAsk denies anything else.
        $answer = ($prompt | & $claude -p --tools 'WebSearch,WebFetch' --allowedTools 'WebSearch,WebFetch' --permission-mode dontAsk --strict-mcp-config `
                --disable-slash-commands --no-session-persistence --max-budget-usd $MaxBudgetUsd --output-format text) -join "`n"
        if ($LASTEXITCODE -ne 0) { throw "Claude exited with code $LASTEXITCODE. Output: $($answer.Substring(0, [Math]::Min(500, $answer.Length)))" }
    } finally {
        Pop-Location
    }
    $answerFile = Join-Path $run ((Get-Date).ToString('yyyy-MM-dd') + '-answer.txt')
    Set-Content -Path $answerFile -Value $answer -Encoding UTF8
    Write-Log ("Claude answered ({0} characters), saved to {1}" -f $answer.Length, $answerFile)

    # 4. Read, check and submit the findings.
    $result = (& node (Join-Path $repo 'app\scripts\course-research.js') submit-answer $answerFile) -join "`n"
    if ($LASTEXITCODE -ne 0) { throw "Could not submit the findings: $result" }
    $summary = $result | ConvertFrom-Json
    $statuses = @($summary.results) | Group-Object { if ($_.status) { $_.status } elseif ($_.error) { 'error' } else { 'skipped' } } | ForEach-Object { "$($_.Name)=$($_.Count)" }
    Write-Log ("Sent {0} findings ({1}); dropped before sending: {2}" -f $summary.sent, ($statuses -join ', '), @($summary.dropped).Count)
    foreach ($d in @($summary.dropped)) { Write-Log ("  dropped: {0} {1}: {2}" -f $d.kind, $d.course_id, $d.problem) }
    Write-Log 'Done.'
} catch {
    Write-Log ("FAILED: " + $_.Exception.Message)
    exit 1
}
