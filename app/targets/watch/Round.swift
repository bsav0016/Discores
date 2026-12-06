// One round being scored on the watch (issue #161). Pure data and arithmetic: no WatchKit or SwiftUI import,
// so it can be tested without the simulator. Mirrors garmin/source/Round.mc's scoring subset — throw tracking
// is a Garmin-only feature (garmin/DESIGN.md stage 7) and is explicitly out of scope here.
//
// Every round on Apple Watch is started by the phone (there's no "start on watch" standalone flow the way
// Garmin has one), so `id` is always the phone's round id, never empty.
import Foundation

struct Round: Equatable, Codable {
  static let minStrokes = 1
  static let maxStrokes = 30

  var id: String
  var courseName: String
  var pars: [Int]
  var strokes: [Int]
  var hole: Int // 0-based index of the hole being scored
  var startedAt: TimeInterval // seconds since 1970
  /** When each hole's score was last set (seconds since 1970, 0 while unscored). The phone keeps the newest. */
  var times: [TimeInterval]
  /** The time of each hole's score as last handed to the phone, so only a changed hole is sent again (0 = not sent). */
  var sent: [TimeInterval]

  init(id: String, courseName: String, pars: [Int], startedAt: TimeInterval) {
    self.id = id
    self.courseName = courseName
    self.pars = pars
    self.startedAt = startedAt
    self.hole = 0
    self.strokes = Array(repeating: 0, count: pars.count)
    self.times = Array(repeating: 0, count: pars.count)
    self.sent = Array(repeating: 0, count: pars.count)
  }

  var holeCount: Int { pars.count }
  func par(ofHole h: Int) -> Int { pars[h] }
  func isScored(_ h: Int) -> Bool { strokes[h] > 0 }

  /** What the hole screen shows: the score if there is one, otherwise the par. */
  func shown(_ h: Int) -> Int { isScored(h) ? strokes[h] : pars[h] }

  /** Up (+1) or Down (-1) from what is shown, kept between 1 and 30. */
  mutating func adjust(_ h: Int, by delta: Int) {
    strokes[h] = min(Round.maxStrokes, max(Round.minStrokes, shown(h) + delta))
    times[h] = Date().timeIntervalSince1970
  }

  /** Confirming a hole that has not been touched records par; a scored hole is left as it is. */
  mutating func confirm(_ h: Int) {
    guard !isScored(h) else { return }
    strokes[h] = pars[h]
    times[h] = Date().timeIntervalSince1970
  }

  /** The holes whose score the phone has not been given yet (or was given an older one). */
  var unsentHoles: [Int] {
    (0..<strokes.count).filter { strokes[$0] > 0 && times[$0] != sent[$0] }
  }

  /** Forget what was sent, so every scored hole goes again (a phone that was away, or that has just reconnected). */
  mutating func resendAll() {
    for i in sent.indices { sent[i] = 0 }
  }

  var isLastHole: Bool { hole >= holeCount - 1 }
  var scoredCount: Int { strokes.filter { $0 > 0 }.count }
  var totalStrokes: Int { strokes.reduce(0, +) }

  /** Par of only the holes scored so far, so "vs par" is fair part-way through. */
  var parOfScored: Int {
    zip(strokes, pars).reduce(0) { total, pair in total + (pair.0 > 0 ? pair.1 : 0) }
  }

  var vsPar: Int { totalStrokes - parOfScored }
  var totalPar: Int { pars.reduce(0, +) }

  /** "E", "+2" or "-1". */
  static func vsParText(_ v: Int) -> String {
    if v == 0 { return "E" }
    return v > 0 ? "+\(v)" : "\(v)"
  }
}
