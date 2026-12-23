import Toybox.Lang;
import Toybox.Application;
import Toybox.Position;
import Toybox.Test;

// Tests for Protocol: the messages between the watch and the phone. The example round id and times are the same as in the phone's
// tests (app/src/domain/watchLink.test.ts), so the two sides cannot drift apart without a test failing.

const EXAMPLE_ID = "3f2b8c1e-5d4a-4e6b-9a7c-0123456789ab";

function truthy(value as Object?) as Boolean {
    return value instanceof Boolean && (value as Boolean);
}

function isNull(value as Object?) as Boolean {
    return value == null;
}

function startMessage() as Dictionary {
    return { "v" => 1, "t" => "start", "r" => EXAMPLE_ID, "c" => "Maple Hill", "p" => [3, 3, 4] };
}

function sharedRound() as Round {
    var round = new Round("Maple Hill", [3, 3, 4, 3, 5, 3, 4] as Array<Number>, 1000);
    round.id = EXAMPLE_ID;
    return round;
}

(:test)
function aRoundIdIsAUuid(logger as Logger) as Boolean {
    Test.assert(Protocol.isRoundId(EXAMPLE_ID));
    Test.assert(Protocol.isRoundId("3F2B8C1E-5D4A-4E6B-9A7C-0123456789AB"));   // upper case is fine
    Test.assert(!Protocol.isRoundId(""));
    Test.assert(!Protocol.isRoundId("abc"));
    Test.assert(!Protocol.isRoundId(EXAMPLE_ID + "x"));                        // too long
    Test.assert(!Protocol.isRoundId("3f2b8c1e-5d4a-4e6b-9a7c-0123456789a"));   // too short
    Test.assert(!Protocol.isRoundId("3f2b8c1e5-d4a-4e6b-9a7c-0123456789ab"));  // dash in the wrong place
    Test.assert(!Protocol.isRoundId("3f2b8c1e-5d4a-4e6b-9a7c-0123456789ag"));  // not a hex digit
    Test.assert(!Protocol.isRoundId(5));
    Test.assert(!Protocol.isRoundId(null));
    return true;
}

(:test)
function aScoreMessageCarriesTheHoleFromOneAndTheStrokes(logger as Logger) as Boolean {
    var round = sharedRound();
    round.strokes[6] = 4;
    var m = Protocol.scoreMessage(round, 6, 1799999995);
    Test.assertEqual(m["v"] as Number, 1);
    Test.assertEqual(m["t"] as String, "score");
    Test.assertEqual(m["r"] as String, EXAMPLE_ID);
    Test.assertEqual(m["h"] as Number, 7);                       // hole index 6 is hole 7 on the phone
    Test.assertEqual(m["s"] as Number, 4);
    Test.assertEqual(m["at"] as Number, 1799999995);
    Test.assertEqual(m.size(), 6);                     // nothing else goes over the air
    return true;
}

(:test)
function aFinishMessageNamesTheRoundAndTheTime(logger as Logger) as Boolean {
    var m = Protocol.finishMessage(sharedRound(), 1799999995);
    Test.assertEqual(m["v"] as Number, 1);
    Test.assertEqual(m["t"] as String, "finish");
    Test.assertEqual(m["r"] as String, EXAMPLE_ID);
    Test.assertEqual(m["at"] as Number, 1799999995);
    Test.assertEqual(m.size(), 4);
    return true;
}

(:test)
function aHelloNamesTheRoundOnlyWhenThePhoneKnowsIt(logger as Logger) as Boolean {
    Test.assertEqual(Protocol.helloMessage(sharedRound())["r"] as String, EXAMPLE_ID);
    Test.assert(isNull(Protocol.helloMessage(null)["r"] as Object?));
    Test.assert(isNull(Protocol.helloMessage(newRound())["r"] as Object?));   // a round started on the watch is not shared
    Test.assertEqual(Protocol.helloMessage(null)["t"] as String, "hello");
    Test.assertEqual(Protocol.helloMessage(null)["v"] as Number, 1);
    return true;
}

(:test)
function onlyARoundFromThePhoneIsShared(logger as Logger) as Boolean {
    Test.assert(Protocol.isShared(sharedRound()));
    Test.assert(!Protocol.isShared(newRound()));
    return true;
}

