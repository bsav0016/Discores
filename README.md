# Discores

Free disc golf scorecard for iOS and Android. Keep score hole by hole on the course, even with no signal, share rounds with friends, and look back at your history and stats.

![Discores overview](docs/screenshots/overview.png)

<p><img src="docs/screenshots/07-scoring-hole-5.png" alt="Scoring hole 5 of a nine-hole round with three players" width="24%"> <img src="docs/screenshots/32-confirm-scores.png" alt="Confirm scores: a friend entered these hole scores, and the player confirms them or marks them as not theirs" width="24%"> <img src="docs/screenshots/30-stats.png" alt="Stats: scoring breakdown, and a course's average strokes per hole against par" width="24%"></p>

Scoring a round, confirming a round a friend scored for you, and stats. More screenshots are in [docs/screenshots](docs/screenshots).

Playing with your group: your record against a friend, the "Your group" section on Stats, and a course's best rounds among you and your friends (sample data).

<p><img src="docs/screenshots/33-friend-together.png" alt="A friend's page: your record against them, the average gap, your best round and your last five rounds together" width="24%"> <img src="docs/screenshots/34-your-group.png" alt="Stats: the Your group section, with a record against each friend" width="24%"> <img src="docs/screenshots/35-group-best-rounds.png" alt="A course's stats card showing the best rounds among you and your friends" width="24%"></p>

## Why it exists

Disc golf is played outdoors, often with weak or no signal, and a round usually has several people to keep score for. Discores records every hole on the device first and syncs when a connection returns, so a round is never lost on the course. Shared rounds only appear in a player's history after that player confirms their own scores, so each person's stats stay accurate.

## Features

- **Scoring that works offline.** Rounds, players and scores are written to on-device SQLite first and synced when a connection returns.
- **Your account keeps your rounds.** Signed in, a reinstall or a new phone restores your full history from the server (`pull_my_rounds`), and deleting a round deletes it on every device.
- **Course search** across more than 5,000 courses imported from OpenStreetMap, Overture Maps and Foursquare open data; users can add a course or report a problem with one.
- **Friends and shared rounds.** Add friends by code, QR code, invite link, exact email (opt-in) or `@username`. A round can still be scored entirely on one phone. A registered friend in a round in progress can also open it on their own phone and enter their own scores (live rounds, below); otherwise, when a round with registered players finishes, each player confirms their own scores before it appears in their history.
- **History and stats** per player, and **how you stack up against your friends**: a friend's page shows your record against them (wins, ties and losses by total strokes), the average gap, your best round and your last rounds together, Stats has a "Your group" section, and each course card lists your group's best rounds there. All of it is worked out on the phone from finished rounds already there.
- **Sign in** with email, Apple or Google.
- **Safety and privacy tools.** Report or block people, an admin review queue for reports and course problems, and in-app account deletion (including Sign in with Apple token revocation).

## Stack

- **App:** Expo SDK 58, React Native 0.88, TypeScript, Expo Router, `expo-sqlite`
- **Backend:** [Supabase](https://supabase.com) – Postgres (31 SQL migrations in `supabase/migrations`), Auth, and three Edge Functions (`apple-link`, `delete-account`, `send-push`)
- **Tests:** Jest (`jest-expo`)
- **CI:** GitHub Actions – type check, tests, and a check that the generated legal text and web pages are up to date

## Repository layout

| Path | What is there |
| --- | --- |
| `app/` | The Expo app (`src/app` routes, `src/domain` scoring and stats, `src/sync` offline sync engine) |
| `supabase/` | Migrations, seed data, Edge Functions, and the course import scripts |
| `docs/` | [Architecture overview](docs/ARCHITECTURE.md), setup guide, [backup and restore](docs/OPERATIONS.md), legal documents, screenshots, store-listing drafts |
| `site/` | Static pages (privacy policy, terms, account deletion) generated from `docs/legal` |

## Running it

You need your own Supabase project. The full walkthrough (migrations, auth providers, course import, Edge Function secrets) is in [docs/SETUP.md](docs/SETUP.md). In short:

```bash
cd app
cp .env.example .env     # set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY
npm install
npx expo start
```

Checks:

```bash
npm test
npm run typecheck
```

The Jest suite covers scoring, stats, the sync engine, sign-in recovery and invites, display names, and the on-device migrations (fresh install, upgrading a first-release database with its data, a failed step rolling back, repeat runs), the on-device delete queue, the sync engine's delete handling, the restore merge (new device, unsynced edits, server deletes, two devices) and the first-finish-time rule. The SQL is tested for real: `supabase/tests/run.sh` applies every migration to a scratch PostgreSQL database (with stand-ins for Supabase's `auth` schema) and runs the assertions in `supabase/tests/*.test.sql`; CI does the same in a `sql` job. Run it yourself against any throwaway Postgres with `PGHOST`, `PGUSER` and `PGPASSWORD` set, never a real project. The migration tests run on Node's built-in SQLite, so they need Node 22.13 or newer.

