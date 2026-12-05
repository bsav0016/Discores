# Discores for Garmin (Connect IQ)

A native Garmin watch app, written in Monkey C. It is separate from the Expo app in `app/` and will be published to the Connect IQ Store (not Google Play, not Wear OS).

**Status: scaffold only (stages 1 and 2).** It opens one screen that says "Discores" and builds for 20 devices (Fenix 7 and 8, Epix 2, Forerunner 965 and 970, Instinct 2). There is no phone link and no scoring yet. See issues #142 and #144.

## Build and run (Windows)

1. Install the Connect IQ SDK with the SDK Manager from developer.garmin.com (SDK 9.3.0 was used) and download the device profiles you want. No Garmin account is needed for development.
2. Install Java 17 or newer (JDK 21 was used) and either put it on PATH or set `JAVA_HOME`.
3. Make a developer key once, **outside this repo**:
   ```
   openssl genrsa -out developer_key.pem 4096
   openssl pkcs8 -topk8 -inform PEM -outform DER -in developer_key.pem -out developer_key.der -nocrypt
   ```
   Back it up. The Connect IQ Store ties your app to this key, so losing it means you cannot update a published app.
4. Point the script at it, then build and run in the simulator:
   ```
   $env:CIQ_DEVELOPER_KEY = "C:\path\to\developer_key.der"
   .\build.ps1 -Run                      # Fenix 7, in the simulator
   .\build.ps1 -Run -Device instinct2    # another device
   .\build.ps1 -All                      # build every device in the manifest
   ```
   `-All` fails if any device fails **or warns**. The compiler only warns about some real problems (an unknown device id, a launcher icon of the wrong size), so a warning counts as a failure.

`build.ps1` calls the compiler directly because the SDK's `monkeyc.bat` fails when the path has a space (such as `C:\Users\First Last\...`).

## Layout

- `manifest.xml`: app id, type (`watch-app`), minimum API level 3.2.0 (the Instinct 2 line is the oldest) and the device list
- `monkey.jungle`: build configuration; devices whose launcher icon is not 40 px point at a `resources-iconNN` folder
- `source/`: Monkey C code
- `resources/`: strings and the 40 px launcher icon
- `resources-icon54` to `resources-icon65`: launcher icons for the devices that want other sizes, made by `python tools/make_icons.py`

## Adding a device

Add `<iq:product id="..."/>` to `manifest.xml` (the ids are the folder names under `%APPDATA%\Garmin\ConnectIQ\Devices`). If its launcher icon is not 40 px (see `compiler.json` in that folder), make an icon of that size with `tools/make_icons.py` and add a line to `monkey.jungle`. Then run `.\build.ps1 -All`.

## Screens to keep in mind later

The Instinct 2 and 2S have a small round secondary display at the top right and a rectangular main screen; the Instinct 2 line is not touch and has a monochrome display. Real screens must be laid out around that circle.

## Next stages

Phone communication through Garmin Connect Mobile, scoring screens, then Store submission (needs a Garmin developer account).