(:test)
function aStartMessageBecomesARound(logger as Logger) as Boolean {
    var round = Protocol.parseStart(startMessage(), 1800000000);
    if (round == null) {
        return false;
    }
    Test.assertEqual(round.id, EXAMPLE_ID);
    Test.assertEqual(round.courseName, "Maple Hill");
    Test.assert(sameNumbers(round.pars, [3, 3, 4] as Array<Number>));
    Test.assertEqual(round.startedAt, 1800000000);
    Test.assertEqual(round.hole, 0);
    Test.assertEqual(round.scoredCount(), 0);
    return true;
}

(:test)
function aBadStartMessageIsRefused(logger as Logger) as Boolean {
    Test.assert(Protocol.parseStart(null, 1) == null);
    Test.assert(Protocol.parseStart("start", 1) == null);
    Test.assert(Protocol.parseStart([1, 2], 1) == null);
    Test.assert(Protocol.parseStart({} as Dictionary, 1) == null);

    var m = startMessage();
    m["v"] = 2;
    Test.assert(Protocol.parseStart(m, 1) == null);                    // another version

    m = startMessage();
    m["t"] = "score";
    Test.assert(Protocol.parseStart(m, 1) == null);                    // the watch never accepts its own message types

    m = startMessage();
    m["r"] = "not-a-uuid";
    Test.assert(Protocol.parseStart(m, 1) == null);

    m = startMessage();
    m["c"] = "";
    Test.assert(Protocol.parseStart(m, 1) == null);                    // no name

    m = startMessage();
    m["c"] = "0123456789012345678901234567890123456789X";              // 41 characters
    Test.assert(Protocol.parseStart(m, 1) == null);

    m = startMessage();
    m["c"] = 7;
    Test.assert(Protocol.parseStart(m, 1) == null);

    m = startMessage();
    m["p"] = [] as Array<Number>;
    Test.assert(Protocol.parseStart(m, 1) == null);                    // no holes

    m = startMessage();
    var tooMany = [] as Array<Number>;
    for (var i = 0; i < 37; i++) {
        tooMany.add(3);
    }
    m["p"] = tooMany;
    Test.assert(Protocol.parseStart(m, 1) == null);

    m = startMessage();
    m["p"] = [3, 0, 4] as Array<Number>;                               // par 0
    Test.assert(Protocol.parseStart(m, 1) == null);

    m = startMessage();
    m["p"] = [3, 16, 4] as Array<Number>;                              // par 16
    Test.assert(Protocol.parseStart(m, 1) == null);

    m = startMessage();
    m["p"] = [3, "4", 4];                                              // a par that is not a number
    Test.assert(Protocol.parseStart(m, 1) == null);

    m = startMessage();
    m["p"] = 5;
    Test.assert(Protocol.parseStart(m, 1) == null);
    return true;
}

(:test)
function theRoundIdSurvivesBeingSavedOnTheWatch(logger as Logger) as Boolean {
    var round = sharedRound();
    var back = Round.fromDict(round.toDict());
    if (back == null) {
        return false;
    }
    Test.assertEqual(back.id, EXAMPLE_ID);
    return true;
}

(:test)
function aRoundSavedBeforeThePhoneLinkStillLoads(logger as Logger) as Boolean {
    var d = newRound().toDict();
    d.remove("id");                                                    // how an older version of the app saved it
    var back = Round.fromDict(d);
    if (back == null) {
        return false;
    }
    Test.assertEqual(back.id, "");
    return true;
}

(:test)
function aHoleScoredOnTheWatchWaitsToBeSentUntilTheNextFlush(logger as Logger) as Boolean {
    var round = sharedRound();
    Test.assertEqual(round.unsentHoles().size(), 0);
    round.adjust(0, 1);                                  // hole 1 touched
    round.confirm(1);                                    // hole 2 confirmed at par
    Test.assert(sameNumbers(round.unsentHoles(), [0, 1] as Array<Number>));
    round.sent[0] = round.times[0];                      // hole 1 was sent
    Test.assert(sameNumbers(round.unsentHoles(), [1] as Array<Number>));
    round.resendAll();
    Test.assert(sameNumbers(round.unsentHoles(), [0, 1] as Array<Number>));
    return true;
}

(:test)
function aChangedHoleIsSentAgainWithTheNewTime(logger as Logger) as Boolean {
    var round = sharedRound();
    round.confirm(0);
    round.sent[0] = round.times[0];
    round.times[0] = round.times[0] + 5;                 // changed later
    Test.assert(sameNumbers(round.unsentHoles(), [0] as Array<Number>));
    return true;
}

