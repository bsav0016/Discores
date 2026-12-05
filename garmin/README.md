# Discores for Garmin (Connect IQ)

A native Garmin watch app, written in Monkey C. It is separate from the Expo app in `app/` and will be published to the Connect IQ Store (not Google Play, not Wear OS).

**Status: stage 1, scaffold only.** It opens one screen that says "Discores". There is no phone link and no scoring yet. See issue #142 for the plan.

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
   .\build.ps1 -Run
   ```

`build.ps1` calls the compiler directly because the SDK's `monkeyc.bat` fails when the path has a space (such as `C:\Users\First Last\...`).

## Layout

- `manifest.xml`: app id, type (`watch-app`), minimum API level 4.2.0 and the device list (Fenix 7 for now)
- `monkey.jungle`: build configuration
- `source/`: Monkey C code
- `resources/`: strings and the launcher icon (40 x 40 for the Fenix 7)

## Next stages

More devices (Fenix 8, Epix 2, Forerunner 965, Instinct 2), phone communication through Garmin Connect Mobile, scoring screens, then Store submission (needs a Garmin developer account).
