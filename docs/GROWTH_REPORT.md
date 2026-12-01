# Weekly growth report

Every Monday the **Growth report** workflow asks the database for a few counts and posts them as a comment on a GitHub issue called "Weekly growth report" (assigned to the repository owner, so GitHub emails it). It tells you whether anything you do to promote the app is working.

It is not analytics. The app still has none, and the privacy policy still says so. The report is aggregate counts the database can already work out (new accounts, rounds, friends, courses, app errors). Nothing in it names or identifies a person, no row is returned, and guest rounds (which stay on the phone) are not counted.

## One-time setup

1. **Make a key.** Any long random string, for example in PowerShell:
   `-join ((48..57) + (97..122) | Get-Random -Count 40 | ForEach-Object { [char]$_ })`
2. **Store its hash in the database.** In the Supabase SQL editor of the production project, with your key in place of `PASTE-THE-KEY-HERE`:
   ```sql
   insert into public.growth_report_key (hash)
   values (encode(sha256(convert_to('PASTE-THE-KEY-HERE', 'utf8')), 'hex'));
   ```
   Only the hash is stored. To change the key later, delete the row and insert a new one.
3. **Give GitHub the key.** Repository Settings, Secrets and variables, Actions, New repository secret, named `GROWTH_REPORT_KEY`, with the same key.
4. **Run it once.** Actions tab, "Growth report", Run workflow. The first run opens the issue. After that it comments every Monday at 14:23 UTC.

Until step 3 is done the workflow just prints a notice and finishes.

## Website page views (optional)

If the repository secret `GOATCOUNTER_API_TOKEN` is set, the same Monday message also has a **Website page views** section: page views for each of the five GitHub Pages sites (Discores, Mad Minute, AFT Score Calculator, Diagonal Duel, FrameOn) against the week before, with each site's top pages and the places visitors came from. The numbers come from GoatCounter (`bsav0016.goatcounter.com`), which has no cookies or personal data; the sites share one GoatCounter site and are told apart by their address path (see `docs/SITE_VISITS.md`).

Setup:
1. In GoatCounter: click your name in the top menu, then **API**, and create a key with **only** the permission to read statistics (not "record pageviews", not export, not sites).
2. In this repository: Settings, Secrets and variables, Actions, New repository secret named `GOATCOUNTER_API_TOKEN` with that key.
3. Run "Growth report" once from the Actions tab and read the comment on the "Weekly growth report" issue.

Either secret alone is enough to get a report. If GoatCounter cannot be reached or refuses the key, the section says so (with the HTTP status, never the key) and the rest of the message is still posted. To switch it off, delete the secret.

Notes: it counts **page views**, not people, and an ad blocker hides a visitor, so treat the numbers as a floor. The report is compared with the 7 days before.

## What it reports

New accounts, rounds started, rounds with two or more registered players, players who played, and app errors, each against the week before. Totals: accounts, friendships, phones with notifications on, courses and how many have confirmed pars.

## If it stops working

- **"not allowed"** in the run log: the key in the secret does not match the stored hash. Repeat steps 1 to 3.
- **"function not found"**: migration 0030 is not applied in production.
- To switch it off, delete the `GROWTH_REPORT_KEY` secret (the workflow then does nothing) or delete the row in `growth_report_key` (the function then refuses everyone).
