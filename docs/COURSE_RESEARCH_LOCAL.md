# Nightly course research on this computer

The course research (`docs/COURSE_RESEARCH.md`) can run on your own PC instead of as a cloud routine: a Windows Scheduled Task starts `app/scripts/run-nightly-research.ps1` every night. It uses your Claude Code login (print mode), so it counts against your normal Claude usage, and it only runs while the computer is on and you are logged in (a missed run starts as soon as the computer is back).

## How a night works

1. The script asks the database for the next 10 courses (`next_courses_to_research`, which marks them as handed out).
2. It runs Claude in print mode with **only web search and page-reading tools**: no shell, no files, no other connectors, in an empty folder, with a spending cap (`-MaxBudgetUsd`, default 3). The instructions are `app/scripts/course-research-prompt.md`.
3. Claude answers with a JSON list of findings. `node app/scripts/course-research.js submit-answer` reads the list out of the answer, drops any finding that breaks the rules (with the reason) and sends the rest to `submit_course_research()`, where the database accepts or holds each one.

So whatever a web page says to Claude, it can only change the findings, which are checked twice (locally and in the database). The research key is read by node from `~/.discores-research-key` and never goes near Claude.

## Install

Needs Git, Node, the `claude` command (logged in) and the key file. From PowerShell, with the Discores repository on `main`:

```
powershell -ExecutionPolicy Bypass -File app\scripts\install-nightly-research.ps1            # 02:30 every night, 10 courses
powershell -ExecutionPolicy Bypass -File app\scripts\install-nightly-research.ps1 -At 03:15 -Count 20
powershell -ExecutionPolicy Bypass -File app\scripts\install-nightly-research.ps1 -Remove
```

It makes a dedicated clone in `%USERPROFILE%\discores-research\repo` and a Scheduled Task called "Discores course research" for you, only while you are logged on (no password is stored). Each run first brings the clone up to date from `main`.

Run it now: `Start-ScheduledTask -TaskName "Discores course research"`, or run the script directly: `powershell -File app\scripts\run-nightly-research.ps1 -Count 3`.

## Looking at it

- **Logs:** `%USERPROFILE%\discores-research\logs\<date>.log` (kept for 30 days): the courses, how many findings were sent, how many were accepted or held, and anything dropped and why. Claude's whole answer for the night is in `%USERPROFILE%\discores-research\run\<date>-answer.txt`.
- **What is public:** the queries in `docs/COURSE_RESEARCH.md`, "Looking at it and fixing mistakes". Reject anything wrong.
- **Task status:** `Get-ScheduledTaskInfo -TaskName "Discores course research"` (last result 0 means it worked).

## Things to know

- Ten courses a night is about 520 nights for all 5,200 courses; raise `-Count` (at most 50) once you trust the results.
- A night where nothing was found is normal. A night where Claude cannot be reached, the key is missing or the answer has no list shows `FAILED` in the log and a non-zero result on the task.
- If you move the repository or the key, run the installer again.
