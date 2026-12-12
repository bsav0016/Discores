# Store listing drafts

Copy these into App Store Connect and the Google Play Console. Text only claims what the app does today. Replace
anything in [BRACKETS]. Limits are in parentheses.

## Names and short text

| Field | Text |
| --- | --- |
| Apple name (30) | Discores |
| Apple subtitle (30) | Disc golf scores with friends |
| Google title (30) | Discores: Disc Golf Scorecard |
| Google short description (80) | Free disc golf scorecard. Keep score offline and play with friends. |
| Apple promotional text (170) | Keep your disc golf score on the course, even with no signal. Add friends, share rounds, and see how you play each hole. Free, with no ads. |
| Apple keywords (100) | disc golf,scorecard,frisbee golf,score,udisc,pdga,course,round,tracker,friends |
| Category | Sports (Apple primary; Google "Sports"). Leave Apple's secondary category empty |
| Price | Free, no in-app purchases |

The keywords field names other brands and orgs. Remove "udisc" and "pdga" if you prefer to avoid any trademark
question; the other keywords are generic.

## Full description (use for both stores, 4000 limit)

Discores is a free disc golf scorecard that works on the course, even when you have no signal.

SCORE A ROUND IN SECONDS
- Pick your course, add up to 8 players, and tap to score each hole.
- Works offline. Your round is saved on your phone and syncs when you are back online.
- Add guest players by name for people who don't have the app.

PLAY WITH FRIENDS
- Add friends with a friend code, a QR code, a share link, or an optional username.
- Score a round for your whole group on one phone, or let friends open the round on their own phones and enter their
  own scores while you play. Anyone you scored for checks their scores and confirms them before the round is added
  to their history, so nobody ends up with a score they didn't play.

YOUR ROUNDS FOLLOW YOU
- Signed in, your rounds are saved to your account. Get a new phone or reinstall and they come back.
- Delete a round and it is gone on all your devices.

KNOW YOUR GAME
- See your rounds, your best score at each course, and how you do on every hole.
- A simple breakdown of birdies, pars, bogeys and worse.

FIND YOUR COURSE
- Search courses by name or city. Missing or wrong? Add a course, or set the holes and pars as you play and help confirm them with other players.

YOUR PRIVACY, YOUR CALL
- No ads and no tracking. We never sell your data.
- Nobody can browse a list of users. People can only find you with your friend code, or your exact username or
  email if you choose to allow that.
- Block or report anyone, and delete your account and data any time in Settings.
- Try it first: you can score rounds as a guest without an account.

Discores is free. Course data comes from OpenStreetMap contributors, Overture Maps Foundation and Foursquare Labs.

## URLs and contact

| Field | Value |
| --- | --- |
| Privacy policy URL | https://bsav0016.github.io/Discores/privacy.html |
| Terms URL (Apple, optional) | https://bsav0016.github.io/Discores/terms.html |
| Account deletion URL (Google) | https://bsav0016.github.io/Discores/delete-account.html |
| Support URL / email | savidgeapps@gmail.com |
| Marketing URL (optional) | https://bsav0016.github.io/Discores/index.html |

## Apple: age rating and review

- **Age rating:** answer the questionnaire truthfully. The app has user-created names and friend-to-friend features
  but no chat, no web browsing and no mature content, so it should land around 12+ (user-generated content). If Apple
  asks about messaging or user content, the only user text is display names, usernames, optional report notes, and
  guest player names.
- **Sign in with Apple:** offered next to Google and email sign-in, as the guidelines require.
- **User-generated content (guideline 1.2):** the app has report and block on every person (Friends tab), an admin
  review queue, and a published contact address. Be ready to act on reports promptly; Apple expects it.
- **Account deletion (5.1.1v):** Settings > Delete account and data, which also revokes the Sign in with Apple token
  once the Apple key secrets are set in Supabase (see the README).
- **Demo access for the reviewer:** create a test account (email and password) and put it in "App Review Information".
  The reviewer can also use "Try it without an account". Add this note: "Friends need two accounts. Create a second
  account to see friend requests and score confirmation."
- **Camera:** used only to scan a friend's QR code. Purpose string: "Discores uses the camera only to scan a friend's
  QR code."

## Apple: App Privacy ("nutrition label")

Data collected, linked to the user except the diagnostics rows below, none used for tracking, none shared with third parties for their own use:

| Data type | Why |
| --- | --- |
| Email address | Account, sign-in |
| Name (display name) | Shown to friends |
| User ID | Account |
| Other user content (scores, rounds, course pars you suggest, usernames, report notes) | App functionality (rounds are saved to the account and restored on a new device) |
| Gender (optional), years playing (optional), birth year | Profile (birth year for the age check) |
| Precise location (only if the person turns on "Track my throws" in a round and is signed in: where they stood at each throw, saved with the round) | App functionality (throw lengths; private to the account, deleted with the round or the account) |
| Device ID (the push notification token; only if the person turns notifications on) | App functionality (notifications about friend requests and rounds to confirm) |

| Crash data and other diagnostic data (error reports: error kind, short scrubbed message, app version, platform; no user ID) | App functionality (finding and fixing bugs) |

These two diagnostics rows are the only data **not linked to the user** (the report has no account or device identifier), and not used for tracking. In App Store Connect add them as "Not linked to the user".

Not collected: coarse location, contacts, photos, browsing history, advertising identifiers, advertising data.
Precise location is new with throw tracking (1.2.0, migration 0040): declare it as collected, linked to the user, not used for tracking. The location used to place a course is not collected (it is only sent if the person saves the course with that spot).
Check in App Store Connect whether Apple wants the push token declared as "Device ID"; declaring it is the safe answer.

