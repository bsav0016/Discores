# Discores for Garmin: design

Decisions taken 2026-12-05: the watch talks to the **Discores phone app** (a phone-app bridge, not the server), rounds are **recorded as Garmin activities**, and "Track throws" is **asked every round, default No**. Scoring is **your own score only** for now.

## What the watch shows

1. **Start screen.** The course (sent from the phone, or the nearest one the phone suggests), then **Track throws? No** (Up/Down to change), then START.
2. **Hole screen (used all round).** "Hole 7/18", a big stroke number, "Par 3", and under it "+2 thru 6". Up adds a stroke, Down removes one, both starting from par. START confirms the hole and moves on; BACK returns to the previous hole. A hole nobody has scored yet shows its par and the hint "START = par", so an unplayed hole is never recorded by accident.
3. **Summary.** Total, vs par, holes scored. START saves; BACK goes back to edit.

**Two kinds of watch.** Fenix, Epix, Forerunner and Instinct have Up and Down buttons, so touch is ignored there (a stray swipe must never change a score). The vivoactive and Venu lines have only Start and Back, so on those the app (detecting this at run time) shows two big on-screen buttons, - and +, either side of the stroke number. Only those two buttons respond to touch; moving on is still START and going back is BACK, so a stray touch cannot skip a hole or discard a round.

## Choosing the course

The watch has no keyboard and no server access, so the phone does the choosing:
- **Start a round on the phone as usual, then "Start on watch".** The phone sends the course, layout and pars.
- **Or start on the watch.** The watch asks the phone, and the phone answers with the nearest courses using the *phone's* location. The watch does not need to send its own position.
- If the phone's location is off, the watch shows only the last course and recent courses.

The watch keeps the course, pars and every score in its own storage, so a round works with the phone out of range or the app closed.

## How the watch and phone talk

The watch app and the Discores app exchange small messages through Garmin's Connect IQ Mobile SDK.

| Direction | Message | Meaning |
| --- | --- | --- |
| phone to watch | `start` | round id `r`, course name `c` (cut to 30 characters), pars `p` (the hole count is their number); a "track throws" answer is added in stage 7 |
| watch to phone | `score` | round id `r`, hole `h` (from 1), strokes `s`, time `at` (seconds since 1970). Idempotent: the same hole sent twice is the same score |
| watch to phone | `shot` | hole, sequence, kind, latitude, longitude, accuracy, time (only if "Track throws" is on) |
| watch to phone | `finish` | round id `r`, time `at`: the round is over |
| watch to phone | `hello` | round id `r` (or null): sent when the link comes up; the watch then re-sends every score it holds |

Every message also carries `"v":1`, the protocol version, so either side can refuse a version it does not know. The phone checks each field of a message from the watch before using it (a round id must be a uuid, a hole 1 to 36, strokes 1 to 30, a time not before 2020 or more than a day ahead), ignores a message about another round or a finished round, and keeps only the newest score per hole, never overwriting a newer score made on the phone, so a retry from the watch changes nothing. The phone writes these into its own local database through the functions the app already has, so syncing, live rounds, friend sharing and stats work unchanged. The watch never holds a login or token. It only scores the owner's own seat.

**The watch is the keeper while it is playing.** Messages can be lost or arrive late (phone app closed, out of range). The watch keeps a queue and re-sends everything on the next `hello`.

## Garmin activity

The round is recorded as a Garmin activity (sport `DISC_GOLF`): heart rate, calories, a lap per hole, and it appears in Garmin Connect. Privacy: **Garmin records the GPS track in the user's own Garmin Connect account whatever the throw tracking answer is.** Discores never sees it. Discores stores throw positions only when "Track throws" is on. The start screen and the privacy policy must say this plainly. A setting turns activity recording off.

## Throw tracking (off by default, asked every round)

