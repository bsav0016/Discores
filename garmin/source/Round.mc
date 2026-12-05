import Toybox.Lang;

// One round being scored on the watch. Pure data and arithmetic: no drawing and no storage, so it can be unit tested.
//
// strokes[i] is 0 until hole i + 1 has been scored. A hole nobody has scored yet shows its par, and the first Up or Down
// press starts from that par. The limits match the server (a score is 1 to 30 strokes).
class Round {
    const MIN_STROKES = 1;
    const MAX_STROKES = 30;

    var courseName as String;
    var pars as Array<Number>;
    var strokes as Array<Number>;
    var hole as Number;        // 0-based index of the hole being scored
    var startedAt as Number;   // seconds since 1970
    /** The phone's id for this round (a uuid), or "" for a round started on the watch itself, which is not shared with the phone. */
    var id as String = "";

    function initialize(courseName as String, pars as Array<Number>, startedAt as Number) {
        self.courseName = courseName;
        self.pars = pars;
        self.startedAt = startedAt;
        self.hole = 0;
        self.strokes = [] as Array<Number>;
        for (var i = 0; i < pars.size(); i++) {
            self.strokes.add(0);
        }
    }

    function holeCount() as Number {
        return pars.size();
    }

    function parOf(h as Number) as Number {
        return pars[h];
    }

    function isScored(h as Number) as Boolean {
        return strokes[h] > 0;
    }

    /** What the hole screen shows: the score if there is one, otherwise the par. */
    function shown(h as Number) as Number {
        return isScored(h) ? strokes[h] : pars[h];
    }

    /** Up (+1) or Down (-1) from what is shown, kept between 1 and 30. */
    function adjust(h as Number, delta as Number) as Void {
        var next = shown(h) + delta;
        if (next < MIN_STROKES) {
            next = MIN_STROKES;
        }
        if (next > MAX_STROKES) {
            next = MAX_STROKES;
        }
        strokes[h] = next;
    }

    /** START on a hole that has not been touched records par; a scored hole is left as it is. */
    function confirm(h as Number) as Void {
        if (!isScored(h)) {
            strokes[h] = pars[h];
        }
    }

    function isLastHole() as Boolean {
        return hole >= holeCount() - 1;
    }

    function scoredCount() as Number {
        var n = 0;
        for (var i = 0; i < strokes.size(); i++) {
            if (strokes[i] > 0) {
                n++;
            }
        }
        return n;
    }

    function totalStrokes() as Number {
        var sum = 0;
        for (var i = 0; i < strokes.size(); i++) {
            sum += strokes[i];
        }
        return sum;
    }

    /** Par of only the holes scored so far, so "vs par" is fair part-way through. */
    function parOfScored() as Number {
        var sum = 0;
        for (var i = 0; i < strokes.size(); i++) {
            if (strokes[i] > 0) {
                sum += pars[i];
            }
        }
        return sum;
    }

    function vsPar() as Number {
        return totalStrokes() - parOfScored();
    }

    function totalPar() as Number {
        var sum = 0;
        for (var i = 0; i < pars.size(); i++) {
            sum += pars[i];
        }
        return sum;
    }

    /** "E", "+2" or "-1". */
    static function vsParText(v as Number) as String {
        if (v == 0) {
            return "E";
        }
        return v > 0 ? "+" + v : v.toString();
    }

    function toDict() as Dictionary {
        return {
            "v" => 1,
            "course" => courseName,
            "pars" => pars,
            "strokes" => strokes,
            "hole" => hole,
            "at" => startedAt,
            "id" => id
        };
    }

    /** Null when the saved data is missing, from another version, or does not hang together. */
    static function fromDict(d as Dictionary?) as Round? {
        if (d == null || d["v"] != 1) {
            return null;
        }
        var course = d["course"];
        var pars = d["pars"];
        var strokes = d["strokes"];
        var hole = d["hole"];
        var at = d["at"];
        if (!(course instanceof String) || !(pars instanceof Array) || !(strokes instanceof Array)
            || !(hole instanceof Number) || !(at instanceof Number)) {
            return null;
        }
        if (pars.size() == 0 || strokes.size() != pars.size() || hole < 0 || hole >= pars.size()) {
            return null;
        }
        for (var i = 0; i < pars.size(); i++) {
            if (!(pars[i] instanceof Number) || !(strokes[i] instanceof Number) || strokes[i] < 0 || strokes[i] > 30) {
                return null;
            }
        }
        var r = new Round(course as String, pars as Array<Number>, at as Number);
        r.strokes = strokes as Array<Number>;
        r.hole = hole as Number;
        // rounds saved before the phone link existed have no id
        var id = d["id"];
        r.id = id instanceof String ? id as String : "";
        return r;
    }
}
