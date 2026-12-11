import ExpoModulesCore
import ConnectIQ

// A thin carrier: it hands the phone's messages to the watch and the watch's messages to JavaScript. Every decision about
// what a message means is made in app/src/domain/watchLink.ts, where it is tested. Garmin's callbacks are Objective-C protocols,
// which a class can only adopt if it inherits from NSObject; an Expo module cannot, so a small helper class (GarminListener)
// receives them and passes them on. The first iPhone build of this file failed on exactly that, and nothing else has been
// compiled yet beyond what that build reached.

private let watchAppId = UUID(uuidString: "9460a43b-fa5b-4afa-8251-39dbcaffa5e8")!   // garmin/manifest.xml, application id

// The watch the player chose in Garmin Connect, kept so the phone still has it after the app is closed and reopened. Just the watch's
// id, model and name: no round data, and it never leaves the phone.
private let savedWatchKey = "discores.garmin.watch"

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
      self.restoreSavedWatch()
    }

    // Which watch the phone has (known), its name, and whether it is connected right now. JavaScript asks right after start().
    Function("status") { () -> [String: Any] in
      guard let device = self.device else { return ["known": false, "name": "", "connected": false] }
      let connected = ConnectIQ.sharedInstance().getDeviceStatus(device) == .connected
      return ["known": true, "name": device.friendlyName ?? "", "connected": connected]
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

  private func restoreSavedWatch() {
    guard device == nil,
          let saved = UserDefaults.standard.dictionary(forKey: savedWatchKey),
          let idText = saved["id"] as? String, let id = UUID(uuidString: idText),
          let model = saved["model"] as? String, let name = saved["name"] as? String else { return }
    use(IQDevice(id: id, modelName: model, friendlyName: name), remember: false)
  }

  private func use(_ chosen: IQDevice, remember: Bool = true) {
    device = chosen
    if remember {
      UserDefaults.standard.set(
        ["id": chosen.uuid.uuidString, "model": chosen.modelName ?? "", "name": chosen.friendlyName ?? ""],
        forKey: savedWatchKey)
    }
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
