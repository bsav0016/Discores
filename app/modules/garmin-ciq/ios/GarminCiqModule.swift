import ExpoModulesCore
import ConnectIQ

// A thin carrier: it hands the phone's messages to the watch and the watch's messages to JavaScript. Every decision about
// what a message means is made in app/src/domain/watchLink.ts, where it is tested. Garmin's callbacks are Objective-C protocols,
// which a class can only adopt if it inherits from NSObject; an Expo module cannot, so a small helper class (GarminListener)
// receives them and passes them on. The first iPhone build of this file failed on exactly that, and nothing else has been
// compiled yet beyond what that build reached.

private let watchAppId = UUID(uuidString: "9460a43b-fa5b-4afa-8251-39dbcaffa5e8")!   // garmin/manifest.xml, application id

public class GarminCiqModule: Module {
  private var scheme = ""
  private var device: IQDevice?
  private var app: IQApp?
  private lazy var listener = GarminListener(
    onMessage: { [weak self] message in self?.sendEvent("onMessage", ["message": message]) },
    onStatus: { [weak self] status in self?.sendEvent("onStatus", status) }
  )

  public func definition() -> ModuleDefinition {
    Name("GarminCiq")
    Events("onMessage", "onStatus", "onDevice")

    // Registers the return link (the URL scheme Garmin Connect opens after the player picks a watch).
    Function("start") { (urlScheme: String) in
      self.scheme = urlScheme
      ConnectIQ.sharedInstance().initialize(withUrlScheme: urlScheme, uiOverrideDelegate: self.listener)
    }

    // Opens Garmin Connect so the player can choose their watch (needed once).
    Function("chooseWatch") {
      ConnectIQ.sharedInstance().showDeviceSelection()
    }

    // Called with the URL Garmin Connect returned to us. True if it was Garmin's.
    Function("handleUrl") { (url: String) -> Bool in
      guard let parsed = URL(string: url), parsed.scheme == self.scheme,
            let devices = ConnectIQ.sharedInstance().parseDeviceSelectionResponse(from: parsed) as? [IQDevice],
            let first = devices.first else { return false }
      self.use(first)
      return true
    }

    AsyncFunction("send") { (message: [String: Any], promise: Promise) in
      guard let app = self.app else { promise.resolve("no-watch"); return }
      ConnectIQ.sharedInstance().sendMessage(whole(message) as? [String: Any] ?? message, to: app, progress: nil) { result in
        promise.resolve(result == .success ? "sent" : "failed")
      }
    }
  }

  private func use(_ chosen: IQDevice) {
    device = chosen
    let ciq = ConnectIQ.sharedInstance()
    ciq?.register(forDeviceEvents: chosen, delegate: listener)
    app = IQApp(uuid: watchAppId, store: nil, device: chosen)
    if let app = app { ciq?.register(forAppMessages: app, delegate: listener) }
    sendEvent("onDevice", ["name": chosen.friendlyName ?? "Garmin watch"])
  }
}

/// Receives Garmin's callbacks (they need an NSObject) and hands them to the module.
final class GarminListener: NSObject, IQDeviceEventDelegate, IQAppMessageDelegate, IQUIOverrideDelegate {
  private let onMessage: ([String: Any]) -> Void
  private let onStatus: ([String: Any]) -> Void

  init(onMessage: @escaping ([String: Any]) -> Void, onStatus: @escaping ([String: Any]) -> Void) {
    self.onMessage = onMessage
    self.onStatus = onStatus
  }

  func deviceStatusChanged(_ device: IQDevice!, status: IQDeviceStatus) {
    onStatus(["connected": status == .connected])
  }

  func receivedMessage(_ message: Any!, from app: IQApp!) {
    if let dict = message as? [String: Any] { onMessage(dict) }
  }

  func needsToInstallConnectMobile() {
    onStatus(["connected": false, "needsGarminConnect": true])
  }
}

/// JavaScript numbers can arrive as doubles, but the watch wants a whole number as an integer (a version of 1.0 would not equal 1
/// there), so a whole double becomes an Int. Lists and dictionaries are converted inside.
func whole(_ value: Any) -> Any {
  if let d = value as? Double, d.truncatingRemainder(dividingBy: 1) == 0, abs(d) < 1e15 { return Int(d) }
  if let dict = value as? [String: Any] { return dict.mapValues { whole($0) } }
  if let list = value as? [Any] { return list.map { whole($0) } }
  return value
}
