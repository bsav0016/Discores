import Toybox.Activity;
import Toybox.ActivityRecording;
import Toybox.Application;
import Toybox.Lang;

// Records the round as an activity in the player's own Garmin Connect (disc golf where the watch knows it, else golf), one lap
// per hole. Garmin records the time, heart rate and, on watches that have it, the GPS track whatever the player does about
// throw tracking in Discores; the Garmin Connect setting "Record the round as a Garmin activity" (default on) turns it off.
//
// Nothing starts until arm() is called, once the app has settled (not while the tests run) and only for a round the player is
// really scoring. The activity is lost if the app is closed while it records, so a round resumed after that starts a new one.
module Recorder {
    var session as ActivityRecording.Session? = null;
    var armed as Boolean = false;

    function arm() as Void {
        armed = true;
    }

    /** The "Record the round as a Garmin activity" setting; on unless the player has turned it off. */
    function enabled() as Boolean {
        var value = Application.Properties.getValue("RecordActivity");
        return !(value instanceof Boolean) || (value as Boolean);
    }

    function isRecording() as Boolean {
        return session != null;
    }

    /** The sport to record: disc golf on watches new enough to have it (API 4.1.6), else golf. */
    function sport() as Activity.Sport {
        return (Activity has :SPORT_DISC_GOLF) ? Activity.SPORT_DISC_GOLF : Activity.SPORT_GOLF;
    }

    /** Starts the activity if the player wants one and it is not running yet. Safe to call on every change. */
    function begin(round as Round) as Void {
        if (!armed || session != null || !enabled()) {
            return;
        }
        if (!(Toybox has :ActivityRecording) || !(ActivityRecording has :createSession)) {
            return;
        }
        var s = ActivityRecording.createSession({
            :name => round.courseName,
            :sport => sport(),
            :subSport => Activity.SUB_SPORT_GENERIC
        });
        s.start();
        session = s;
    }

    /** A hole is done: end its lap so Garmin Connect shows one lap per hole. */
    function holeDone() as Void {
        if (session != null) {
            (session as ActivityRecording.Session).addLap();
        }
    }

    /** The round is over and kept: stop and save the activity. */
    function save() as Void {
        if (session != null) {
            var s = session as ActivityRecording.Session;
            session = null;
            s.stop();
            s.save();
        }
    }

    /** The round was thrown away: throw the activity away too. */
    function discard() as Void {
        if (session != null) {
            var s = session as ActivityRecording.Session;
            session = null;
            s.stop();
            s.discard();
        }
    }
}
