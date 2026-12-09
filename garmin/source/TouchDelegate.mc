import Toybox.Lang;
import Toybox.WatchUi;

// Input for a touch watch with no Up and Down buttons (the vivoactive and Venu lines).
//
// Garmin's BehaviorDelegate turns a tap on the screen into "select", the same signal the START button makes. On the first real watch
// (a vivoactive 4) every tap on the - or + button also counted as START, so each hole jumped to the next at par, and the START button
// did nothing (it may arrive as KEY_START, not KEY_ENTER). So on these watches a plain InputDelegate reads the raw events: a tap only
// goes to our own tap handling, and the buttons are mapped by hand. The screens' own delegates (HoleDelegate, StartDelegate,
// SummaryDelegate) still hold all the logic and are called from here.
class TouchDelegate extends WatchUi.InputDelegate {
    var core as WatchUi.BehaviorDelegate;

    function initialize(core as WatchUi.BehaviorDelegate) {
        InputDelegate.initialize();
        self.core = core;
    }

    /** What a button press does. KEY_ENTER and KEY_START are both START. Returns false for a key the screen does not use. */
    function press(key as Number) as Boolean {
        if (key == WatchUi.KEY_ENTER || key == WatchUi.KEY_START) {
            return core.onSelect();
        }
        if (key == WatchUi.KEY_ESC) {
            return core.onBack();
        }
        if (key == WatchUi.KEY_MENU) {
            return core.onMenu();
        }
        if (key == WatchUi.KEY_UP) {
            return core.onPreviousPage();
        }
        if (key == WatchUi.KEY_DOWN) {
            return core.onNextPage();
        }
        return false;
    }

    function onKey(evt as KeyEvent) as Boolean {
        Diag.note("key " + evt.getKey());
        return press(evt.getKey());
    }

    // A tap goes only to the screen's own tap handling (the - and + buttons); it is never START.
    function onTap(evt as ClickEvent) as Boolean {
        return core.onTap(evt);
    }

    // Touch and hold stands in for MENU, which a touch watch has no button for (finish early, or Holed while tracking).
    function onHold(evt as ClickEvent) as Boolean {
        Diag.note("hold");
        return core.onMenu();
    }

    function onSwipe(evt as SwipeEvent) as Boolean {
        return true;
    }
}