(:test)
function timesAndSentSurviveBeingSaved(logger as Logger) as Boolean {
    var round = sharedRound();
    round.confirm(2);
    round.sent[2] = round.times[2];
    var back = Round.fromDict(round.toDict());
    if (back == null) {
        return false;
    }
    Test.assertEqual(back.times[2], round.times[2]);
    Test.assertEqual(back.sent[2], round.sent[2]);
    Test.assertEqual(back.unsentHoles().size(), 0);
    return true;
}

(:test)
function aRoundSavedBeforeScoresHadTimesGetsTheStartTime(logger as Logger) as Boolean {
    var round = sharedRound();
    round.strokes[1] = 4;
    var d = round.toDict();
    d.remove("times");
    d.remove("sent");
    var back = Round.fromDict(d);
    if (back == null) {
        return false;
    }
    Test.assertEqual(back.times[1], 1000);               // the round's start
    Test.assertEqual(back.times[0], 0);
    Test.assertEqual(back.sent[1], 0);
    return true;
}

(:test)
function theSameRoundFromThePhoneKeepsTheScoresInHand(logger as Logger) as Boolean {
    var current = sharedRound();
    current.confirm(0);
    var again = Protocol.parseStart(startMessage(), 1800000000);
    if (again == null) {
        return false;
    }
    Test.assert(Link.accept(current, again) == current);
    var other = startMessage();
    other["r"] = "99999999-5d4a-4e6b-9a7c-0123456789ab";
    var different = Protocol.parseStart(other, 1800000000);
    if (different == null) {
        return false;
    }
    Test.assert(Link.accept(current, different) == different);
    Test.assert(Link.accept(null, again) == again);
    return true;
}

(:test)
function aStartMessageSaysWhetherToTrackThrows(logger as Logger) as Boolean {
    var off = Protocol.parseStart(startMessage(), 1800000000);
    var m = startMessage();
    m["x"] = 1;
    var on = Protocol.parseStart(m, 1800000000);
    if (off == null || on == null) {
        return false;
    }
    Test.assert(!(off.track as Boolean));                                           // no x: not tracking
    Test.assert(on.track);
    m["x"] = 0;
    var zero = Protocol.parseStart(m, 1800000000);
    Test.assert(zero != null && !(zero.track as Boolean));
    return true;
}

(:test)
function aThrowCountsAStrokeAndKeepsThePosition(logger as Logger) as Boolean {
    var round = sharedRound();
    round.track = true;
    round.recordThrow(0, 40.5d, -105.2d, 5, 1800000000);
    round.recordThrow(0, null, null, null, 1800000030);                  // no position: still a stroke
    Test.assertEqual(round.strokes[0], 2);
    Test.assertEqual(round.throwsOnHole(0), 2);
    Test.assertEqual(round.times[0], 1800000030);
    Test.assertEqual(round.shots[0]["k"] as String, "throw");
    Test.assertEqual(round.shots[1]["k"] as String, "unknown");
    var noPosition = (round.shots[1]["la"] == null) as Boolean;
    Test.assert(noPosition);
    return true;
}

(:test)
function holedScoresTheHoleAtTheThrowsCountedAndKeepsAnEditedScore(logger as Logger) as Boolean {
    var round = sharedRound();
    round.recordThrow(0, 40.5d, -105.2d, 5, 1800000000);
    round.recordThrow(0, 40.5d, -105.1d, 5, 1800000030);
    round.recordHoled(0, 40.5d, -105.0d, 5, 1800000060);
    Test.assert(round.isHoled(0));
    Test.assertEqual(round.strokes[0], 2);                              // the holed tap is not a stroke
    Test.assertEqual(round.throwsOnHole(0), 2);

    round.recordThrow(1, 40.5d, -105.2d, 5, 1800000100);
    round.adjust(1, 1);                                                // the player corrects the count to 2
    round.recordHoled(1, 40.5d, -105.0d, 5, 1800000130);
    Test.assertEqual(round.strokes[1], 2);                              // holed does not overwrite what was already scored
    return true;
}

(:test)
function aShotMessageCarriesTheHoleFromOneAndOnlyAPositionThatExists(logger as Logger) as Boolean {
    var round = sharedRound();
    round.recordThrow(2, 40.5d, -105.2d, 5, 1800000000);
    round.recordThrow(2, null, null, null, 1800000030);
    var m = Protocol.shotMessage(round, 0);
    Test.assertEqual(m["h"] as Number, 3);
    Test.assertEqual(m["k"] as String, "throw");
    Test.assertEqual(m["r"] as String, EXAMPLE_ID);
    Test.assertEqual(m["at"] as Number, 1800000000);
    Test.assertEqual(m["ac"] as Number, 5);
    Test.assertEqual(m.size(), 9);
    var n = Protocol.shotMessage(round, 1);
    Test.assertEqual(n["k"] as String, "unknown");
    Test.assertEqual(n.size(), 6);                                      // no la, lo or ac without a position
    return true;
}

