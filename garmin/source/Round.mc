import Toybox.Lang;
import Toybox.Time;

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

    /** When each hole's score was last set (seconds since 1970, 0 while unscored). The phone keeps the newest. */
    var times as Array<Number> = [] as Array<Number>;
    /** The time of each hole's score as last handed to the phone, so only a changed hole is sent again (0 = not sent). */
    var sent as Array<Number> = [] as Array<Number>;

    /** The player agreed on the phone to track throws this round: the watch records where each throw starts, from its GPS. */
    var track as Boolean = false;
    /** Throws recorded so far, oldest first. Each is {"h" => hole index, "k" => kind, "at" => time} plus "la", "lo", "ac" when it has a position. */
    var shots as Array<Dictionary> = [] as Array<Dictionary>;
    /** How many of `shots` the phone has been given. The phone ignores one it already has, so sending again is harmless. */
    var shotsSent as Number = 0;

    function initialize(courseName as String, pars as Array<Number>, startedAt as Number) {
        self.courseName = courseName;
        self.pars = pars;
        self.startedAt = startedAt;
        self.hole = 0;
        self.strokes = [] as Array<Number>;
        for (var i = 0; i < pars.size(); i++) {
            self.strokes.add(0);
            self.times.add(0);
            self.sent.add(0);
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
        times[h] = Time.now().value();
    }

    /** START on a hole that has not been touched records par; a scored hole is left as it is. */
    function confirm(h as Number) as Void {
        if (!isScored(h)) {
            strokes[h] = pars[h];
            times[h] = Time.now().value();
        }
    }

    /** Strokes taken on the hole as the throw taps count them: every throw, penalty and missed throw, but not the holed tap. */
    function throwsOnHole(h as Number) as Number {
        var n = 0;
        for (var i = 0; i < shots.size(); i++) {
            if (shots[i]["h"] == h && !(shots[i]["k"] as String).equals("holed")) {
                n++;
            }
        }
        return n;
    }

    function isHoled(h as Number) as Boolean {
        for (var i = 0; i < shots.size(); i++) {
            if (shots[i]["h"] == h && (shots[i]["k"] as String).equals("holed")) {
                return true;
            }
        }
        return false;
    }

    /** Adds a throw ("throw", "penalty" or "unknown") or the holed tap ("holed"). la, lo, ac are null when there is no position. */
    function addShot(h as Number, kind as String, la as Double?, lo as Double?, ac as Number?, at as Number) as Void {
        var shot = { "h" => h, "k" => kind, "at" => at } as Dictionary;
        if (la != null && lo != null) {
            shot["la"] = la;
            shot["lo"] = lo;
            shot["ac"] = ac != null ? ac : 0;
        }
        shots.add(shot);
    }

    /** A throw was tapped: it is one more stroke on this hole. */
    function recordThrow(h as Number, la as Double?, lo as Double?, ac as Number?, at as Number) as Void {
        addShot(h, la != null ? "throw" : "unknown", la, lo, ac, at);
        var next = (isScored(h) ? strokes[h] : 0) + 1;
        strokes[h] = next > MAX_STROKES ? MAX_STROKES : next;
        times[h] = at;
    }

    /** The disc is in the basket: the hole is scored at the throws counted (at least one) unless it was already scored. */
    function recordHoled(h as Number, la as Double?, lo as Double?, ac as Number?, at as Number) as Void {
        addShot(h, "holed", la, lo, ac, at);
        if (!isScored(h)) {
            var n = throwsOnHole(h);
            strokes[h] = n < 1 ? 1 : n;
            times[h] = at;
        }
    }

    /** The holes whose score the phone has not been given yet (or was given an older one). */
    function unsentHoles() as Array<Number> {
        var list = [] as Array<Number>;
        for (var i = 0; i < strokes.size(); i++) {
            if (strokes[i] > 0 && times[i] != sent[i]) {
                list.add(i);
            }
        }
        return list;
    }

    /**
     * Takes back the last throw tapped on a hole (a wrong tap), if the stroke count still matches the throws counted. Returns
     * {"h" => hole, "at" => the throw's time, "sent" => whether the phone already has it}, or null when there is nothing to take back.
     */
    function popThrow(h as Number) as Dictionary? {
        var count = throwsOnHole(h);
        if (count == 0 || isHoled(h) || strokes[h] != count) {
            return null;
        }
        var index = -1;
        for (var i = 0; i < shots.size(); i++) {
            if (shots[i]["h"] == h) {
                index = i;
            }
        }
        var removed = shots[index];
        var kept = [] as Array<Dictionary>;
        for (var i = 0; i < shots.size(); i++) {
            if (i != index) {
                kept.add(shots[i]);
            }
        }
        shots = kept;
        var wasSent = index < shotsSent;
        if (wasSent) {
            shotsSent -= 1;
        }
        strokes[h] = strokes[h] - 1;
        times[h] = strokes[h] > 0 ? Time.now().value() : 0;
        if (strokes[h] == 0) {
            sent[h] = 0;
        }
        return { "h" => h, "at" => removed["at"], "sent" => wasSent } as Dictionary;
    }

    /** Throws the phone has not been given yet. */
    function unsentShotCount() as Number {
        return shots.size() - shotsSent;
    }

    /** Forget what was sent, so every scored hole goes again (a phone that was away, or that has just started the round). */
    function resendAll() as Void {
        for (var i = 0; i < sent.size(); i++) {
            sent[i] = 0;
        }
        shotsSent = 0;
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
            "id" => id,
            "times" => times,
            "sent" => sent,
            "track" => track,
            "shots" => shots,
            "shotsSent" => shotsSent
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
        // rounds saved before scores carried a time: treat each scored hole as set when the round began
        var times = d["times"];
        var sent = d["sent"];
        for (var i = 0; i < r.strokes.size(); i++) {
            var t = (times instanceof Array && (times as Array).size() == r.strokes.size()) ? (times as Array)[i] : null;
            r.times[i] = (t instanceof Number && (t as Number) >= 0) ? t as Number : (r.strokes[i] > 0 ? r.startedAt : 0);
            var sn = (sent instanceof Array && (sent as Array).size() == r.strokes.size()) ? (sent as Array)[i] : null;
            r.sent[i] = (sn instanceof Number && (sn as Number) >= 0) ? sn as Number : 0;
        }
        r.track = (d["track"] == true) as Boolean;
        var shots = d["shots"];
        if (shots instanceof Array) {
            var good = [] as Array<Dictionary>;
            for (var i = 0; i < (shots as Array).size(); i++) {
                var one = (shots as Array)[i];
                if (one instanceof Dictionary && (one as Dictionary)["h"] instanceof Number && (one as Dictionary)["k"] instanceof String
                    && (one as Dictionary)["at"] instanceof Number && ((one as Dictionary)["h"] as Number) >= 0
                    && ((one as Dictionary)["h"] as Number) < r.holeCount()) {
                    good.add(one as Dictionary);
                }
            }
            r.shots = good;
        }
        var sentShots = d["shotsSent"];
        r.shotsSent = (sentShots instanceof Number && (sentShots as Number) >= 0 && (sentShots as Number) <= r.shots.size()) ? sentShots as Number : 0;
        return r;
    }
}
