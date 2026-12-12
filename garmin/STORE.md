# Connect IQ Store listing (draft)

Text for the Connect IQ Store form. It only says what the watch app does today. Replace anything in [BRACKETS]. Limits are
what the developer portal showed when this was written; check them when you paste.

## Basics

| Field | Text |
| --- | --- |
| Name | Discores |
| Type | Watch app |
| Category | Sports and fitness (or Golf, if the list has it) |
| Price | Free |
| Short description | Score disc golf on your wrist, with or without your phone. |
| Support email | savidgeapps@gmail.com |
| Website | https://bsav0016.github.io/Discores/index.html (change it if a custom domain is set up) |
| Privacy policy | https://bsav0016.github.io/Discores/privacy.html (has a "Garmin watch" section) |
| Languages | English |
| Permissions it asks for | Communications (to talk to the Discores phone app), Fit (to record the round as an activity), Positioning (only for optional throw tracking) |

## Description

Score your disc golf round from your wrist, even with no phone signal.

SCORE EVERY HOLE
- Big hole number, strokes and par. Up and Down, or the - and + buttons on touch watches, change the strokes. START moves on.
- Your place is saved. Leave the app and come back to the same hole.
- Works with no phone at all: pick the sample course, or start a round from the Discores phone app.

WITH THE DISCORES PHONE APP (optional)
- Tap "Start on watch" in the app and the course and pars appear on your watch.
- Scores you enter on the watch go to the round on your phone. Check and fix anything there, then finish the round.
- Needs the free Discores app and Garmin Connect on your phone.

RECORDED AS A GARMIN ACTIVITY
- The round is saved in your Garmin Connect account with a lap for every hole. It is disc golf on watches that have it,
  and golf on older ones. You can turn this off in the app settings in Garmin Connect.

TRACK YOUR THROWS (optional, off unless you say yes)
- If you turn it on for a round in the phone app, your watch reads its GPS when you tap Throw and Holed, so Discores can
  show how far each throw went. A wrong tap can be taken back. Positions stay private to you.

Free, no ads, no account needed on the watch.

## Release notes (first version)

First release: score a round on your watch, start a round from the Discores phone app, and see it recorded in Garmin Connect.

## Screenshots to upload

Made with `tools\screenshot.ps1` (one per watch size you want to show; the store takes a few). Suggested set, in order:
`first` (hole screen), `scored`, `summary`, `tracking`, `start`.

```powershell
.\tools\screenshot.ps1 -Device fenix7 -State first,scored,summary,tracking,start
.\tools\screenshot.ps1 -Device vivoactive4 -State first,scored,summary,tracking,start
```

Pictures go to `bin\screens`. Crop to the round screen before uploading if the portal asks for the watch face only.

## What the reviewers may ask about

- **Why Communications and Positioning:** the phone link (optional) and throw tracking (optional, asked every round). Nothing
  is sent anywhere except to the Discores phone app on the same phone.
- **Why Fit:** it records the round as an activity in the player's own Garmin Connect.
- **Heart rate and other sensors:** not read by the app. Garmin records them itself in the activity.

## Before you submit (you do these)

1. Make a Garmin developer account and sign in to the Connect IQ developer portal.
2. Back up `developer_key.der` (it is also in your OneDrive Garmin folder). The Store ties the app to this key.
3. Build the Store file: `.\build.ps1 -Export` makes `bin\release\Discores.iq`, one package for every device in the manifest.
   Upload that file in the developer portal.
4. Check on a real watch first (README.md says how to put the app on one).

## Going public (after the beta)

Garmin's Store will not turn the beta into a public app: the public upload needs its own application id. The phone app already
knows both ids (`watchAppIds` in `app/modules/garmin-ciq/ios/GarminCiqModule.swift`, `WATCH_APP_IDS` in the Android module), so
no new phone release is needed for this.

- **Beta (now):** `9460a43bfa5b4afa825139dbcaffa5e8`
- **Public:** `b47d7d58b84348b993c5654a86a04438`

For the public upload, put the public id in the `id` of `<iq:application>` in `manifest.xml`, build with `.\build.ps1 -Export`,
and upload `bin\release\Discores.iq` as a new, non-beta app. To keep testing the beta afterwards, build it with the beta id.

The phone replies to whichever of the two last sent it a message (the watch sends one when its app opens). Until it has heard from
either, it tries the public app first, then the beta. With both on one watch, open the one you mean to use before starting a round.
