import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.Time;
import Toybox.WatchUi;

// The screen shown when no round is in progress: the course and how to begin. START begins a round.
// For now the course is a fixed sample; the phone sends the real one in a later stage (DESIGN.md).
class StartView extends WatchUi.View {
    /** A line from the last thing that happened, such as "Round saved", or null. */
    var message as String?;

    function initialize(message as String?) {
        View.initialize();
        self.message = message;
    }

    function onUpdate(dc as Dc) as Void {
        Layout.clear(dc);
        var w = dc.getWidth();
        var h = dc.getHeight();

        var title = Layout.titlePoint(dc);
        Layout.centered(dc, title[0], title[1], Graphics.FONT_XTINY, "Discores");

        var holes = SampleCourse.PARS.size();
        Layout.centered(dc, w / 2, h * 0.42, Layout.labelFont(dc), SampleCourse.NAME);
        dc.setColor(Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
        Layout.centered(dc, w / 2, h * 0.57, Layout.noteFont(dc), holes + " holes");

        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
        Layout.centered(dc, w / 2, h * 0.75, Layout.labelFont(dc), "START to play");
        var line = message;
        if (line != null) {
            dc.setColor(Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
            Layout.centered(dc, w / 2, h * 0.87, Layout.noteFont(dc), line);
        }
        Diag.draw(dc);
    }
}

class StartDelegate extends WatchUi.BehaviorDelegate {
    function initialize() {
        BehaviorDelegate.initialize();
    }

    // A touch on this screen must not start a round (only the START button does), so ignore a select that comes with a tap.
    private var lastTapMs as Number? = null;
    var tapGuardMs as Number = 600;

    function onSelect() as Boolean {
        Diag.note("select");
        if (Clock.within(lastTapMs, tapGuardMs)) {
            return true;
        }
        var round = new Round(SampleCourse.NAME, SampleCourse.PARS, Time.now().value());
        RoundStore.save(round);
        var view = new HoleView(round);
        WatchUi.switchToView(view, Controls.wrap(new HoleDelegate(view)), WatchUi.SLIDE_LEFT);
        return true;
    }

    // BACK is left alone, so it leaves the app as on any watch.

    function onTap(evt as ClickEvent) as Boolean {
        if (evt != null) {
            var at = evt.getCoordinates();
            Diag.note("tap " + at[0] + "," + at[1]);
        }
        lastTapMs = System.getTimer();
        return true;
    }

    // START is KEY_START on some watches (the vivoactive 4), KEY_ENTER on others.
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

    function onSwipe(evt as SwipeEvent) as Boolean {
        return true;
    }
}
