import Toybox.Application;
import Toybox.Lang;
import Toybox.Test;
import Toybox.WatchUi;

// Unit tests for Round and RoundStore. They are compiled only into a test build (.\build.ps1 -Test) and run in the simulator.

/**
 * True if the two lists hold the same numbers in the same order. (Test.assertEqual on two arrays asks whether they are the same
 * object, not whether they hold the same things, so a test that used it could not fail when a copy went wrong.)
 */
function sameNumbers(a as Array<Number>, b as Array<Number>) as Boolean {
    if (a.size() != b.size()) {
        return false;
    }
    for (var i = 0; i < a.size(); i++) {
        if (a[i] != b[i]) {
            return false;
        }
    }
    return true;
}

function newRound() as Round {
    return new Round("Test Course", [3, 4, 5] as Array<Number>, 1000);
}

(:test)
function emptyRoundShowsPar(logger as Logger) as Boolean {
    var r = newRound();
    Test.assertEqual(r.shown(0), 3);
    Test.assertEqual(r.shown(2), 5);
    Test.assert(!r.isScored(0));
    Test.assertEqual(r.scoredCount(), 0);
    Test.assertEqual(r.totalStrokes(), 0);
    Test.assertEqual(r.vsPar(), 0);
    return true;
}

(:test)
function firstPressStartsFromPar(logger as Logger) as Boolean {
    var up = newRound();
    up.adjust(0, 1);
    Test.assertEqual(up.strokes[0], 4);   // par 3, one up
    var down = newRound();
    down.adjust(1, -1);
    Test.assertEqual(down.strokes[1], 3); // par 4, one down
    return true;
}

(:test)
function scoresStayBetweenOneAndThirty(logger as Logger) as Boolean {
    var r = newRound();
    for (var i = 0; i < 10; i++) {
        r.adjust(0, -1);
    }
    Test.assertEqual(r.strokes[0], 1);
    for (var i = 0; i < 60; i++) {
        r.adjust(0, 1);
    }
    Test.assertEqual(r.strokes[0], 30);
    return true;
}

(:test)
function startRecordsParOnlyOnAnUntouchedHole(logger as Logger) as Boolean {
    var r = newRound();
    r.confirm(1);
    Test.assertEqual(r.strokes[1], 4);
    r.adjust(2, 2);
    r.confirm(2);
    Test.assertEqual(r.strokes[2], 7);    // already scored: left alone
    return true;
}

(:test)
function vsParCountsOnlyTheHolesScored(logger as Logger) as Boolean {
    var r = newRound();
    r.adjust(0, 0);                       // 3 on par 3
    r.adjust(1, 1);                       // 5 on par 4
    Test.assertEqual(r.scoredCount(), 2);
    Test.assertEqual(r.totalStrokes(), 8);
    Test.assertEqual(r.parOfScored(), 7);
    Test.assertEqual(r.vsPar(), 1);
    Test.assertEqual(r.totalPar(), 12);
    return true;
}

(:test)
function vsParText(logger as Logger) as Boolean {
    Test.assertEqual(Round.vsParText(0), "E");
    Test.assertEqual(Round.vsParText(2), "+2");
    Test.assertEqual(Round.vsParText(-1), "-1");
    return true;
}

(:test)
function lastHoleIsRecognised(logger as Logger) as Boolean {
    var r = newRound();
    Test.assert(!r.isLastHole());
    r.hole = 2;
    Test.assert(r.isLastHole());
    return true;
}

(:test)
function aSavedRoundComesBackTheSame(logger as Logger) as Boolean {
    var r = newRound();
    r.adjust(0, 1);
    r.hole = 1;
    var back = Round.fromDict(r.toDict());
    if (back == null) {
        return false;
    }
    Test.assertEqual(back.courseName, "Test Course");
    Test.assert(sameNumbers(back.pars, r.pars));
    Test.assert(sameNumbers(back.strokes, r.strokes));
    Test.assertEqual(back.hole, 1);
    Test.assertEqual(back.startedAt, 1000);
    return true;
}

