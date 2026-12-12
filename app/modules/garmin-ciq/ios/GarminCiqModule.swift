import ExpoModulesCore
import ConnectIQ

// A thin carrier: it hands the phone's messages to the watch and the watch's messages to JavaScript. Every decision about
// what a message means is made in app/src/domain/watchLink.ts, where it is tested. Garmin's callbacks are Objective-C protocols,
// which a class can only adopt if it inherits from NSObject; an Expo module cannot, so a small helper class (GarminListener)
// receives them and passes them on. The first iPhone build of this file failed on exactly that, and nothing else has been
// compiled yet beyond what that build reached.

// The watch apps this phone talks to: the public Connect IQ Store app first, then the beta. Garmin's Store will not move a beta
// app to public; the public upload needs its own application id. So one phone build knows both, and a store release of the phone
// is not needed when the watch app goes public. garmin/manifest.xml carries one of these ids (the beta's until the public upload).
// Keep in step with WATCH_APP_IDS in the Android module and garmin/STORE.md; app/src/native/garminIds.test.ts checks all three.
private let publicWatchAppId = UUID(uuidString: "b47d7d58-b843-48b9-93c5-654a86a04438")!   // Connect IQ Store, public
private let betaWatchAppId = UUID(uuidString: "9460a43b-fa5b-4afa-8251-39dbcaffa5e8")!     // Connect IQ Store, beta (0.1.x)
private let watchAppIds = [publicWatchAppId, betaWatchAppId]

// The watch the player chose in Garmin Connect, kept so the phone still has it after the app is closed and reopened. Just the watch's
// id, model and name: no round data, and it never leaves the phone.
private let savedWatchKey = "discores.garmin.watch"
// Which of the two watch apps last spoke to the phone, so replies go to that one only.
private let savedWatchAppKey = "discores.garmin.watchApp"

public class GarminCiqModule: Module {
  private var scheme = ""
  private var device: IQDevice?
  // One IQApp per watch app id, for the chosen watch. `active` is the one that last sent a message; until one has, a send tries
  // each in turn (public first) and stops at the first that Garmin accepts.
  private var apps: [IQApp] = []
  private var active: IQApp?
  private lazy var listener = GarminListener(
    onMessage: { [weak self] message, from in
      self?.heard(from)
      self?.sendEvent("onMessage", ["message": message])
    },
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
      guard !self.apps.isEmpty else { promise.resolve("no-watch"); return }
      let body = whole(message) as? [String: Any] ?? message
      let targets = self.active.map { [$0] } ?? self.apps
      self.send(body, to: targets, promise: promise)
    }
  }

  /// Sends to the first app in `targets` that Garmin accepts the message for. Only the watch app that is installed should accept it.
  private func send(_ body: [String: Any], to targets: [IQApp], promise: Promise) {
    guard let app = targets.first else { promise.resolve("failed"); return }
    ConnectIQ.sharedInstance().sendMessage(body, to: app, progress: nil) { result in
      if result == .success { promise.resolve("sent") } else { self.send(body, to: Array(targets.dropFirst()), promise: promise) }
    }
  }

  /// A message came from `app`: that is the watch app on the wrist, so replies go to it from now on.
  private func heard(_ app: IQApp?) {
    guard let app = app, let match = apps.first(where: { $0.uuid == app.uuid }) else { return }
    if active?.uuid != match.uuid {
      active = match
      UserDefaults.standard.set(match.uuid.uuidString, forKey: savedWatchAppKey)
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
    apps = watchAppIds.compactMap { IQApp(uuid: $0, store: nil, device: chosen) }
    apps.forEach { ciq?.register(forAppMessages: $0, delegate: listener) }
    let lastHeard = UserDefaults.standard.string(forKey: savedWatchAppKey).flatMap { UUID(uuidString: $0) }
    active = apps.first(where: { $0.uuid == lastHeard })
    sendEvent("onDevice", ["name": chosen.friendlyName ?? "Garmin watch"])
  }
}

/// Receives Garmin's callbacks (they need an NSObject) and hands them to the module.
final class GarminListener: NSObject, IQDeviceEventDelegate, IQAppMessageDelegate, IQUIOverrideDelegate {
  private let onMessage: ([String: Any], IQApp?) -> Void
  private let onStatus: ([String: Any]) -> Void

  init(onMessage: @escaping ([String: Any], IQApp?) -> Void, onStatus: @escaping ([String: Any]) -> Void) {
    self.onMessage = onMessage
    self.onStatus = onStatus
  }

  func deviceStatusChanged(_ device: IQDevice!, status: IQDeviceStatus) {
    onStatus(["connected": status == .connected])
  }

  func receivedMessage(_ message: Any!, from app: IQApp!) {
    if let dict = message as? [String: Any] { onMessage(dict, app) }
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
