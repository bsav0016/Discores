import Toybox.Lang;
import Toybox.System;

// Elapsed-time checks on System.getTimer(), which counts milliseconds since the watch started and can be negative or wrap around
// (the simulator returns negative numbers; a watch that has been on for weeks wraps). So "no time yet" is null, and a gap that comes
// out negative counts as long ago, never as "just now".
module Clock {
    /** True if `last` is a time within the last `ms` milliseconds. */
    function within(last as Number?, ms as Number) as Boolean {
        if (last == null) {
            return false;
        }
        var gap = System.getTimer() - (last as Number);
        return gap >= 0 && gap < ms;
    }
}