(:test)
function damagedSavedDataIsRefused(logger as Logger) as Boolean {
    Test.assert(Round.fromDict(null) == null);
    Test.assert(Round.fromDict({} as Dictionary) == null);

    var wrongVersion = newRound().toDict();
    wrongVersion["v"] = 2;
    Test.assert(Round.fromDict(wrongVersion) == null);

    var mismatched = newRound().toDict();
    mismatched["strokes"] = [0, 0] as Array<Number>;
    Test.assert(Round.fromDict(mismatched) == null);

    var badHole = newRound().toDict();
    badHole["hole"] = 3;
    Test.assert(Round.fromDict(badHole) == null);

    var negativeHole = newRound().toDict();
    negativeHole["hole"] = -1;
    Test.assert(Round.fromDict(negativeHole) == null);

    var outOfRange = newRound().toDict();
    outOfRange["strokes"] = [0, 31, 0] as Array<Number>;
    Test.assert(Round.fromDict(outOfRange) == null);

    var notNumbers = newRound().toDict();
    notNumbers["pars"] = ["a", "b", "c"] as Array<String>;
    Test.assert(Round.fromDict(notNumbers) == null);

    var noCourse = newRound().toDict();
    noCourse["course"] = 5;
    Test.assert(Round.fromDict(noCourse) == null);
    return true;
}

(:test)
function theRoundInProgressSurvivesLeavingTheApp(logger as Logger) as Boolean {
    Application.Storage.clearValues();
    Test.assert(RoundStore.load() == null);
    var r = newRound();
    r.adjust(0, 2);
    r.hole = 2;
    RoundStore.save(r);
    var back = RoundStore.load();
    if (back == null) {
        return false;
    }
    Test.assertEqual(back.strokes[0], 5);
    Test.assertEqual(back.hole, 2);
    RoundStore.clear();
    Test.assert(RoundStore.load() == null);
    return true;
}

(:test)
function finishingKeepsAScoredRoundAndClearsTheCurrentOne(logger as Logger) as Boolean {
    Application.Storage.clearValues();
    var r = newRound();
    r.adjust(0, 0);
    RoundStore.save(r);
    RoundStore.finish(r);
    Test.assert(RoundStore.load() == null);
    Test.assertEqual(RoundStore.savedRounds().size(), 1);
    return true;
}

(:test)
function finishingARoundWithNoScoresKeepsNothing(logger as Logger) as Boolean {
    Application.Storage.clearValues();
    var r = newRound();
    RoundStore.save(r);
    RoundStore.finish(r);
    Test.assert(RoundStore.load() == null);
    Test.assertEqual(RoundStore.savedRounds().size(), 0);
    return true;
}

(:test)
function onlyTheNewestTwentyRoundsAreKept(logger as Logger) as Boolean {
    Application.Storage.clearValues();
    for (var i = 0; i < 23; i++) {
        var r = new Round("Course " + i, [3] as Array<Number>, i);
        r.adjust(0, 0);
        RoundStore.finish(r);
    }
    var all = RoundStore.savedRounds();
    Test.assertEqual(all.size(), 20);
    Test.assertEqual((all[0] as Dictionary)["at"] as Number, 3);    // 0, 1 and 2 were dropped
    Test.assertEqual((all[19] as Dictionary)["at"] as Number, 22);
    Application.Storage.clearValues();
    return true;
}

// The button handlers, called directly (the simulator cannot be clicked from a script). Each sets up a saved round first.

function screen() as [HoleView, HoleDelegate] {
    Application.Storage.clearValues();
    var view = new HoleView(newRound());
    RoundStore.save(view.round);
    var delegate = new HoleDelegate(view);
    delegate.tapGuardMs = 0;             // the tests press things back to back, which the real delays would ignore
    delegate.selectDebounceMs = 0;
    return [view, delegate];
}

