# Apple Watch protocol notes

Apple Watch speaks the same wire contract Garmin does — see `garmin/DESIGN.md`'s "How the watch and phone
talk" section for the full design, `app/src/domain/watchLink.ts` for the phone-side rules (shared by both
watches), `garmin/source/Protocol.mc` for Garmin's side, and `WatchProtocol.swift` in this folder for
Apple's. This file only covers what's different about the Apple Watch side specifically.

## What's the same

- Every message carries `"v":1`, and the phone checks every field of a message from the watch before
  writing anything, the same way for both watches.
- `start` (phone to watch), `hello` / `score` / `finish` (watch to phone) are identical in shape and
  meaning. A score's `at` is seconds since 1970; the phone resolves conflicts by newest-time-wins, so a
  retried or late message never overwrites a newer one.
- The watch is the keeper while it's playing: scores not yet acknowledged are queued (`Round.swift`'s
  `times`/`sent` fields) and resent on the next `hello`.
- `WatchProtocol.swift`'s tests use the same example round id, course name, pars and times as
  `garmin/source/ProtocolTest.mc` and `app/src/domain/watchLink.test.ts` — see `WatchProtocolTests.swift`.
  Keep all three in step when the contract changes.

## What's different, on purpose

- **No throw tracking.** Garmin's `shot`/`unshot` messages and the "track throws?" question don't exist on
  Apple Watch (see `garmin/DESIGN.md` stage 7) — a deliberately smaller scope for this first pass, not an
  oversight.
- **No "choose your watch" step.** Garmin needs Garmin Connect to pick a device over Bluetooth; Apple
  Watch is always this phone's own paired device, so `start` is sent automatically as soon as the signed-in
  user has their own seat in an unfinished round (see `src/lib/useAppleWatch.ts`) — there's no equivalent
  of Garmin's "Start on watch" button.
- **No reachability-driven resend.** Garmin's transport needs to know when the watch reconnects to resend
  `start`. WatchConnectivity's `updateApplicationContext` (what `start` travels over) is always eventually
  delivered once the watch can receive it, reachable or not, so there's nothing extra to do on a
  reachability change for that direction — only the watch-to-phone direction (`hello`/`score`/`finish`,
  sent via `sendMessage`) needs the resend-on-reconnect behavior `WatchSync.swift` implements.
- **No saved-but-unsent round history.** Garmin keeps up to 20 finished-but-unsent rounds (`RoundStore.mc`)
  in case the player finishes several before ever reconnecting. Apple Watch's `RoundStore.swift` only keeps
  the current round — a smaller, deliberate scope cut for this first pass.
