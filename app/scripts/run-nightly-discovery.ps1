# One night's course DISCOVERY, run by a Windows Scheduled Task (see install-nightly-discovery.ps1). This is a
# separate task from "Discores course research" (run-nightly-research.ps1): that job confirms facts about courses
# already known, a lower-trust operation that has always written straight to the database; this one asserts a
# course exists at all, which is why it went through weeks of hand-checking before being automated at all, and why
# it still applies every guard that checking turned up (the strict geocode-trust rule, the not-yet-open check, the
# US-only position filter) in code rather than trusting the model.
#
#   powershell -File run-nightly-discovery.ps1 [-StatesPerNight 2] [-MaxBudgetUsd 2] [-RemoteRef ygewircfvsadazpwxquv] [-Update]
#
# What it does, each night, for the -StatesPerNight states least recently covered (tracked in <WorkDir>\discovery-rotation.json,
# so every state gets revisited periodically rather than run once and never again - a real finding from testing this by
# hand: re-running Kentucky's deep pass days later found 3 candidates dropped the first time for weak sourcing, now
# sourced well enough, simply because the web's own citation coverage had caught up):
#   1. (with -Update) brings this repository clone up to date.
#   2. Runs the shallow (state-wide) pass, then the deep (county-by-county) pass, each through discover-courses.js review -
#      the deep pass's "already known" list includes the shallow pass's own proposed candidates, so the model itself
#      avoids re-proposing them before code even has to catch it.
#   3. Merges both passes' proposed candidates and geocodes every one of them (discover-courses.js geocode): a real
#      position from its address or name, resolved in code under the same strict trust rule used by hand all day, or
#      no position at all - never a guess. A likely duplicate once a real position is known is dropped here too.
#   4. Builds one SQL file (discover-courses.js build-sql) and pushes it straight to production with the Supabase CLI.
#   5. Updates the rotation file and logs everything to <WorkDir>\discover\nightly-<date>.log.
param(
    [int]$StatesPerNight = 2,
    [double]$MaxBudgetUsd = 2,   # per Claude call (one state, one pass)
    [string]$RemoteRef = 'ygewircfvsadazpwxquv',
    [string]$WorkDir = (Join-Path $env:USERPROFILE 'discores-research'),
    [switch]$Update
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$scripts = Join-Path $repo 'app\scripts'
$run = Join-Path $WorkDir 'discover'
New-Item -ItemType Directory -Force -Path $run | Out-Null
$stamp = (Get-Date).ToString('yyyy-MM-dd')
$log = Join-Path $run "nightly-$stamp.log"

function Write-Log([string]$text) {
    $line = '{0:HH:mm:ss} {1}' -f (Get-Date), $text
    Add-Content -Path $log -Value $line -Encoding UTF8
    Write-Host $line
}

# Writes JSON without a byte-order mark, unlike Set-Content -Encoding UTF8 on Windows PowerShell 5.1 (what the
# Scheduled Task actually runs) - needed for the one place this script writes a JSON file Node then has to read back.
function Write-NoBomJson([string]$path, $obj) {
    [System.IO.File]::WriteAllText($path, ($obj | ConvertTo-Json -Depth 6), [System.Text.UTF8Encoding]::new($false))
}

# Every US state and territory this project tracks courses in (2-letter postal codes). DC is included; add others here
# if Discores starts tracking them.
$allStates = @(
    'AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI',
    'MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT',
    'VT','VA','WA','WV','WI','WY','DC'
)

try {
    if ($Update) {
        & git -C $repo fetch --quiet origin main
        & git -C $repo merge --ff-only --quiet origin/main
        if ($LASTEXITCODE -ne 0) { throw 'Could not bring the repository up to date (git merge --ff-only failed).' }
        Write-Log 'Repository is up to date.'
    }

    # Windows PowerShell 5.1 (what the Scheduled Task actually runs) has no -AsHashtable on ConvertFrom-Json, so the
    # saved PSCustomObject is converted into a real Hashtable by hand - needed because a PSCustomObject can't have a
    # brand-new property added to it just by indexing, the way $rotation[$state] = ... below needs.
    $rotationFile = Join-Path $WorkDir 'discovery-rotation.json'
    $rotation = @{}
    if (Test-Path $rotationFile) {
        $saved = Get-Content $rotationFile -Raw -Encoding UTF8 | ConvertFrom-Json
        foreach ($prop in $saved.PSObject.Properties) { $rotation[$prop.Name] = $prop.Value }
    }
    # Never-run states (not yet a key in $rotation) sort first, oldest-first after that, alphabetical as the final tiebreak.
    $ordered = $allStates | Sort-Object -Property @(
        { if ($rotation.ContainsKey($_)) { [datetime]$rotation[$_] } else { [datetime]::MinValue } },
        { $_ }
    )
    $states = $ordered | Select-Object -First $StatesPerNight
    Write-Log "Tonight's states (least recently covered first): $($states -join ', ')"

    $claude = (Get-Command claude.cmd -ErrorAction SilentlyContinue).Source
    if (-not $claude) { $claude = Join-Path $env:APPDATA 'npm\claude.cmd' }
    if (-not (Test-Path $claude)) { throw 'The claude command was not found.' }
    $shallowTemplate = Get-Content (Join-Path $scripts 'discover-courses-prompt.md') -Raw -Encoding UTF8
    $deepTemplate = Get-Content (Join-Path $scripts 'discover-courses-deep-prompt.md') -Raw -Encoding UTF8

    function Invoke-Claude([string]$prompt, [double]$budget) {
        Push-Location $run
        try {
            return (($prompt | & $claude -p --tools 'WebSearch,WebFetch' --allowedTools 'WebSearch,WebFetch' --permission-mode dontAsk --strict-mcp-config `
                --disable-slash-commands --no-session-persistence --max-budget-usd $budget --output-format text) -join "`n")
        } finally {
            Pop-Location
        }
    }

    $totalAdded = 0
    foreach ($state in $states) {
        Write-Log "=== $state ==="
        $known = & node (Join-Path $scripts 'discover-courses.js') known $state
        if ($LASTEXITCODE -ne 0) { Write-Log "${state}: could not read its current courses, skipping: $known"; continue }

        $shallowAnswer = Invoke-Claude ($shallowTemplate.Replace('{{STATE}}', $state).Replace('{{KNOWN}}', $known)) $MaxBudgetUsd
        $shallowAnswerFile = Join-Path $run "$stamp-nightly-$state-shallow-answer.txt"
        Set-Content -Path $shallowAnswerFile -Value $shallowAnswer -Encoding UTF8
        $shallowReviewFile = Join-Path $run "$stamp-nightly-$state-shallow-review.json"
        $shallowResult = & node (Join-Path $scripts 'discover-courses.js') review $state $shallowAnswerFile $shallowReviewFile
        if ($LASTEXITCODE -ne 0) { Write-Log "${state}: shallow pass review failed, skipping: $shallowResult"; continue }
        $shallowReview = Get-Content $shallowReviewFile -Raw -Encoding UTF8 | ConvertFrom-Json
        Write-Log "${state}: shallow pass proposed $(@($shallowReview.proposed).Count), dropped $(@($shallowReview.dropped).Count)"

        # The deep pass's own "already known" list includes the shallow pass's proposals, so the model avoids
        # re-proposing them itself before the merge-and-geocode step below even has to catch it.
        $knownForDeep = (@(($known | ConvertFrom-Json)) + @($shallowReview.proposed)) | ConvertTo-Json -Depth 6
        $deepAnswer = Invoke-Claude ($deepTemplate.Replace('{{STATE}}', $state).Replace('{{KNOWN}}', $knownForDeep)) ($MaxBudgetUsd * 3)
        $deepAnswerFile = Join-Path $run "$stamp-nightly-$state-deep-answer.txt"
        Set-Content -Path $deepAnswerFile -Value $deepAnswer -Encoding UTF8
        $deepReviewFile = Join-Path $run "$stamp-nightly-$state-deep-review.json"
        $deepResult = & node (Join-Path $scripts 'discover-courses.js') review $state $deepAnswerFile $deepReviewFile
        if ($LASTEXITCODE -ne 0) {
            Write-Log "${state}: deep pass review failed, continuing with the shallow pass alone: $deepResult"
            # The review command never got to write $deepReviewFile - the merge step below still needs a valid file
            # there (same shape, just empty) rather than a missing one.
            Write-NoBomJson $deepReviewFile @{ state = $state; checkedAt = (Get-Date).ToString('o'); proposed = @(); dropped = @() }
        }
        $deepReview = Get-Content $deepReviewFile -Raw -Encoding UTF8 | ConvertFrom-Json
        Write-Log "${state}: deep pass proposed $(@($deepReview.proposed).Count), dropped $(@($deepReview.dropped).Count)"

        # The merge is written by discover-courses.js (plain fs.writeFileSync, no byte-order mark) rather than built
        # here with ConvertTo-Json/Set-Content: Windows PowerShell 5.1's -Encoding UTF8 writes a BOM that JSON.parse
        # does not strip on its own, which broke the very first end-to-end run of this script.
        $mergedFile = Join-Path $run "$stamp-nightly-$state-merged.json"
        $mergeResult = & node (Join-Path $scripts 'discover-courses.js') merge $shallowReviewFile $deepReviewFile $mergedFile
        if ($LASTEXITCODE -ne 0) { Write-Log "${state}: could not merge the two passes, skipping: $mergeResult"; continue }
        $mergedCount = ($mergeResult | ConvertFrom-Json).merged
        if ($mergedCount -eq 0) {
            Write-Log "${state}: nothing proposed by either pass. Updating rotation and moving on."
            $rotation[$state] = (Get-Date).ToString('o')
            continue
        }

        $geocodedFile = Join-Path $run "$stamp-nightly-$state-geocoded.json"
        $geocodeResult = & node (Join-Path $scripts 'discover-courses.js') geocode $mergedFile $geocodedFile
        if ($LASTEXITCODE -ne 0) { Write-Log "${state}: geocoding failed, skipping the push: $geocodeResult"; continue }
        Write-Log "${state}: $geocodeResult"
        $geocoded = Get-Content $geocodedFile -Raw -Encoding UTF8 | ConvertFrom-Json
        if (@($geocoded.proposed).Count -eq 0) {
            Write-Log "${state}: nothing left after geocoding/de-duplication. Updating rotation and moving on."
            $rotation[$state] = (Get-Date).ToString('o')
            continue
        }

        $sqlFile = Join-Path $run "$stamp-nightly-$state.sql"
        $buildResult = & node (Join-Path $scripts 'discover-courses.js') build-sql $geocodedFile $sqlFile
        if ($LASTEXITCODE -ne 0) { Write-Log "${state}: could not build the SQL file, skipping the push: $buildResult"; continue }

        # No 2>&1 here: with $ErrorActionPreference = 'Stop', redirecting a native command's stderr turns even an
        # ordinary informational line (supabase's own "Target: project ..." banner) into a terminating PowerShell
        # error - exactly what aborted the first working end-to-end run of this script. Pushed from the repo root
        # (not app\scripts) so the Supabase CLI's own cache ends up in the one place every manual push today put it.
        Push-Location $repo
        try {
            $pushResult = & npx --yes supabase db query --remote=$RemoteRef -f $sqlFile --yes
        } finally {
            Pop-Location
        }
        if ($LASTEXITCODE -ne 0) { Write-Log "${state}: push FAILED, left for manual review ($sqlFile): $pushResult"; continue }
        Write-Log "${state}: pushed. $pushResult"
        $addedMatch = [regex]::Match(($pushResult | Out-String), '"import_overture_courses"\s*:\s*(\d+)')
        if ($addedMatch.Success) { $totalAdded += [int]$addedMatch.Groups[1].Value }

        $rotation[$state] = (Get-Date).ToString('o')
    }

    $rotation | ConvertTo-Json -Depth 3 | Set-Content -Path $rotationFile -Encoding UTF8
    Write-Log "Done. $totalAdded course(s) added across tonight's states."
} catch {
    Write-Log ("FAILED: " + $_.Exception.Message)
    exit 1
}
