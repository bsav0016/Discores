import Toybox.Graphics;
import Toybox.Lang;
import Toybox.WatchUi;

// A readout of the last few touch and button events the screens received, drawn in red near the top. It exists only in debug builds
// (monkeyc without -r), so a build made for a watch to test can show which events arrive; a release build compiles the empty
// versions below and shows nothing. The first real watch (a vivoactive 4) showed that a tap on a button also moved to the next hole
// and that the START button did nothing, which no simulator had shown.
module Diag {
    var lines as Array<String> = ["", "", ""] as Array<String>;

    (:debug)
    function note(text as String) as Void {
        lines = [text, lines[0], lines[1]] as Array<String>;
        WatchUi.requestUpdate();
    }

    (:release)
    function note(text as String) as Void {
    }

    (:debug)
    function draw(dc as Dc) as Void {
        dc.setColor(Graphics.COLOR_RED, Graphics.COLOR_TRANSPARENT);
        var w = dc.getWidth();
        var h = dc.getHeight();
        for (var i = 0; i < lines.size(); i++) {
            dc.drawText(w / 2, h * (0.19 + i * 0.055), Graphics.FONT_XTINY, lines[i], Graphics.TEXT_JUSTIFY_CENTER);
        }
    }

    (:release)
    function draw(dc as Dc) as Void {
    }
}
