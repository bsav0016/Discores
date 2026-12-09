import Toybox.Lang;
import Toybox.System;
import Toybox.WatchUi;

// How a score is changed on a watch that has no Up and Down buttons (the vivoactive and Venu lines have only Start and Back).
// Those watches show two big on-screen buttons, - and +, either side of the stroke number. The tap targets are generous (about a
// third of the screen wide each) so they are easy to hit while walking, and nothing else on the screen reacts to touch, so a
// stray swipe or tap still cannot change a score or skip a hole. Moving on is always the START button.
module Controls {
    // Where the two buttons sit, as fractions of the screen. The circle drawn is smaller than the area that counts as a tap.
    const BUTTON_X = 0.16;
    const BUTTON_Y = 0.47;
    const DRAW_RADIUS = 0.11;
    const TAP_RADIUS = 0.17;

    /** True on a touch watch that lacks the Up or Down button. Other watches ignore touch entirely. */
    function needsTouch() as Boolean {
        var settings = System.getDeviceSettings();
        if (!settings.isTouchScreen) {
            return false;
        }
        if (settings has :inputButtons) {
            var buttons = settings.inputButtons;
            if (buttons != null) {
                return (buttons & System.BUTTON_INPUT_UP) == 0 || (buttons & System.BUTTON_INPUT_DOWN) == 0;
            }
        }
        return false;
    }

    /** The delegate to give the system for a screen: on a touch watch with no Up/Down buttons the raw-input one, otherwise the screen's own. */
    function wrap(core as WatchUi.BehaviorDelegate) as WatchUi.InputDelegate {
        if (needsTouch()) {
            return new TouchDelegate(core);
        }
        return core;
    }

    /** -1 if the tap is on the minus button, +1 on the plus button, 0 anywhere else. */
    function hit(x as Numeric, y as Numeric, w as Number, h as Number) as Number {
        var radius = w * TAP_RADIUS;
        var dy = y - h * BUTTON_Y;
        var dxMinus = x - w * BUTTON_X;
        if (dxMinus * dxMinus + dy * dy <= radius * radius) {
            return -1;
        }
        var dxPlus = x - w * (1 - BUTTON_X);
        if (dxPlus * dxPlus + dy * dy <= radius * radius) {
            return 1;
        }
        return 0;
    }
}