(:test)
function throwsWaitToBeSentAndGoAgainWhenResent(logger as Logger) as Boolean {
    var round = sharedRound();
    round.recordThrow(0, 40.5d, -105.2d, 5, 1800000000);
    round.recordHoled(0, 40.5d, -105.0d, 5, 1800000030);
    Test.assertEqual(round.unsentShotCount(), 2);
    round.shotsSent = 2;
    Test.assertEqual(round.unsentShotCount(), 0);
    round.resendAll();
    Test.assertEqual(round.unsentShotCount(), 2);
    return true;
}

(:test)
function trackingAndThrowsSurviveBeingSaved(logger as Logger) as Boolean {
    var round = sharedRound();
    round.track = true;
    round.recordThrow(4, 40.5d, -105.2d, 15, 1800000000);
    round.shotsSent = 1;
    var back = Round.fromDict(round.toDict());
    if (back == null) {
        return false;
    }
    Test.assert(back.track);
    Test.assertEqual(back.shots.size(), 1);
    Test.assertEqual(back.shots[0]["h"] as Number, 4);
    Test.assertEqual(back.shots[0]["ac"] as Number, 15);
    Test.assertEqual(back.shotsSent, 1);

    var d = round.toDict();
    d["shots"] = [{ "h" => 99, "k" => "throw", "at" => 5 }, "junk", { "h" => 1 }];   // damaged: dropped, the round still loads
    d["shotsSent"] = 7;
    var damaged = Round.fromDict(d);
    if (damaged == null) {
        return false;
    }
    Test.assertEqual(damaged.shots.size(), 0);
    Test.assertEqual(damaged.shotsSent, 0);
    return true;
}

(:test)
function theWatchQualityMapsToRoughMetresAndNoFixMeansNoPosition(logger as Logger) as Boolean {
    Test.assertEqual(Tracker.accuracyOf(Position.QUALITY_GOOD) as Number, 5);
    Test.assertEqual(Tracker.accuracyOf(Position.QUALITY_USABLE) as Number, 15);
    Test.assertEqual(Tracker.accuracyOf(Position.QUALITY_POOR) as Number, 40);
    Test.assert(Tracker.accuracyOf(Position.QUALITY_LAST_KNOWN) == null);
    Test.assert(Tracker.accuracyOf(Position.QUALITY_NOT_AVAILABLE) == null);
    return true;
}

(:test)
function aWrongThrowTapCanBeTakenBack(logger as Logger) as Boolean {
    var round = sharedRound();
    round.track = true;
    round.recordThrow(0, 40.5d, -105.2d, 5, 1800000000);
    round.recordThrow(0, 40.5d, -105.1d, 5, 1800000030);
    round.shotsSent = 1;                                                // the first throw reached the phone, the second did not
    var taken = round.popThrow(0);
    if (taken == null) {
        return false;
    }
    Test.assertEqual(taken["at"] as Number, 1800000030);
    Test.assert(!truthy(taken["sent"] as Object?));                                // never sent, so the phone needs no message
    Test.assertEqual(round.strokes[0], 1);
    Test.assertEqual(round.throwsOnHole(0), 1);
    Test.assertEqual(round.shotsSent, 1);

    var second = round.popThrow(0);                                     // the first one was sent: the phone must be told
    if (second == null) {
        return false;
    }
    Test.assert(truthy(second["sent"] as Object?));
    Test.assertEqual(round.shotsSent, 0);
    Test.assertEqual(round.strokes[0], 0);                              // unscored again
    Test.assert(!round.isScored(0));
    Test.assert(round.popThrow(0) == null);                             // nothing left to take back
    return true;
}

(:test)
function aThrowIsNotTakenBackOnceTheCountWasEditedOrTheHoleIsHoled(logger as Logger) as Boolean {
    var round = sharedRound();
    round.recordThrow(0, 40.5d, -105.2d, 5, 1800000000);
    round.adjust(0, 1);                                                 // the player typed 2 strokes: the count no longer matches
    Test.assert(round.popThrow(0) == null);
    round.recordHoled(0, 40.5d, -105.0d, 5, 1800000060);
    Test.assert(round.popThrow(0) == null);                             // a holed hole is corrected with the steppers
    return true;
}

