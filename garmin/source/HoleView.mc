import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.WatchUi;

// The screen used all round: which hole, the stroke count (par until the player touches it), par, and the running score.
//
//   Up    +1 stroke        START  confirm the hole (par if untouched) and go to the next one
//   Down  -1 stroke        BACK   previous hole; on hole 1, press twice to discard the round
//   MENU  press twice to finish the round early
//
// With throw tracking on (the player said yes on the phone) START is Throw: it reads the GPS and counts a stroke. Once a throw is
// on the hole, MENU is Holed instead: it marks the basket, scores the hole and moves on. Up and Down still correct the count.
//
// On a watch with Up and Down buttons, touch does nothing on purpose: a swipe or tap on the wrist must never change a score.
// On a touch watch without them (the vivoactive and Venu lines) two big on-screen buttons, - and +, change the strokes
// (see Controls.mc); everything else, including moving on, is still the START and BACK buttons.
class HoleView extends WatchUi.View {
    enum Armed {
        NONE,
        DISCARD,
        FINISH
    }

    var round as Round;
    /** Set after the first press of BACK on hole 1 or of MENU; the second press does the thing. Any other key clears it. */
    var armed as Armed = NONE;
    /** True on a touch watch with no Up/Down buttons: the - and + buttons are drawn and respond to a tap. */
    var touchMode as Boolean;
    /** The screen size at the last draw, which is where a tap is matched to a button. */
    var width as Number = 0;
    var height as Number = 0;

    function initialize(round as Round) {
        View.initialize();
        self.round = round;
        self.touchMode = Controls.needsTouch();
        if (round.track) {
            Tracker.start();
        }
    }