(:test)
function upAndDownChangeTheScoreAndSaveIt(logger as Logger) as Boolean {
    var s = screen();
    s[1].onPreviousPage();                      // Up
    Test.assertEqual(s[0].round.strokes[0], 4); // par 3, one up
    s[1].onNextPage();                          // Down
    s[1].onNextPage();
    Test.assertEqual(s[0].round.strokes[0], 2);
    var saved = RoundStore.load();
    if (saved == null) {
        return false;
    }
    Test.assertEqual(saved.strokes[0], 2);      // what is on the watch matches what is shown
    return true;
}

(:test)
function startConfirmsParAndMovesToTheNextHole(logger as Logger) as Boolean {
    var s = screen();
    s[1].onSelect();
    Test.assertEqual(s[0].round.strokes[0], 3);
    Test.assertEqual(s[0].round.hole, 1);
    var saved = RoundStore.load();
    if (saved == null) {
        return false;
    }
    Test.assertEqual(saved.hole, 1);
    return true;
}

(:test)
function startKeepsAScoreThatWasAlreadySet(logger as Logger) as Boolean {
    var s = screen();
    s[1].onPreviousPage();
    s[1].onPreviousPage();                      // 3 + 2 = 5
    s[1].onSelect();
    Test.assertEqual(s[0].round.strokes[0], 5);
    return true;
}

(:test)
function backGoesToThePreviousHoleAndKeepsItsScore(logger as Logger) as Boolean {
    var s = screen();
    s[1].onSelect();                            // hole 1 done, on hole 2
    s[1].onBack();
    Test.assertEqual(s[0].round.hole, 0);
    Test.assertEqual(s[0].round.strokes[0], 3);
    return true;
}

(:test)
function backOnTheFirstHoleOnlyAsksAtFirst(logger as Logger) as Boolean {
    var s = screen();
    s[1].onBack();
    Test.assert(s[0].armed == HoleView.DISCARD);
    Test.assert(RoundStore.load() != null);     // nothing is thrown away by one press
    return true;
}

(:test)
function anyOtherButtonCancelsTheDiscardQuestion(logger as Logger) as Boolean {
    var s = screen();
    s[1].onBack();
    s[1].onPreviousPage();
    Test.assert(s[0].armed == HoleView.NONE);
    s[1].onBack();
    s[1].onNextPage();
    Test.assert(s[0].armed == HoleView.NONE);
    s[1].onBack();
    s[1].onSelect();
    Test.assert(s[0].armed == HoleView.NONE);
    return true;
}

(:test)
function menuOnceOnlyAsksAtFirst(logger as Logger) as Boolean {
    var s = screen();
    s[1].onMenu();
    Test.assert(s[0].armed == HoleView.FINISH);
    Test.assert(RoundStore.load() != null);
    return true;
}

(:test)
function touchNeverChangesAScore(logger as Logger) as Boolean {
    var s = screen();
    s[0].touchMode = false;                    // a watch with Up and Down buttons
    Test.assert(s[1].onTap(null as ClickEvent));
    Test.assert(s[1].onSwipe(null as SwipeEvent));
    Test.assertEqual(s[0].round.strokes[0], 0);
    Test.assertEqual(s[0].round.hole, 0);
    Test.assertEqual(s[0].round.scoredCount(), 0);
    return true;
}

(:test)
function theLastHoleIsReachedAndScoredLikeAnyOther(logger as Logger) as Boolean {
    var s = screen();
    for (var i = 0; i < 2; i++) {
        s[1].onSelect();                        // holes 1 and 2 at par
    }
    Test.assertEqual(s[0].round.hole, 2);
    Test.assert(s[0].round.isLastHole());
    Test.assertEqual(s[0].round.scoredCount(), 2);
    return true;
}

// The - and + buttons of a touch watch with no Up/Down buttons (the vivoactive line).

