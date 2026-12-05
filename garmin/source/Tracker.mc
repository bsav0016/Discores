import Toybox.Lang;
import Toybox.Position;
import Toybox.Time;

// Throw tracking on the watch: a tap on Throw reads where the player stands (the watch's GPS) and counts one more stroke; a tap
// on Holed does the same at the basket. The length of a throw is worked out on the phone from two taps, so the watch only keeps
// the positions. GPS is switched on only while a round with throw tracking is in progress, and the position is read only when the
// player taps.
module Tracker {
    var following as Boolean = false;

    /** Rough metres for the quality the watch reports, or null when the position is not good enough to use (none, or only the last known one). */
    function accuracyOf(quality as Number) as Number? {
        if (quality == Position.QUALITY_GOOD) {
            return 5;
        }
        if (quality == Position.QUALITY_USABLE) {
            return 15;
        }
        if (quality == Position.QUALITY_POOR) {
            return 40;
        }
        return null;
    }

    function start() as Void {
        if (!following && Toybox has :Position) {
            following = true;
            Position.enableLocationEvents(Position.LOCATION_CONTINUOUS, new Lang.Method(Tracker, :onPosition));
        }
    }

    function stop() as Void {
        if (following && Toybox has :Position) {
            following = false;
            Position.enableLocationEvents(Position.LOCATION_DISABLE, new Lang.Method(Tracker, :onPosition));
        }
    }

    // GPS events are only needed to keep the receiver on; the position is read with Position.getInfo() at a tap.
    function onPosition(info as Position.Info) as Void {
    }

    /** The position now as [latitude, longitude, metres], or null when the watch has none worth using. */
    function here() as Array? {
        if (!(Toybox has :Position)) {
            return null;
        }
        var info = Position.getInfo();
        if (info == null || info.position == null) {
            return null;
        }
        var metres = accuracyOf(info.accuracy);
        if (metres == null) {
            return null;
        }
        var degrees = (info.position as Position.Location).toDegrees();
        return [degrees[0], degrees[1], metres];
    }

    /** A Throw tap: counts a stroke and keeps the position, or counts it with no position when the watch has none. */
    function throwNow(round as Round) as Void {
        var p = here();
        var at = Time.now().value();
        if (p == null) {
            round.recordThrow(round.hole, null, null, null, at);
        } else {
            round.recordThrow(round.hole, p[0] as Double, p[1] as Double, p[2] as Number, at);
        }
    }

    /** A Holed tap at the basket. */
    function holedNow(round as Round) as Void {
        var p = here();
        var at = Time.now().value();
        if (p == null) {
            round.recordHoled(round.hole, null, null, null, at);
        } else {
            round.recordHoled(round.hole, p[0] as Double, p[1] as Double, p[2] as Number, at);
        }
    }
}
