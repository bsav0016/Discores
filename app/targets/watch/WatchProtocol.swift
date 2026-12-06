// The messages between this watch app and the Discores phone app (issue #161). The phone side of the same
// contract (and the rules for what the phone does with each message) is app/src/domain/watchLink.ts; Garmin's
// is garmin/source/Protocol.mc. Keep all three in step: their test suites use the same example round id,
// course name, pars and times (see WatchProtocolTests.swift and the comment at the top of
// app/src/domain/watchLink.test.ts / garmin/source/ProtocolTest.mc).
//
// Every message is a small dictionary with short keys, because WatchConnectivity (like Garmin's transport)
// is simplest with dictionaries, arrays, strings and numbers, and every one carries "v" (the protocol
// version) so either side can refuse a version it does not know.
//
//   phone to watch  start   {"v":1,"t":"start","r":<round id>,"c":<course name>,"p":[<par>,...]}
//   watch to phone  hello   {"v":1,"t":"hello","r":<round id or null>}
//   watch to phone  score   {"v":1,"t":"score","r":<round id>,"h":<hole, from 1>,"s":<strokes>,"at":<seconds since 1970>}
//   watch to phone  finish  {"v":1,"t":"finish","r":<round id>,"at":<seconds since 1970>}
//
// Apple Watch does not implement throw tracking (garmin/DESIGN.md stage 7), so there is no shot/unshot here.
import Foundation

enum WatchProtocol {
  static let version = 1
  static let idLength = 36 // a round id is a uuid, like 3f2b8c1e-5d4a-4e6b-9a7c-0123456789ab
  static let maxName = 40 // the phone sends at most 30; the watch accepts a little more
  static let minPar = 1
  static let maxPar = 15
  static let maxHoles = 36

  /** True if this is a well-formed round id: 36 characters, hex digits with a dash at 8, 13, 18 and 23. */
  static func isRoundId(_ value: String) -> Bool {
    guard value.count == idLength else { return false }
    let chars = Array(value)
    for i in 0..<idLength {
      let isDash = i == 8 || i == 13 || i == 18 || i == 23
      if isDash {
        if chars[i] != "-" { return false }
      } else if chars[i].hexDigitValue == nil {
        return false
      }
    }
    return true
  }

  static func scoreMessage(roundId: String, hole: Int, strokes: Int, at: Int) -> [String: Any] {
    ["v": version, "t": "score", "r": roundId, "h": hole + 1, "s": strokes, "at": at]
  }

  static func finishMessage(roundId: String, at: Int) -> [String: Any] {
    ["v": version, "t": "finish", "r": roundId, "at": at]
  }

  /** `roundId` is the round being scored, or nil when there is none. `NSNull`, not Swift's `nil`, because
      this dictionary crosses the Objective-C bridge (WCSession.sendMessage), which cannot hold a bare nil. */
  static func helloMessage(roundId: String?) -> [String: Any] {
    ["v": version, "t": "hello", "r": roundId ?? NSNull()]
  }

  /** What a "start" message describes: the round id, course name and pars, or nil when any field is wrong. */
  static func parseStart(_ raw: [String: Any]) -> (id: String, courseName: String, pars: [Int])? {
    guard raw["v"] as? Int == version, raw["t"] as? String == "start" else { return nil }
    guard let id = raw["r"] as? String, isRoundId(id) else { return nil }
    guard let name = raw["c"] as? String, (1...maxName).contains(name.count) else { return nil }
    guard let parsRaw = raw["p"] as? [Any], !parsRaw.isEmpty, parsRaw.count <= maxHoles else { return nil }
    var pars: [Int] = []
    for value in parsRaw {
      guard let n = (value as? NSNumber)?.intValue, (minPar...maxPar).contains(n) else { return nil }
      pars.append(n)
    }
    return (id, name, pars)
  }
}
