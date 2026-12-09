import Toybox.Graphics;
import Toybox.Lang;
import Toybox.WatchUi;

// The end of a round: the total, how it compares with par, and how many holes were scored.
//   START  save the round     BACK  go back and change a score     MENU  press twice to discard
class SummaryView extends WatchUi.View {
    var round as Round;
    var discardArmed as Boolean = false;

    function initialize(round as Round) {
        View.initialize();
        self.round = round;
    }

    function onUpdate(dc as Dc) as Void {
        Layout.clear(dc);
        var w = dc.getWidth();
        var h = dc.getHeight();
        var scored = round.scoredCount();

        var title = Layout.titlePoint(dc);
        Layout.centered(dc, title[0], title[1], Graphics.FONT_XTINY, "Round done");

        var note;
        var bottom;
        if (scored == 0) {
            Layout.centered(dc, w / 2, h * 0.47, Layout.labelFont(dc), "No scores");
            note = "";
            bottom = discardArmed ? "MENU again: discard" : "START to close";
        } else {
            Layout.centered(dc, w / 2, h * 0.47, Layout.numberFont(dc), round.totalStrokes().toString());
            dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
            var vs = round.vsPar();
            note = (vs == 0 ? "Even par" : Round.vsParText(vs) + " vs par");
            bottom = discardArmed ? "MENU again: discard" : scored + " of " + round.holeCount() + " holes";
        }
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
        Layout.centered(dc, w / 2, h * 0.71, Layout.labelFont(dc), note);
        dc.setColor(Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
        Layout.centered(dc, w / 2, h * 0.84, discardArmed ? Graphics.FONT_XTINY : Layout.noteFont(dc), bottom);
    }
}

class SummaryDelegate extends WatchUi.BehaviorDelegate {
    var view as SummaryView;
    var round as Round;

    function initialize(view as SummaryView) {
        BehaviorDelegate.initialize();
        self.view = view;
        self.round = view.round;
    }

    // START: keep the round (waiting to be sent to the phone in a later stage) and go back to the start screen.
    function onSelect() as Boolean {
        var saved = round.scoredCount() > 0;
        RoundStore.finish(round);
        Recorder.save();
        Tracker.stop();
        WatchUi.switchToView(new StartView(saved ? "Round saved" : null), Controls.wrap(new StartDelegate()), WatchUi.SLIDE_RIGHT);
        return true;
    }

    // BACK: edit the last hole again.
    function onBack() as Boolean {
        var holeView = new HoleView(round);
        WatchUi.switchToView(holeView, Controls.wrap(new HoleDelegate(holeView)), WatchUi.SLIDE_RIGHT);
        return true;
    }

    function onMenu() as Boolean {
        if (view.discardArmed) {
            RoundStore.clear();
            Recorder.discard();
            Tracker.stop();
            WatchUi.switchToView(new StartView(null), Controls.wrap(new StartDelegate()), WatchUi.SLIDE_RIGHT);
        } else {
            view.discardArmed = true;
            WatchUi.requestUpdate();
        }
        return true;
    }

    function onTap(evt as ClickEvent) as Boolean {
        return true;
    }

    function onSwipe(evt as SwipeEvent) as Boolean {
        return true;
    }
}