## Google Play: Data safety

- **Collects data:** yes. **Shares data with third parties:** no (service providers acting for us do not count as
  sharing). **Data encrypted in transit:** yes. **Users can request deletion:** yes (in-app and the deletion URL).
- **Data types:** Personal info (name, email address, user IDs, other info: birth year, gender, years playing), App
  activity (other user-generated content: rounds, scores, course pars you suggest, reports). Purpose for all: App functionality and Account
  management. Also Device or other IDs (the push notification token, only if notifications are turned on): App
  functionality only. **Location > Precise location** (throw tracking, 1.2.0; optional, only after the person turns it on and
  allows location): collected, not shared, purpose App functionality.
- **For every type:** collected, not shared (service providers acting for us do not count), not processed ephemerally.
- **App info and performance** (added with error reporting): Crash logs and Diagnostics. Collected, not shared, not processed
  ephemerally, purpose App functionality (bug fixing), **optional?** No: reports are sent automatically, so answer Required.
  Data is not linked to an identity, but Play's form has no such switch; answer as for the other types.
- **Required or optional:** required for email address, user IDs, and rounds, scores and reports; optional for the
  display name (it defaults to the email name), the push token (only sent after the person allows notifications) and
  username. "Other info" is one entry on Google's form, so answer Required (birth year is required at sign-up; gender and
  years playing are optional).
- **Account creation methods** (Google's form): Username and password (email sign-up), and OAuth (Google sign-in). Sign in
  with Apple is iOS only. Do not tick "Username and other authentication".
- **Account deletion link:** the deletion URL above.
- **Not collected:** approximate location, financial, health, messages, photos, audio, contacts, web history. (Device IDs: only the push token above.)
- **Content rating (IARC):** fill in honestly; user interaction is limited to friend requests and shared rounds.
- **Target audience:** 13+ (the app does not allow under 13). Not designed for children.
- **Permissions:** Camera (QR scanning only). Internet and network state. Notifications (Android 13+ asks at run time; used only for friend requests and rounds to confirm).

## Screenshots to prepare

Both stores need real screenshots. Suggested set (6): scoring a hole, the finished round, the Rounds list, Stats, the
Friends tab with the QR code, and "Confirm scores".
- **Apple:** at least one set at 6.9" (1320 x 2868) or 6.5" (1284 x 2778); a set from an iPhone or Simulator.
- **Google:** phone screenshots with a long side no more than twice the short side (the emulator's 1080 x 2400 is a
  little too tall; crop or use a 9:16 device), 2 to 8 images. A 1024 x 500 feature graphic is also required.
- Add the Google "app icon" (512 x 512) from `app/assets/icon.png`, resized.

**Needs retaking for 1.2.0:** `docs/store/screenshots/iphone/02-04-course-search.png` shows the old single-screen
new-round flow (course picked inline, no second screen). As of #184/#187, starting a round is two screens - course
search, then players and the pinned course with "Start round" - so this shot no longer matches the app. Retake it
(course search, no course picked yet) and consider adding a 7th screenshot of the second screen (pinned course,
players, Start round button) to show the new flow off. The other five existing shots (scoring, confirm banner,
confirm scores, stats, friends QR) are unaffected by anything in 1.2.0 and do not need retaking.

## Before you submit

- [ ] Replace every placeholder here and in docs/legal, then re-run the two build scripts.
- [ ] Host the site and paste the URLs above.
- [ ] Run `node app/scripts/make-icons.mjs` only if you change the icon design; consider a custom icon later.
- [ ] Production builds: `eas build --platform ios --profile production` and `--platform android --profile production`
      (Android produces the .aab file Google Play wants).

## 1.2.0 release notes (draft, for both stores)

- Play with your group: a friend's page now shows your record against them, the average gap, your best round and your last rounds together. Stats has a new "Your group" section, and each course shows your group's best rounds. It uses rounds already on your phone; nothing new is shared.
- Track my throws: tap at the start of each throw during a round to see how far it went. Optional, off by default, and only used while you are the one scoring your own seat.
- Add a course with its first hole on the map: search, tap, use your location, or drag the pin - and choose whether the exact spot is shown on the public course map, or just the general area.
- A page for every course: pars, website, a course map link, and a world map to browse and search courses.
- Confirm pars one hole at a time as you play, instead of all at once.
- Starting a round is quicker: pick your course, then add players and start - no more scrolling to find the Start button.
- More courses added worldwide, including many outside the United States.

[DRAFT ONLY - confirm before publishing] Early Garmin Connect IQ and Apple Watch support: score a round from your
watch, synced with your phone. Hold this bullet until the Garmin watch app is actually published on the Connect IQ
Store (it needs your own Garmin developer account) - don't advertise a watch app nobody can install yet. The Apple
Watch companion ships inside the phone app automatically, so that half is safe to mention once it's confirmed working.

## 1.1.0 release notes (draft, for both stores)

- Score together: a friend in your round can open it on their own phone and enter their own scores while you play, and see everyone's scores update. Scoring everyone on one phone works exactly as before.
- Get a notification when a friend sends you a friend request, accepts yours, or scores a round with you (optional: switch each kind on or off in Settings).
- Courses: change the holes and pars of a round as you play. When other players agree with your pars, the course is confirmed for everyone. Courses with unconfirmed pars are labelled.
- Adding a course is quicker: your search is filled in for you, and similar courses are shown first so the same course is not added twice.
- More courses, including courses outside the United States.