(:test)
function theMinusAndPlusButtonsAreWhereTheyAreDrawn(logger as Logger) as Boolean {
    Test.assertEqual(Controls.hit(42, 122, 260, 260), -1);    // centre of -
    Test.assertEqual(Controls.hit(218, 122, 260, 260), 1);    // centre of +
    Test.assertEqual(Controls.hit(130, 122, 260, 260), 0);    // the number between them is not a button
    Test.assertEqual(Controls.hit(42, 10, 260, 260), 0);      // nor is the top of the screen
    Test.assertEqual(Controls.hit(130, 240, 260, 260), 0);    // nor the bottom
    return true;
}

(:test)
function theTapTargetsAreBiggerThanTheDrawnButtons(logger as Logger) as Boolean {
    // drawn radius is 11% of the width (29 px on 260); a tap up to 17% (44 px) away still counts
    Test.assertEqual(Controls.hit(42 + 40, 122, 260, 260), -1);
    Test.assertEqual(Controls.hit(218 - 40, 122, 260, 260), 1);
    Test.assertEqual(Controls.hit(42 + 50, 122, 260, 260), 0);
    Test.assertEqual(Controls.hit(42, 122 + 50, 260, 260), 0);
    return true;
}

(:test)
function theTapTargetsScaleWithTheScreen(logger as Logger) as Boolean {
    Test.assertEqual(Controls.hit(35, 102, 218, 218), -1);    // the same places on a 218 px screen
    Test.assertEqual(Controls.hit(183, 102, 218, 218), 1);
    Test.assertEqual(Controls.hit(109, 102, 218, 218), 0);
    return true;
}

(:test)
function tappingPlusAndMinusChangesTheScoreOnATouchWatch(logger as Logger) as Boolean {
    var s = screen();
    s[0].touchMode = true;
    s[0].width = 260;
    s[0].height = 260;
    s[1].tapAt(218, 122);                                      // +
    Test.assertEqual(s[0].round.strokes[0], 4);                // par 3, one up
    s[1].tapAt(42, 122);                                       // -
    s[1].tapAt(42, 122);
    Test.assertEqual(s[0].round.strokes[0], 2);
    var saved = RoundStore.load();
    if (saved == null) {
        return false;
    }
    Test.assertEqual(saved.strokes[0], 2);                     // saved like any other change
    return true;
}

(:test)
function aTapAnywhereElseDoesNothingOnATouchWatch(logger as Logger) as Boolean {
    var s = screen();
    s[0].touchMode = true;
    s[0].width = 260;
    s[0].height = 260;
    s[1].tapAt(130, 122);                                      // on the number
    s[1].tapAt(130, 30);                                       // on the title
    s[1].tapAt(130, 230);                                      // at the bottom
    Test.assertEqual(s[0].round.strokes[0], 0);
    Test.assertEqual(s[0].round.hole, 0);
    return true;
}

(:test)
function aTapCancelsAPendingDiscardQuestion(logger as Logger) as Boolean {
    var s = screen();
    s[0].touchMode = true;
    s[0].width = 260;
    s[0].height = 260;
    s[1].onBack();
    Test.assert(s[0].armed == HoleView.DISCARD);
    s[1].tapAt(218, 122);
    Test.assert(s[0].armed == HoleView.NONE);
    return true;
}

(:test)
function whileTrackingStartIsThrowAndMenuIsHoled(logger as Logger) as Boolean {
    var s = screen();
    s[0].round.track = true;
    s[1].onSelect();                                    // START: a throw, not "confirm and move on"
    Test.assertEqual(s[0].round.hole, 0);
    Test.assertEqual(s[0].round.strokes[0], 1);
    Test.assertEqual(s[0].round.throwsOnHole(0), 1);
    s[1].onSelect();
    Test.assertEqual(s[0].round.strokes[0], 2);
    s[1].onMenu();                                      // MENU once there is a throw: holed, scored at 2, on to hole 2
    Test.assert(s[0].round.isHoled(0));
    Test.assertEqual(s[0].round.strokes[0], 2);
    Test.assertEqual(s[0].round.hole, 1);
    Test.assertEqual(s[0].round.shots.size(), 3);
    return true;
}

