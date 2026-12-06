// Tests for WatchProtocol (issue #161). The example round id, course, pars and times are the same ones
// garmin/source/ProtocolTest.mc and app/src/domain/watchLink.test.ts use, so all three sides cannot drift
// apart without a test failing — see the comment at the top of WatchProtocol.swift.
//
// Pure Foundation, no Xcode project needed: copy this file to main.swift alongside WatchProtocol.swift and
// run `swiftc WatchProtocol.swift main.swift -o watchprotocoltests && ./watchprotocoltests` on any Mac.
import Foundation

let exampleId = "3f2b8c1e-5d4a-4e6b-9a7c-0123456789ab"
let exampleCourse = "Maple Hill"
let examplePars = [3, 3, 4]
let now = 1_800_000_000

func startMessage() -> [String: Any] {
  ["v": 1, "t": "start", "r": exampleId, "c": exampleCourse, "p": examplePars]
}

var failures = 0

func check(_ name: String, _ condition: @autoclosure () -> Bool) {
  if condition() {
    print("ok   - \(name)")
  } else {
    print("FAIL - \(name)")
    failures += 1
  }
}

func testIsRoundId() {
  check("isRoundId: the example id is a uuid", WatchProtocol.isRoundId(exampleId))
  check("isRoundId: upper case is fine", WatchProtocol.isRoundId(exampleId.uppercased()))
  check("isRoundId: empty is refused", !WatchProtocol.isRoundId(""))
  check("isRoundId: too long is refused", !WatchProtocol.isRoundId(exampleId + "x"))
  check("isRoundId: too short is refused", !WatchProtocol.isRoundId(String(exampleId.dropLast())))
  check("isRoundId: a dash in the wrong place is refused", !WatchProtocol.isRoundId("3f2b8c1e5-d4a-4e6b-9a7c-0123456789ab"))
  check("isRoundId: a non-hex digit is refused", !WatchProtocol.isRoundId("3f2b8c1e-5d4a-4e6b-9a7c-0123456789ag"))
}

func testScoreMessageCarriesTheHoleFromOneAndTheStrokes() {
  let m = WatchProtocol.scoreMessage(roundId: exampleId, hole: 6, strokes: 4, at: now - 5)
  check("scoreMessage: v", m["v"] as? Int == 1)
  check("scoreMessage: t", m["t"] as? String == "score")
  check("scoreMessage: r", m["r"] as? String == exampleId)
  check("scoreMessage: hole index 6 is hole 7 on the phone", m["h"] as? Int == 7)
  check("scoreMessage: s", m["s"] as? Int == 4)
  check("scoreMessage: at", m["at"] as? Int == now - 5)
  check("scoreMessage: nothing else goes over the air", m.count == 6)
}

func testFinishMessageNamesTheRoundAndTheTime() {
  let m = WatchProtocol.finishMessage(roundId: exampleId, at: now - 5)
  check("finishMessage: v", m["v"] as? Int == 1)
  check("finishMessage: t", m["t"] as? String == "finish")
  check("finishMessage: r", m["r"] as? String == exampleId)
  check("finishMessage: at", m["at"] as? Int == now - 5)
  check("finishMessage: nothing else goes over the air", m.count == 4)
}

func testHelloNamesTheRoundOnlyWhenThereIsOne() {
  let withRound = WatchProtocol.helloMessage(roundId: exampleId)
  check("helloMessage: names the round", withRound["r"] as? String == exampleId)
  let withoutRound = WatchProtocol.helloMessage(roundId: nil)
  check("helloMessage: NSNull when there is none", withoutRound["r"] is NSNull)
  check("helloMessage: t", withoutRound["t"] as? String == "hello")
  check("helloMessage: v", withoutRound["v"] as? Int == 1)
}

func testAStartMessageIsParsed() {
  guard let parsed = WatchProtocol.parseStart(startMessage()) else {
    check("parseStart: a good start message parses", false)
    return
  }
  check("parseStart: id", parsed.id == exampleId)
  check("parseStart: courseName", parsed.courseName == exampleCourse)
  check("parseStart: pars", parsed.pars == examplePars)
}

func testABadStartMessageIsRefused() {
  check("parseStart: another version is refused", WatchProtocol.parseStart(["v": 2, "t": "start", "r": exampleId, "c": "x", "p": [3]]) == nil)
  check("parseStart: the watch's own message type is refused", WatchProtocol.parseStart(["v": 1, "t": "score", "r": exampleId, "c": "x", "p": [3]]) == nil)

  var m = startMessage(); m["r"] = "not-a-uuid"
  check("parseStart: a bad round id is refused", WatchProtocol.parseStart(m) == nil)

  m = startMessage(); m["c"] = ""
  check("parseStart: an empty name is refused", WatchProtocol.parseStart(m) == nil)

  m = startMessage(); m["c"] = String(repeating: "x", count: 41)
  check("parseStart: a name over 40 characters is refused", WatchProtocol.parseStart(m) == nil)

  m = startMessage(); m["p"] = [Int]()
  check("parseStart: no holes is refused", WatchProtocol.parseStart(m) == nil)

  m = startMessage(); m["p"] = Array(repeating: 3, count: 37)
  check("parseStart: too many holes is refused", WatchProtocol.parseStart(m) == nil)

  m = startMessage(); m["p"] = [3, 0, 4]
  check("parseStart: par 0 is refused", WatchProtocol.parseStart(m) == nil)

  m = startMessage(); m["p"] = [3, 16, 4]
  check("parseStart: par 16 is refused", WatchProtocol.parseStart(m) == nil)

  check("parseStart: par 15 (the top of the range) is accepted", WatchProtocol.parseStart(["v": 1, "t": "start", "r": exampleId, "c": "x", "p": [15]]) != nil)
}

testIsRoundId()
testScoreMessageCarriesTheHoleFromOneAndTheStrokes()
testFinishMessageNamesTheRoundAndTheTime()
testHelloNamesTheRoundOnlyWhenThereIsOne()
testAStartMessageIsParsed()
testABadStartMessageIsRefused()

if failures > 0 {
  print("\n\(failures) failure(s)")
  exit(1)
} else {
  print("\nall tests passed")
}
