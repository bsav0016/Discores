# Discores for Garmin (Connect IQ)

A native Garmin watch app, written in Monkey C. It is separate from the Expo app in `app/` and will be published to the Connect IQ Store (not Google Play, not Wear OS).

**Status: stage 3, the scoring screens, working offline.** You can start a round on a sample course, score each hole, finish and save it. It builds for 22 devices and already knows the messages it will exchange with the phone (not connected yet) (Fenix 7 and 8, Epix 2, Forerunner 965 and 970, Instinct 2, vivoactive 4 and 4S). There is no phone link yet and no Garmin activity yet. The plan, decisions and risks are in [DESIGN.md](DESIGN.md); progress is tracked in issue #146.

## Using it

| Button | Hole screen | Summary |
| --- | --- | --- |
| Up | +1 stroke | |
| Down | -1 stroke | |
| START | confirm the hole (par if untouched) and go to the next one | save the round |
| BACK | previous hole; on hole 1 press twice to discard the round | back to edit |
| MENU (hold Up) | press twice to finish the round early | press twice to discard |

A hole nobody has scored shows its par in gray with "START = par". The round is saved to the watch after every change; leaving the app and coming back returns to the same hole.

**Watches with Up and Down buttons** (Fenix, Epix, Forerunner, Instinct): touch does nothing on purpose, so a stray swipe or tap can never change a score.

**Touch watches without Up and Down** (the vivoactive and Venu lines have only Start and Back): two big on-screen buttons, - and +, sit either side of the stroke number, and tapping one changes the strokes. Nothing else on the screen reacts to touch, so a stray swipe or tap cannot skip a hole or discard anything; moving on is always START, going back is BACK. The app works out which kind of watch it is on at run time (`Controls.needsTouch`). To finish early on these watches, hold the lower button (to be checked on a real watch).

## Build, run and test (Windows)

1. Install the Connect IQ SDK with the SDK Manager from developer.garmin.com (SDK 9.3.0 was used) and download the device profiles you want. No Garmin account is needed for development.
2. Install Java 17 or newer (JDK 21 was used) and either put it on PATH or set `JAVA_HOME`.
3. Make a developer key once, **outside this repo**:
   ```
   openssl genrsa -out developer_key.pem 4096
   openssl pkcs8 -topk8 -inform PEM -outform DER -in developer_key.pem -out developer_key.der -nocrypt
   ```
   Back it up. The Connect IQ Store ties your app to this key, so losing it means you cannot update a published app.
4. Point the scripts at it:
   ```
   $env:CIQ_DEVELOPER_KEY = "C:\path\to\developer_key.der"
   .\build.ps1 -Run                      # build and run on the Fenix 7 in the simulator
   .\build.ps1 -Run -Device instinct2    # another device
   .\build.ps1 -All                      # build every device in the manifest
   .\build.ps1 -Test                     # run the unit tests in the simulator
   .\build.ps1 -Test -Device vivoactive4 # the same tests on a touch watch
   .\build.ps1 -Release -Device vivoactive4   # the file to put on a real watch
   .\tools\screenshot.ps1                # capture every screen to bin\screens
   .\tools\screenshot.ps1 -Device instinct2 -State scored,discard
   ```

- `-All` and `-Test` fail on any error **or warning**. The compiler only warns about some real problems (an unknown device id, a launcher icon of the wrong size) and still says BUILD SUCCESSFUL, so a warning counts as a failure.
- `-Test` runs the `(:test)` functions in `source/RoundTest.mc` and fails on any failure or error.
- `tools\screenshot.ps1` builds a copy of the app that opens on a chosen screen, loads it into the simulator and saves a picture of the simulator window (only that window). It fails if the app crashes, because a crash shows on the watch only as a small "IQ!" icon.
- `build.ps1` calls the compiler directly because the SDK's `monkeyc.bat` fails when the path has a space (such as `C:\Users\First Last\...`).
- GitHub's checks cannot run Garmin's SDK, so these run on your machine.

## Putting it on a real watch (no Garmin account needed)

1. `.\build.ps1 -Release -Device vivoactive4` (use your own watch's id; see the device list in `manifest.xml`). It writes `bin\release\Discores-vivoactive4.prg`.
2. Plug the watch into the PC with its USB cable. It shows up in File Explorer like a phone.
3. Open the watch, then `Internal Storage`, `GARMIN`, `Apps`, and copy the `.prg` file in.
4. Unplug the watch. The app appears in the watch's app list.
5. If the app shows a small "IQ!" icon instead of opening, it crashed. Plug the watch in again and send the file `GARMIN\Apps\LOGS\CIQ_LOG.YML`, which says why.

A release build leaves out the debug-only code, so it is the one to use on a watch. A sideloaded app stays until you delete it from the same folder.

## Layout

- `manifest.xml`: app id, type (`watch-app`), minimum API level 3.2.0 (the Instinct 2 line is the oldest) and the device list
- `monkey.jungle`: build configuration; devices whose launcher icon is not 40 px point at a `resources-iconNN` folder
- `source/Round.mc`: the scoring model (pure arithmetic, unit tested); `RoundStore.mc`: what is kept on the watch
- `source/StartView.mc`, `HoleView.mc`, `SummaryView.mc`: the three screens and their button handling; `Layout.mc`: drawing helpers
- `source/Protocol.mc`: the messages between the watch and the phone (the phone's side is `app/src/domain/watchLink.ts`)
- `source/Controls.mc`: which watches need the on-screen - and + buttons, and where those buttons are (pure, unit tested)
- `source/SampleCourse.mc`: a fixed course for now; the phone will send the real one
- `source/Demo.mc`: debug-only, opens on a chosen screen for `screenshot.ps1`; release builds leave it out
- `resources/`: strings and the 40 px launcher icon; `resources-icon54` to `resources-icon65`: icons for the devices that want other sizes, made by `python tools/make_icons.py`

## Adding a device

Add `<iq:product id="..."/>` to `manifest.xml` (the ids are the folder names under `%APPDATA%\Garmin\ConnectIQ\Devices`). If its launcher icon is not 40 px (see `compiler.json` in that folder), make an icon of that size with `tools/make_icons.py` and add a line to `monkey.jungle`. Then run `.\build.ps1 -All` and look at the screens with `tools\screenshot.ps1`.

## Things learned the hard way

- **Some functions exist on only some watches.** `WatchUi.getSubscreen()` (the Instinct's small round display) compiles everywhere but crashes the app on every other watch. Guard such calls with `has`, and run the screens in the simulator: the build cannot catch this.
- **Screens differ.** The Instinct 2 and 2S have a small round second display at the top right, are not touch, and are monochrome (gray draws as white).
- **Strict type checking (`-l 3`) is on.** It is annoying and it has caught real mistakes.

## Next stages

See [DESIGN.md](DESIGN.md): the phone bridge, messages, the Garmin activity, throw tracking, then Store submission (needs a Garmin developer account).