(:test)
function whileTrackingMenuStillFinishesWhenThereIsNoThrowOnTheHole(logger as Logger) as Boolean {
    var s = screen();
    s[0].round.track = true;
    s[1].onMenu();                                      // no throw yet: the usual "press again to finish"
    Test.assert(s[0].armed == HoleView.FINISH);
    Test.assertEqual(s[0].round.shots.size(), 0);
    return true;
}

(:test)
function withoutTrackingStartStillConfirmsPar(logger as Logger) as Boolean {
    var s = screen();
    s[1].onSelect();
    Test.assertEqual(s[0].round.shots.size(), 0);
    Test.assertEqual(s[0].round.strokes[0], 3);
    return true;
}

(:test)
function aSelectRightAfterATapIsTheSameTouchAndIsIgnored(logger as Logger) as Boolean {
    Application.Storage.clearValues();
    var view = new HoleView(newRound());
    view.touchMode = true;
    view.width = 260;
    view.height = 260;
    var delegate = new HoleDelegate(view);                 // the real delays
    delegate.tapAt(view.width * Controls.BUTTON_X, view.height * Controls.BUTTON_Y);   // the - button
    Test.assertEqual(view.round.hole, 0);
    delegate.onSelect();                                    // the system also reports the touch as "select"
    Test.assertEqual(view.round.hole, 0);                   // so the hole does not move on
    Test.assertEqual(view.round.strokes[0], 2);             // and the tap's change (par 3 - 1) stands
    return true;
}

(:test)
function twoSelectsAtOnceCountOnce(logger as Logger) as Boolean {
    Application.Storage.clearValues();
    var view = new HoleView(newRound());
    var delegate = new HoleDelegate(view);
    delegate.tapGuardMs = 0;
    delegate.onSelect();
    delegate.onSelect();                                    // a button that reports both KEY_ENTER and KEY_START
    Test.assertEqual(view.round.hole, 1);                   // moved on once, not twice
    return true;
}

(:test)
function theTouchDelegateMapsEachButtonAndNeverTurnsATapIntoStart(logger as Logger) as Boolean {
    Application.Storage.clearValues();
    var view = new HoleView(newRound());
    var core = new HoleDelegate(view);
    core.tapGuardMs = 0;
    core.selectDebounceMs = 0;
    var touch = new TouchDelegate(core);

    touch.onTap(null as ClickEvent);                       // a tap is not START
    Test.assertEqual(view.round.hole, 0);
    Test.assertEqual(view.round.scoredCount(), 0);

    Test.assert(touch.press(WatchUi.KEY_START));            // the vivoactive's START key
    Test.assertEqual(view.round.hole, 1);
    Test.assert(touch.press(WatchUi.KEY_ENTER));            // the usual one
    Test.assertEqual(view.round.hole, 2);
    Test.assert(touch.press(WatchUi.KEY_ESC));              // BACK goes to the previous hole
    Test.assertEqual(view.round.hole, 1);
    Test.assert(!touch.press(WatchUi.KEY_LIGHT));           // a key the screen does not use is left to the system
    Test.assert(touch.onSwipe(null as SwipeEvent));
    return true;
}

(:test)
function onATouchWatchTheScreensGetTheRawInputDelegate(logger as Logger) as Boolean {
    var view = new HoleView(newRound());
    var delegate = Controls.wrap(new HoleDelegate(view));
    if (Controls.needsTouch()) {
        Test.assert(delegate instanceof TouchDelegate);
    } else {
        Test.assert(delegate instanceof HoleDelegate);
    }
    return true;
}

