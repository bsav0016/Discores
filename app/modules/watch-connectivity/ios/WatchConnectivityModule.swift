// Phone side of the Watch sync (issue #147). Sends the signed-in user's own current round to the watch
// (WCSession.updateApplicationContext: always-latest, delivered even if the watch app isn't foregrounded)
// and relays score taps the watch sends back as the "onWatchMessage" event. The watch never sees — and
// this module never sends — any other player's seat; the JS side is responsible for building that payload
// from the user's own seat only, the same rule the phone's own round screen already enforces.
import ExpoModulesCore
import WatchConnectivity

public class WatchConnectivityModule: Module {
  private var delegate: SessionDelegate?

  public func definition() -> ModuleDefinition {
    Name("WatchConnectivity")

    Events("onWatchMessage")

    Function("isSupported") {
      WCSession.isSupported()
    }

    Function("activate") {
      guard WCSession.isSupported() else { return }
      let session = WCSession.default
      let delegate = SessionDelegate { [weak self] message in
        self?.sendEvent("onWatchMessage", message)
      }
      self.delegate = delegate
      session.delegate = delegate
      session.activate()
    }

    // `context` is sent as-is; keep it JSON-plist-safe (strings, numbers, bools, arrays/dicts of those).
    Function("updateContext") { (context: [String: Any]) in
      // A phone with no Apple Watch paired (a Garmin player's) has nothing to send to, and Apple's call throws there.
      let session = WCSession.default
      guard WCSession.isSupported(), session.activationState == .activated, session.isPaired, session.isWatchAppInstalled else { return }
      try? session.updateApplicationContext(context)
    }
  }
}

private class SessionDelegate: NSObject, WCSessionDelegate {
  private let onMessage: ([String: Any]) -> Void

  init(onMessage: @escaping ([String: Any]) -> Void) {
    self.onMessage = onMessage
  }

  func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {}
  func sessionDidBecomeInactive(_ session: WCSession) {}
  func sessionDidDeactivate(_ session: WCSession) {
    session.activate() // a new watch was paired, or the session needs restarting
  }

  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    onMessage(message)
  }
}