## Design decisions

- **Offline-first with idempotent sync.** Ids are generated on the device (UUIDs), every change marks a round dirty, and the server's `sync_round()` upserts it, so a retried push is harmless. Scores are last-write-wins per player and hole.
- **The on-device database is versioned.** `app/src/db/migrations.ts` holds numbered schema steps, run in order inside a transaction and recorded in `PRAGMA user_version`. A step that fails is rolled back and reported instead of ignored, and a step that has shipped is never edited; changes are made by adding the next one. Phones that installed before versioning are recognised (their tables already exist), so they upgrade in place without losing rounds.
- **Deleting a round deletes it on the server, and the owner's scores go with it.** `delete_round()` removes the owner's seat and scores, so they disappear from everyone's view. A friend whose seat the owner recorded and who confirmed it keeps their own scores: the round stays for them without the owner's seat (the same way a round survives its owner deleting their account). Seats nobody has answered are removed, and if nobody is left to keep the round it is deleted. A tombstone (`round_tombstones`) remembers the delete for 90 days so a second device or a late sync cannot bring the round back; older tombstones are cleared by the next delete. On the phone a deleted round is hidden and queued (`pending_delete`) until the server confirms, so deleting works offline.
- **Restoring is a merge, not a copy.** After each push the app calls `pull_my_rounds()` and a pure function (`app/src/sync/restore.ts`, unit tested) decides what to change: restore rounds the phone lacks, drop rounds the server says were deleted, and take newer scores or seats from the server. A round with unsynced edits or a queued delete is left alone until its push goes through. Restoring is read-only on the server, so friends are never asked to confirm a seat again; guest rounds stay on the phone.
- **A round carries its own holes and pars.** `rounds.pars` (migration 0022) holds the pars a round was played with, and its length is the hole count. Existing rounds were filled from their course once, so a later correction to a course never rewrites rounds already played; `sync_round` takes `round.pars` (1 to 36 holes, par 1 to 15) and an app that sends none gets the course's current pars on the first sync. The three readers (`pull_my_rounds`, `pull_shared_rounds`, `list_pending_rounds`) return the round's own pars and fall back to the course for a row without them.
- **Players fix course pars together.** Imported courses start with par 3 on every hole and an unconfirmed label. A player who edits the holes or pars of a round (round screen, Edit holes & pars) and finishes it has those pars suggested to the course (`suggest_layout`, migration 0023; sent on the next sync, retried while offline). One vote per player per course, a new suggestion replaces the old one, and when two different players have suggested identical pars the course takes them and becomes verified (an admin's suggestion applies at once; 20 new suggestions a day per player). Votes are not readable by clients and are deleted with the account. Rounds already played keep their own pars, so verifying a course never rewrites anyone's scores.
- **Round-level conflict rules.** Scores are last-write-wins per hole by `updated_at`. A finished round stays finished and the earliest `finished_at` wins (`least()` in `sync_round`, migration 0019, and the same rule on the phone), so a stale device can neither un-finish a round nor push its finish time later.
- **Push notification groundwork (not sent yet).** Migration 0020 records phones (`push_tokens`, moved to whoever signed in last, 10 per account) and queues events in `push_outbox`: a friend request, an accepted request, and a finished round waiting for your answer. Triggers queue an event only if the person has a phone registered, has that category on (`notify_requests`, `notify_rounds`), has no block with the other person, and is under 10 messages an hour; each event is queued once per person. Both tables are closed to clients and the messages will carry display names only. The `send-push` Edge Function (`supabase/functions/send-push`) delivers the queue through Expo; it is tested with Deno in the `functions` CI job and is not scheduled yet, so nothing is sent. On the phone (`app/src/lib/push.ts`, rules in `pushRules.ts`), a signed-in person who has a friend or a round to confirm is asked once whether to turn notifications on; if they agree the phone registers its token, and sign-out or account deletion removes it. A tap opens Friends or the confirm screen; a notification that arrives with the app open just triggers a sync. Settings has a Notifications section: a switch each for friend requests and rounds to confirm (stored on the account, `get/set_notification_settings`), a button to ask while the system question is open, and a link to the phone's settings after a denial. Needs a new native build (`expo-notifications`). Nothing is switched on in the live project yet: [docs/PUSH_GO_LIVE.md](docs/PUSH_GO_LIVE.md) is the ordered checklist (apply 0020, extensions, secrets, deploy, device test, `supabase/go-live/push-schedule.sql`, release).
- **Live rounds are additive and opt-in per seat.** Migration 0028 adds `list_live_rounds()` (unfinished rounds you own or have a seat in, plus ones finished within the last hour, with every seat and score) and `sync_my_seat()` (write scores to your own seat only, while the round is unfinished or within that hour; per-hole newer-wins; timestamps never later than the server's clock; writing confirms the seat). `sync_round` is unchanged and owner-only, so one-phone scoring and older apps keep working, and the owner can still enter any seat (the newer score per hole wins). Access needs an accepted friendship with the owner, so a block or a deleted round cuts it off. On the phone (`app/src/sync/live.ts`, unit tested) a followed round is a read-only copy (`live = 1`) where only your own seat can be written (`setLiveScore`); `planLive` merges what the server returns with the same newer-wins rule and never touches the sync flag, and the owner's phone merges friends' scores the same way before it pushes. The round screen refreshes every 30 s while open. Migration 0029 queues a `round_live` push when a friend is added to a round in progress; a friend who enters their own scores is not asked to confirm afterwards.
- **Group records are computed on the phone, and a friend is matched by account id, never by name.** Migration 0031 makes `pull_shared_rounds()` and `list_live_rounds()` return a player's `user_id` only for you and your accepted friends; guests, strangers in the round and deleted accounts come back without one, and blocking or unfriending someone stops their id being returned. The phone keeps that id on the seat (`round_players.user_id`), and a pure module (`app/src/domain/together.ts`, unit tested) builds each friend's record and the per-course boards from finished rounds. A round counts toward a record only when both people scored every hole of the round's own pars, and the winner is the lower total strokes. Nothing new is stored or shared: those players are already in the round with you and see each other's scores.
- **Public course pages are generated, not written.** The Publish site workflow (every Monday, and whenever the site or the builder changes) runs `app/scripts/build-courses.js`, which reads the public course list with the app's own anon key and writes a page per region (state, province or country) with its courses by city, plus `sitemap.xml` and `robots.txt`. Each region page opens with facts the list already holds (how many courses, in how many cities, the leading city when there is one), has a jump list to its cities when there are four or more, links to the biggest other places, has "Google Maps · Apple Maps" links beside every course (a map search by the course's name and town: the stored coordinates are only rounded to about 1 km and are not used), shows a researched website, course map link or par list (with its source, never as "confirmed by players") when the database has accepted one (see [docs/COURSE_RESEARCH.md](docs/COURSE_RESEARCH.md)), and carries structured data: a breadcrumb and a `Place` with city, region and country for every course (no coordinates, and no pars, length or rating the data does not have). A course gets its own page only once its pars are confirmed by players: until then a page would be a name and a placeholder hole count, which search engines ignore and which would show pars that are not real. Pages carry the OpenStreetMap, Overture and Foursquare credit. The files are not committed; a build that cannot read the list, or gets fewer than 500 courses, fails and leaves the published site as it was. Set the repository variables `APP_STORE_URL`, `PLAY_STORE_URL` (and `SITE_URL` for a custom domain) to put store buttons on the pages. The generator is pure and tested (`app/scripts/courseSite.test.js`).
- **Confirm before sharing.** A round only shows up in another player's history after they confirm their own scores; declining unlinks them and leaves their name as plain text.
- **Exact-match lookups only.** Friends can be found by code, email or username, but never browsed or searched by name; the three lookups share one rate limit, and a miss does not reveal whether an account exists.
- **Course data from open sources**, with attribution shown in the app; new courses within 400 m of an existing one are skipped on import.
- **Legal text generated from markdown**, and CI fails if the generated files drift from `docs/legal`.

## Limitations

- Course coverage is strongest in the United States and thinner outside big cities.
- Records against friends are built from the rounds on the phone, and the shared history the server returns is capped at the latest 200 rounds, so an old record can be incomplete. Players typed in by name, and people who are not your friends, are not compared.

## License

MIT. See [LICENSE](LICENSE). The legal documents in `docs/legal` are separate documents for the app's users and are not covered by it.