    function onUpdate(dc as Dc) as Void {
        Layout.clear(dc);
        var w = dc.getWidth();
        var h = dc.getHeight();
        width = w;
        height = h;
        var hole = round.hole;
        var scored = round.isScored(hole);

        var title = Layout.titlePoint(dc);
        Layout.centered(dc, title[0], title[1], Graphics.FONT_XTINY, "Hole " + (hole + 1) + "/" + round.holeCount());

        // The number: white once it is a real score, gray while it is only the par showing (white on the monochrome Instinct).
        dc.setColor(scored ? Graphics.COLOR_WHITE : Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
        Layout.centered(dc, w / 2, h * 0.47, Layout.numberFont(dc), round.shown(hole).toString());

        if (touchMode) {
            Layout.roundButton(dc, w * Controls.BUTTON_X, h * Controls.BUTTON_Y, w * Controls.DRAW_RADIUS, false);
            Layout.roundButton(dc, w * (1 - Controls.BUTTON_X), h * Controls.BUTTON_Y, w * Controls.DRAW_RADIUS, true);
        }

        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
        Layout.centered(dc, w / 2, h * 0.71, Layout.labelFont(dc), "Par " + round.parOf(hole));

        var note;
        if (armed == DISCARD) {
            note = "BACK again: discard";
        } else if (armed == FINISH) {
            note = "MENU again: finish";
        } else if (round.track && !round.isHoled(hole)) {
            note = round.throwsOnHole(hole) == 0 ? "START = throw" : "MENU = holed";
        } else if (!scored) {
            note = "START = par";
        } else {
            note = Round.vsParText(round.vsPar()) + " thru " + round.scoredCount();
        }
        dc.setColor(Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
        // the two-press prompts are the longest lines, and the bottom of a round screen is narrow: use the smallest font
        Layout.centered(dc, w / 2, h * 0.84, armed == NONE ? Layout.noteFont(dc) : Graphics.FONT_XTINY, note);
        Diag.draw(dc);
    }
}

class HoleDelegate extends WatchUi.BehaviorDelegate {
    var view as HoleView;
    /** When a touch tap and the last "select" happened (System.getTimer(), ms), so one touch cannot also count as a press of START. */
    private var lastTapMs as Number? = null;
    private var lastSelectMs as Number? = null;
    /** How long after a tap a select is taken to be the same touch, and how close together two selects count as one (ms). Tests set both to 0. */
    var tapGuardMs as Number = 600;
    var selectDebounceMs as Number = 300;

    function initialize(view as HoleView) {
        BehaviorDelegate.initialize();
        self.view = view;
    }

    private function changed() as Void {
        Recorder.begin(view.round);
        RoundStore.save(view.round);
        WatchUi.requestUpdate();
    }

    // The Up button.
    function onPreviousPage() as Boolean {
        view.armed = HoleView.NONE;
        view.round.adjust(view.round.hole, 1);
        changed();
        return true;
    }

    // One less stroke. While tracking, if the last thing on the hole was a throw tap and the count still matches, this takes that
    // throw back (a wrong tap), and tells the phone when it already had it.
    private function lower() as Void {
        var round = view.round;
        var taken = round.track ? round.popThrow(round.hole) : null;
        if (taken == null) {
            round.adjust(round.hole, -1);
        } else if (taken["sent"] == true) {
            Link.unshot(round, taken);
        }
        changed();
    }

    // The Down button.
    function onNextPage() as Boolean {
        view.armed = HoleView.NONE;
        lower();
        return true;
    }

    // START. On a touch watch the system also calls this for a tap on the screen (Garmin: select is "the Start/Enter button or a tap on
    // a touch screen"), so a select within 600 ms of a tap we already handled is that same touch and is ignored; two selects within
    // 300 ms (a button that reports both KEY_ENTER and KEY_START) count once.
    function onSelect() as Boolean {
        Diag.note("select");
        if (Clock.within(lastTapMs, tapGuardMs) || Clock.within(lastSelectMs, selectDebounceMs)) {
            return true;
        }
        lastSelectMs = System.getTimer();
        view.armed = HoleView.NONE;
        var round = view.round;
        Recorder.begin(round);
        if (round.track && !round.isHoled(round.hole)) {
            Tracker.throwNow(round);               // START is Throw while tracking; the hole is closed with Holed (MENU)
            changed();
            return true;
        }
        round.confirm(round.hole);
        Recorder.holeDone();
        if (round.isLastHole()) {
            RoundStore.save(round);
            var summary = new SummaryView(round);
            WatchUi.switchToView(summary, Controls.wrap(new SummaryDelegate(summary)), WatchUi.SLIDE_LEFT);
        } else {
            round.hole += 1;
            changed();
        }
        return true;
    }

    // BACK.
    function onBack() as Boolean {
        var round = view.round;
        if (round.hole > 0) {
            view.armed = HoleView.NONE;
            round.hole -= 1;
            changed();
        } else if (view.armed == HoleView.DISCARD) {
            RoundStore.clear();
            Recorder.discard();
            Tracker.stop();
            WatchUi.switchToView(new StartView(null), Controls.wrap(new StartDelegate()), WatchUi.SLIDE_RIGHT);
        } else {
            view.armed = HoleView.DISCARD;
            WatchUi.requestUpdate();
        }
        return true;
    }

    // MENU (a long press of the Up button on most watches).
    function onMenu() as Boolean {
        var round = view.round;
        if (round.track && round.throwsOnHole(round.hole) > 0 && !round.isHoled(round.hole)) {
            holed(round);
            return true;
        }
        if (view.armed == HoleView.FINISH) {
            RoundStore.save(round);
            var summary = new SummaryView(round);
            WatchUi.switchToView(summary, Controls.wrap(new SummaryDelegate(summary)), WatchUi.SLIDE_LEFT);
        } else {
            view.armed = HoleView.FINISH;
            WatchUi.requestUpdate();
        }
        return true;
    }

    /** The disc is in the basket: record where, score the hole and go on (to the summary after the last hole). */
    function holed(round as Round) as Void {
        view.armed = HoleView.NONE;
        Tracker.holedNow(round);
        Recorder.holeDone();
        if (round.isLastHole()) {
            RoundStore.save(round);
            var summary = new SummaryView(round);
            WatchUi.switchToView(summary, Controls.wrap(new SummaryDelegate(summary)), WatchUi.SLIDE_LEFT);
        } else {
            round.hole += 1;
            changed();
        }
    }

    // A tap changes a score only on a touch watch with no Up/Down buttons, and only on the - or + button (see HoleView).
    function onTap(evt as ClickEvent) as Boolean {
        if (evt != null) {
            var at = evt.getCoordinates();
            Diag.note("tap " + at[0] + "," + at[1]);
            if (view.touchMode) {
                tapAt(at[0], at[1]);
            }
        }
        lastTapMs = System.getTimer();
        return true;
    }

    // Garmin's START key on some watches (the vivoactive 4) is KEY_START, not the KEY_ENTER that becomes "select", so treat it as START.
    function onKey(evt as KeyEvent) as Boolean {
        var key = evt.getKey();
        Diag.note("key " + key);
        if (key == WatchUi.KEY_START) {
            return onSelect();
        }
        return BehaviorDelegate.onKey(evt);
    }

    function onKeyPressed(evt as KeyEvent) as Boolean {
        Diag.note("down " + evt.getKey());
        return false;
    }

    function onHold(evt as ClickEvent) as Boolean {
        Diag.note("hold");
        return false;
    }

    function tapAt(x as Numeric, y as Numeric) as Void {
        lastTapMs = System.getTimer();
        var step = Controls.hit(x, y, view.width, view.height);
        if (step != 0) {
            view.armed = HoleView.NONE;
            if (step < 0) {
                lower();
            } else {
                view.round.adjust(view.round.hole, step);
                changed();
            }
        }
    }

    function onSwipe(evt as SwipeEvent) as Boolean {
        return true;
    }
}