When on, START becomes "Throw" and records the watch's position at the start of the throw. A menu holds Holed, Penalty and Missed one. These are the kinds the phone already uses (`throw`, `penalty`, `unknown`, `holed`), and the entered score stays the source of truth (#122). It runs only if the app has location permission and the watch has a usable GPS fix. Otherwise the screen says why and the round continues as score only. Positions travel only to the phone, which stores them under the existing private `shots` rules.

## Stages

1. Scaffold that builds and runs (done, #142/#143).
2. All 20 target devices (done, #144/#145).
3. **Watch screens, offline.** A sample course, the three screens above, saved to the watch on every change, unit tests, checked on round, button-only and Instinct screens.
4. **Phone bridge spike.** An Expo native module around Garmin's Android and iOS SDKs, a development build, and a round trip with the watch app. Android first (the simulator can stand in for a watch), iOS on a real watch. **iOS module and Android module both written; the Android Kotlin compiles against Garmin's real library (compileDebugKotlin), the Swift has never been compiled.**
5. **Messages.** `start`, `score`, `finish`, `hello`; the phone writes to its local database. **The contract and the phone's rules for it are already written and tested on both sides** (`app/src/domain/watchLink.ts`, `garmin/source/Protocol.mc`); what is left is the transport (stage 4) and wiring it to the database and the screens.
6. **Garmin activity.** Session start, a lap per hole, save or discard. **Done (Recorder.mc):** disc golf where the watch has it (API 4.1.6, so not the vivoactive 4), else golf; setting "Record the round as a Garmin activity" in Garmin Connect, default on; the activity is lost if the app is closed while it records. GPS recording not verified.
7. **Throw tracking.** **Done:** phone asks each round (default No, #156); on the watch START is Throw (GPS, +1 stroke) and MENU is Holed once a throw exists; positions are sent as `shot` messages, ignored by the phone unless agreed. Unverified: GPS on a real watch, MENU (long press) on touch watches, no undo of a wrong throw tap on the watch.
8. **Polish, Store submission.** Needs your Garmin developer account.

## Risks, in order

1. **The native module.** Garmin ships an Android library (Maven Central, `com.garmin.connectiq:ciq-companion-app-sdk`) and an iOS framework (Swift Package Manager). An open-source React Native wrapper exists (`cjsmith/react-native-connect-iq-mobile-sdk`, MIT) but has no releases and says nothing about Expo SDK 58 or the new architecture, so the plan is our own small Expo module. It needs a new native build on both platforms; over-the-air updates cannot deliver it.
2. **Garmin Connect on the phone.** Garmin's iOS SDK uses a URL scheme to select a device, and the Android SDK has depended on the Garmin Connect app. Players must have it installed (almost all Garmin owners do). To verify in stage 4.
3. **Messaging during an activity.** One developer reports that recording an activity on an Instinct 2 dropped a phone connection. That report was about Garmin's separate Health SDK, so it does not prove our messaging breaks, but it must be tested on a real watch in stage 6. The watch's own queue makes a drop survivable.
4. **Other activity quirks reported by developers:** newer watches (Fenix 8, Forerunner 570) apply auto-pause to app-recorded sessions, which makes gaps in a walking-pace track; a passcode lock can end a watch app that has an active recording; an invalid sport or sub-sport can crash on a device, so it must be checked per watch.
5. **No watch in the simulator for iOS.** Android can use the Connect IQ simulator's ADB link. iOS needs a real watch. The owner has a **vivoactive 4 and an iPhone**, so that pair is the real test setup for stages 4 to 6. The vivoactive 4 is a 2019 watch (Garmin software level 3.3), older than the Fenix 7 and Forerunner 965, so activity recording and phone messaging must be checked on it specifically.
6. **Store review and licence.** Garmin's SDK licence applies; we use our own private module, not a redistributed wrapper.

## Testing

Pure logic (scoring, storage, messages) lives in small files with unit tests that run in the simulator (`.\build.ps1 -Test`). Screens are checked by loading seeded states into the simulator and capturing its window (`tools\screenshot.ps1`). GitHub's checks cannot run Garmin's SDK, so these run locally.
