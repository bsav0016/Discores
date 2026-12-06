// Unit tests for Round.swift (issue #161), mirroring garmin/source/RoundTest.mc's coverage of the shared scoring
// subset. Pure Foundation, no Xcode project needed: copy this file to main.swift alongside Round.swift and run
// `swiftc Round.swift main.swift -o roundtests && ./roundtests` on any Mac (top-level code needs that exact
// filename). Like Garmin's tests ("GitHub's checks cannot run Garmin's SDK, so these run locally" —
// garmin/DESIGN.md), this has no CI wiring; it's a local, fast check before a build.
import Foundation

var failures = 0

func check(_ name: String, _ condition: @autoclosure () -> Bool) {
  if condition() {
    print("ok   - \(name)")
  } else {
    print("FAIL - \(name)")
    failures += 1
  }
}

func newRound() -> Round {
  Round(id: "r1", courseName: "Test Course", pars: [3, 4, 5], startedAt: 1000)
}

func testEmptyRoundShowsPar() {
  let r = newRound()
  check("emptyRoundShowsPar: hole 0 shows par", r.shown(0) == 3)
  check("emptyRoundShowsPar: hole 2 shows par", r.shown(2) == 5)
  check("emptyRoundShowsPar: hole 0 not scored", !r.isScored(0))
  check("emptyRoundShowsPar: scoredCount is 0", r.scoredCount == 0)
  check("emptyRoundShowsPar: totalStrokes is 0", r.totalStrokes == 0)
  check("emptyRoundShowsPar: vsPar is 0", r.vsPar == 0)
}

func testFirstPressStartsFromPar() {
  var up = newRound()
  up.adjust(0, by: 1)
  check("firstPressStartsFromPar: par 3 one up is 4", up.strokes[0] == 4)
  var down = newRound()
  down.adjust(1, by: -1)
  check("firstPressStartsFromPar: par 4 one down is 3", down.strokes[1] == 3)
}

func testScoresStayBetweenOneAndThirty() {
  var r = newRound()
  for _ in 0..<10 { r.adjust(0, by: -1) }
  check("scoresStayBetweenOneAndThirty: floors at 1", r.strokes[0] == 1)
  for _ in 0..<60 { r.adjust(0, by: 1) }
  check("scoresStayBetweenOneAndThirty: caps at 30", r.strokes[0] == 30)
}

func testConfirmRecordsParOnceNotTwice() {
  var r = newRound()
  r.confirm(0)
  check("confirmRecordsParOnceNotTwice: confirm records par", r.strokes[0] == 3)
  r.adjust(0, by: 1)
  r.confirm(0)
  check("confirmRecordsParOnceNotTwice: confirm leaves a scored hole alone", r.strokes[0] == 4)
}

func testUnsentHolesAndResendAll() {
  var r = newRound()
  r.adjust(0, by: 1)
  check("unsentHoles: a scored, never-sent hole is unsent", r.unsentHoles == [0])
  r.sent[0] = r.times[0]
  check("unsentHoles: marking it sent clears it", r.unsentHoles.isEmpty)
  r.resendAll()
  check("resendAll: forgets what was sent", r.unsentHoles == [0])
}

func testTotals() {
  var r = newRound()
  r.adjust(0, by: 1) // par 3 -> 4
  r.adjust(1, by: -2) // par 4 -> 2
  check("totals: totalStrokes sums scored holes only", r.totalStrokes == 6)
  check("totals: parOfScored counts only scored holes", r.parOfScored == 7)
  check("totals: vsPar is totalStrokes - parOfScored", r.vsPar == -1)
  check("totals: totalPar sums every hole regardless of scoring", r.totalPar == 12)
}

func testVsParText() {
  check("vsParText: even par reads E", Round.vsParText(0) == "E")
  check("vsParText: over par has a plus sign", Round.vsParText(2) == "+2")
  check("vsParText: under par reads the negative number", Round.vsParText(-1) == "-1")
}

func testLastHole() {
  var r = newRound()
  check("isLastHole: false at hole 0 of 3", !r.isLastHole)
  r.hole = 2
  check("isLastHole: true at the final hole", r.isLastHole)
}

testEmptyRoundShowsPar()
testFirstPressStartsFromPar()
testScoresStayBetweenOneAndThirty()
testConfirmRecordsParOnceNotTwice()
testUnsentHolesAndResendAll()
testTotals()
testVsParText()
testLastHole()

if failures > 0 {
  print("\n\(failures) failure(s)")
  exit(1)
} else {
  print("\nall tests passed")
}
