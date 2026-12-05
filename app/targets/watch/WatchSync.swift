// Watch side of the phone <-> watch sync (issue #147). Receives the phone's applicationContext (the
// signed-in user's own seat only — the phone never sends anyone else's scores) and sends taps back as
// plain messages. No offline queueing: if the phone isn't reachable, a tap just doesn't arrive, matching
// the stage 2 scope decided for this feature (no standalone, phone-absent scoring yet).
import Foundation
import WatchConnectivity

final class WatchSync: NSObject, ObservableObject, WCSessionDelegate {
  @Published private(set) var roundId: String?
  @Published private(set) var courseName = ""
  @Published private(set) var holeCount = 18
  @Published private(set) var pars: [Int] = []
  @Published private(set) var hole = 1
  @Published private(set) var myScores: [Int: Int] = [:]

  override init() {
    super.init()
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {}
  func sessionReachabilityDidChange(_ session: WCSession) {}

  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    DispatchQueue.main.async { self.apply(applicationContext) }
  }

  private func apply(_ context: [String: Any]) {
    roundId = context["roundId"] as? String
    courseName = context["courseName"] as? String ?? ""
    holeCount = context["holeCount"] as? Int ?? 18
    pars = (context["pars"] as? [NSNumber])?.map { $0.intValue } ?? []
    hole = context["hole"] as? Int ?? 1
    if let raw = context["myScores"] as? [String: Any] {
      myScores = Dictionary(uniqueKeysWithValues: raw.compactMap { key, value -> (Int, Int)? in
        guard let h = Int(key), let strokes = (value as? NSNumber)?.intValue else { return nil }
        return (h, strokes)
      })
    } else {
      myScores = [:]
    }
  }

  func par(forHole hole: Int) -> Int {
    guard hole >= 1, hole <= pars.count else { return 3 }
    return pars[hole - 1]
  }

  /// Updates the local display immediately (so the tap feels instant) and sends the new count to the phone.
  /// The phone is the source of truth: if it disagrees, the next applicationContext update corrects us.
  func send(hole: Int, strokes: Int) {
    myScores[hole] = strokes
    guard let roundId, WCSession.default.activationState == .activated else { return }
    WCSession.default.sendMessage(["roundId": roundId, "hole": hole, "strokes": strokes], replyHandler: nil, errorHandler: nil)
  }
}