(:test)
function anUnshotMessageNamesTheThrowByHoleAndTime(logger as Logger) as Boolean {
    var m = Protocol.unshotMessage(sharedRound(), 4, 1800000030);
    Test.assertEqual(m["t"] as String, "unshot");
    Test.assertEqual(m["h"] as Number, 5);
    Test.assertEqual(m["at"] as Number, 1800000030);
    Test.assertEqual(m["r"] as String, EXAMPLE_ID);
    Test.assertEqual(m.size(), 5);
    return true;
}

(:test)
function aSavedRoundWaitsForTheFinishToBeConfirmedThenStops(logger as Logger) as Boolean {
    Application.Storage.clearValues();
    Link.mute = true;
    var round = sharedRound();
    round.confirm(0);
    RoundStore.finish(round);
    Link.mute = false;
    var first = RoundStore.savedRounds()[0] as Dictionary;
    Test.assert(truthy(first["pending"] as Object?));
    RoundStore.markDelivered("99999999-5d4a-4e6b-9a7c-0123456789ab");     // some other round: nothing changes
    Test.assert(truthy((RoundStore.savedRounds()[0] as Dictionary)["pending"] as Object?));
    RoundStore.markDelivered(EXAMPLE_ID);
    Test.assert(!truthy((RoundStore.savedRounds()[0] as Dictionary)["pending"] as Object?));
    return true;
}

(:test)
function aRoundStartedOnTheWatchIsNeverWaitingForThePhone(logger as Logger) as Boolean {
    Application.Storage.clearValues();
    var round = newRound();
    round.confirm(0);
    RoundStore.finish(round);
    Test.assert(!truthy((RoundStore.savedRounds()[0] as Dictionary)["pending"] as Object?));
    return true;
}

(:test)
function aFullSendQueueNeverMakesTheWatchSendForever(logger as Logger) as Boolean {
    // The simulator reports a failed send from inside transmit. An earlier version looped on that until the watchdog killed the app.
    var round = sharedRound();
    for (var i = 0; i < 9; i++) {
        round.recordThrow(0, 40.5d, -105.2d, 5, 1800000000 + i);
    }
    round.recordThrow(1, null, null, null, 1800000100);
    Link.simulateFull = true;
    Link.flush(round);
    Link.simulateFull = false;
    Test.assertEqual(round.shotsSent, 0);                    // none got through, so all are still waiting
    Test.assert(round.unsentShotCount() == 10);
    Test.assert(round.unsentHoles().size() == 2);            // and so are both scores
    return true;
}

(:test)
function aLongBacklogGoesAFewMessagesAtATime(logger as Logger) as Boolean {
    var round = sharedRound();
    for (var i = 0; i < 9; i++) {
        round.recordThrow(0, 40.5d, -105.2d, 5, 1800000000 + i);
    }
    Link.mute = true;                                        // pretend every send worked
    var sent = Link.flushShots(round);
    Link.mute = false;
    Test.assertEqual(sent, Link.MAX_PER_SAVE);
    Test.assertEqual(round.shotsSent, Link.MAX_PER_SAVE);
    Test.assertEqual(round.unsentShotCount(), 9 - Link.MAX_PER_SAVE);
    return true;
}

(:test)
function aSyncMessageNamesTheRound(logger as Logger) as Boolean {
    var ok = { "v" => 1, "t" => "sync", "r" => EXAMPLE_ID } as Dictionary;
    Test.assert(Protocol.parseSync(ok) != null);
    Test.assertEqual(Protocol.parseSync(ok) as String, EXAMPLE_ID);
    return true;
}

(:test)
function aBadSyncMessageIsIgnored(logger as Logger) as Boolean {
    Test.assert(Protocol.parseSync(null) == null);
    Test.assert(Protocol.parseSync("sync") == null);
    Test.assert(Protocol.parseSync({ "v" => 2, "t" => "sync", "r" => EXAMPLE_ID } as Dictionary) == null);      // another version
    Test.assert(Protocol.parseSync({ "v" => 1, "t" => "start", "r" => EXAMPLE_ID } as Dictionary) == null);     // not a sync
    Test.assert(Protocol.parseSync({ "v" => 1, "t" => "sync", "r" => "not-a-uuid" } as Dictionary) == null);
    Test.assert(Protocol.parseSync({ "v" => 1, "t" => "sync" } as Dictionary) == null);
    return true;
}
