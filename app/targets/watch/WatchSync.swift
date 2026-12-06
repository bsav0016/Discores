// Watch side of the phone <-> watch sync (issue #161), speaking the same wire contract Garmin uses
// (garmin/source/Protocol.mc, app/src/domain/watchLink.ts): every message carries "v" and "t", scores carry
// "at" (seconds since 1970) so the phone's newest-wins rule applies, and "hello" is sent so a phone that
// restarted or a watch that reconnected gets back in step. The watch is the keeper while it's playing: a
// round lives in RoundStore, and any score not yet acknowledged by the phone is retried on the next hello.
import Foundation
import WatchConnectivity

final class WatchSync: NSObject, ObservableObject, WCSessionDelegate {
  @Published private(set) var round: Round?

  override init() {
    super.init()
    round = RoundStore.load()
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
    DispatchQueue.main.async { self.sayHello() }
  }
  func sessionReachabilityDidChange(_ session: WCSession) {
    guard session.isReachable else { return }
    DispatchQueue.main.async { self.sayHello() }
  }

  /** Phone -> watch: a new round to score, or confirmation of the one already in progress. */
  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    DispatchQueue.main.async { self.applyStart(applicationContext) }
  }

  private func applyStart(_ raw: [String: Any]) {
    guard raw["v"] as? Int == 1, raw["t"] as? String == "start",
          let id = raw["r"] as? String, let name = raw["c"] as? String,
          let parsRaw = raw["p"] as? [Any] else { return }
    let pars = parsRaw.compactMap { ($0 as? NSNumber)?.intValue }
    guard pars.count == parsRaw.count, !pars.isEmpty else { return }
    // A "start" for the round already in progress doesn't reset its scores; a different (or first) round does.
    if round?.id != id {
      let fresh = Round(id: id, courseName: name, pars: pars, startedAt: Date().timeIntervalSince1970)
      round = fresh
      RoundStore.save(fresh)
    }
    resendUnsent()
  }

  private func sayHello() {
    guard WCSession.default.activationState == .activated else { return }
    let hello: [String: Any] = ["v": 1, "t": "hello", "r": round?.id as Any]
    WCSession.default.sendMessage(hello, replyHandler: nil, errorHandler: nil)
    resendUnsent()
  }

  /** Scores the phone hasn't acknowledged yet (a fresh one, or a retry after being unreachable). */
  private func resendUnsent() {
    guard let r = round, WCSession.default.activationState == .activated else { return }
    for hole in r.unsentHoles {
      let at = r.times[hole]
      let message: [String: Any] = ["v": 1, "t": "score", "r": r.id, "h": hole + 1, "s": r.strokes[hole], "at": Int(at)]
      WCSession.default.sendMessage(message, replyHandler: { [weak self] _ in
        self?.markSent(hole: hole, at: at)
      }, errorHandler: nil)
    }
  }

  /** Only marks sent if this is still the value that was sent (an edit made in the meantime must still go out). */
  private func markSent(hole: Int, at: TimeInterval) {
    guard var r = round, r.times[hole] == at else { return }
    r.sent[hole] = at
    round = r
    RoundStore.save(r)
  }

  func adjust(by delta: Int) {
    guard var r = round else { return }
    r.adjust(r.hole, by: delta)
    round = r
    RoundStore.save(r)
    resendUnsent()
  }

  /** START: records par on an untouched hole, keeps a scored one as is, and moves to the next hole. */
  func confirmAndAdvance() {
    guard var r = round else { return }
    r.confirm(r.hole)
    if !r.isLastHole { r.hole += 1 }
    round = r
    RoundStore.save(r)
    resendUnsent()
  }

  func goBack() {
    guard var r = round, r.hole > 0 else { return }
    r.hole -= 1
    round = r
    RoundStore.save(r)
  }

  /** The watch is done; the phone still reviews and finishes the round itself (see domain/watchLink.ts). */
  func finish() {
    guard let r = round else { return }
    let message: [String: Any] = ["v": 1, "t": "finish", "r": r.id, "at": Int(Date().timeIntervalSince1970)]
    WCSession.default.sendMessage(message, replyHandler: nil, errorHandler: nil)
    RoundStore.clear()
    round = nil
  }
}
