import Toybox.Application;
import Toybox.Lang;
import Toybox.WatchUi;

// Debug builds only: opens the app in a chosen state so each screen can be captured in the simulator without pressing buttons
// (tools\screenshot.ps1 overrides the DemoState string). Release builds (monkeyc -r) compile the second, empty version, so none of
// this ships. Nothing here touches the saved round.
module Demo {
    (:debug)
    function view() as Array? {
        var name = WatchUi.loadResource(Rez.Strings.DemoState) as String;
        if (name.length() == 0 || name.equals("none")) {
            return null;
        }
        if (name.equals("start")) {
            return [new StartView(null), Controls.wrap(new StartDelegate())];
        }
        if (name.equals("saved")) {
            return [new StartView("Round saved"), Controls.wrap(new StartDelegate())];
        }
        if (name.equals("summary") || name.equals("summary-partial")) {
            var round = seeded(name.equals("summary") ? 18 : 9, 17);
            var sv = new SummaryView(round);
            return [sv, Controls.wrap(new SummaryDelegate(sv))];
        }
        var r;
        var armed = HoleView.NONE;
        if (name.equals("unscored")) {
            r = seeded(6, 6);                         // holes 1 to 6 scored, standing on 7
        } else if (name.equals("scored")) {
            r = seeded(7, 6);                         // 7 scored, standing on 7
        } else if (name.equals("twodigit")) {
            r = seeded(6, 6);
            r.adjust(6, 9);                           // par 4 + 9 = 13
        } else if (name.equals("tracking")) {
            r = seeded(6, 6);
            r.track = true;
            r.recordThrow(6, null, null, null, 1000);   // one throw on hole 7, so the note says MENU = holed
        } else if (name.equals("first")) {
            r = seeded(0, 0);
        } else if (name.equals("last")) {
            r = seeded(17, 17);
        } else if (name.equals("discard")) {
            r = seeded(0, 0);
            armed = HoleView.DISCARD;
        } else if (name.equals("finish")) {
            r = seeded(6, 6);
            armed = HoleView.FINISH;
        } else {
            return null;
        }
        var hv = new HoleView(r);   // (a tracking round switches the GPS on, which is fine in the simulator)
        hv.armed = armed;
        return [hv, Controls.wrap(new HoleDelegate(hv))];
    }

    (:release)
    function view() as Array? {
        return null;
    }

    /** A round on the sample course with the first `scoredHoles` holes scored (a bogey, a par or a birdie in turn) and the given hole showing. */
    (:debug)
    function seeded(scoredHoles as Number, hole as Number) as Round {
        var round = new Round(SampleCourse.NAME, SampleCourse.PARS, 1000);
        for (var i = 0; i < scoredHoles; i++) {
            round.adjust(i, i % 3 == 0 ? 1 : (i % 3 == 1 ? 0 : -1));
        }
        round.hole = hole;
        return round;
    }
}
