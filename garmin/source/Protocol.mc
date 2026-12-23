import Toybox.Lang;

// The messages between this watch app and the Discores phone app. The phone side of the same contract (and the rules for what
// the phone does with each message) is app/src/domain/watchLink.ts; garmin/DESIGN.md explains the design. Apple Watch speaks
// the shared score/hello/finish/start subset of this same contract (no throw tracking) — see
// app/targets/watch/WatchProtocol.swift. Keep all three in step: their test suites use the same example messages.
//
// Every message is a small dictionary with short keys, because Garmin's messaging carries only dictionaries, arrays, strings and
// numbers, and every one carries "v" (the protocol version) so either side can refuse a version it does not know.
//
//   phone to watch  start   {"v":1,"t":"start","r":<round id>,"c":<course name>,"p":[<par>,...],"x":<1 = track throws, else 0>}
//   phone to watch  sync    {"v":1,"t":"sync","r":<round id>}   (send this round again: the phone was away or asleep and may have missed some)
//   watch to phone  hello   {"v":1,"t":"hello","r":<round id or null>}
//   watch to phone  score   {"v":1,"t":"score","r":<round id>,"h":<hole, from 1>,"s":<strokes>,"at":<seconds since 1970>}
//   watch to phone  shot    {"v":1,"t":"shot","r":<round id>,"h":<hole, from 1>,"k":"throw"|"holed"|"penalty"|"unknown","la":<degrees>,"lo":<degrees>,"ac":<metres>,"at":<seconds>}
//                           (la, lo and ac only when the watch had a position; the phone ignores shots unless the player agreed)
//   watch to phone  unshot  {"v":1,"t":"unshot","r":<round id>,"h":<hole, from 1>,"at":<seconds>}   (a throw tapped by mistake is taken back)
//   watch to phone  finish  {"v":1,"t":"finish","r":<round id>,"at":<seconds since 1970>}
//
// The watch scores only the owner's own seat in the round the phone started; the phone decides what to keep (newest time wins).
module Protocol {
    const VERSION = 1;
    const ID_LENGTH = 36;      // a round id is a uuid, like 3f2b8c1e-5d4a-4e6b-9a7c-0123456789ab
    const MAX_NAME = 40;       // the phone sends at most 30; the watch accepts a little more
    const MIN_PAR = 1;
    const MAX_PAR = 15;
    const MAX_HOLES = 36;
    const HEX = "0123456789abcdefABCDEF";

    /** True if this is a well-formed round id: 36 characters, hex digits with a dash at 8, 13, 18 and 23. */
    function isRoundId(value as Object?) as Boolean {
        if (!(value instanceof String)) {
            return false;
        }
        var s = value as String;
        if (s.length() != ID_LENGTH) {
            return false;
        }
        for (var i = 0; i < ID_LENGTH; i++) {
            var ch = s.substring(i, i + 1) as String;
            var dash = (i == 8 || i == 13 || i == 18 || i == 23);
            if (dash ? !ch.equals("-") : (HEX.find(ch) == null)) {
                return false;
            }
        }
        return true;
    }

    /** A round started on the phone has an id and is shared with it; the sample round has none and sends nothing. */
    function isShared(round as Round) as Boolean {
        return isRoundId(round.id);
    }

    function scoreMessage(round as Round, hole as Number, at as Number) as Dictionary {
        return {
            "v" => VERSION,
            "t" => "score",
            "r" => round.id,
            "h" => hole + 1,
            "s" => round.strokes[hole],
            "at" => at
        };
    }

    /** The throw at index `i` of the round's list: where the player stood, from the watch's GPS, and when. */
    function shotMessage(round as Round, i as Number) as Dictionary {
        var shot = round.shots[i];
        var m = { "v" => VERSION, "t" => "shot", "r" => round.id, "h" => (shot["h"] as Number) + 1, "k" => shot["k"], "at" => shot["at"] } as Dictionary;
        if (shot["la"] != null) {
            m["la"] = shot["la"];
            m["lo"] = shot["lo"];
            m["ac"] = shot["ac"];
        }
        return m;
    }

    /** The throw taken at `at` on hole index `h` was a wrong tap: the phone removes it. */
    function unshotMessage(round as Round, h as Number, at as Number) as Dictionary {
        return { "v" => VERSION, "t" => "unshot", "r" => round.id, "h" => h + 1, "at" => at };
    }

    function finishMessage(round as Round, at as Number) as Dictionary {
        return { "v" => VERSION, "t" => "finish", "r" => round.id, "at" => at };
    }

    /** `round` is the round being scored, or null when there is none. */
    function helloMessage(round as Round?) as Dictionary {
        var id = (round != null && isShared(round)) ? round.id : null;
        return { "v" => VERSION, "t" => "hello", "r" => id };
    }

    /** The round id a "sync" message from the phone asks about, or null when the message is not a valid sync. */
    function parseSync(raw as Object?) as String? {
        if (!(raw instanceof Dictionary)) {
            return null;
        }
        var d = raw as Dictionary;
        var version = d["v"];
        var type = d["t"];
        if (!(version instanceof Number) || (version as Number) != VERSION) {
            return null;
        }
        if (!(type instanceof String) || !(type as String).equals("sync") || !isRoundId(d["r"] as Object?)) {
            return null;
        }
        return d["r"] as String;
    }

    /**
     * The round a "start" message from the phone describes, or null when it is not a valid one. Checked field by field,
     * like the phone checks messages from the watch.
     */
    function parseStart(raw as Object?, now as Number) as Round? {
        if (!(raw instanceof Dictionary)) {
            return null;
        }
        var d = raw as Dictionary;
        var version = d["v"];
        var type = d["t"];
        if (!(version instanceof Number) || (version as Number) != VERSION) {
            return null;
        }
        if (!(type instanceof String) || !(type as String).equals("start") || !isRoundId(d["r"] as Object?)) {
            return null;
        }
        var name = d["c"];
        if (!(name instanceof String) || (name as String).length() < 1 || (name as String).length() > MAX_NAME) {
            return null;
        }
        var pars = d["p"];
        if (!(pars instanceof Array) || (pars as Array).size() < 1 || (pars as Array).size() > MAX_HOLES) {
            return null;
        }
        var list = [] as Array<Number>;
        for (var i = 0; i < (pars as Array).size(); i++) {
            var par = (pars as Array)[i];
            if (!(par instanceof Number) || (par as Number) < MIN_PAR || (par as Number) > MAX_PAR) {
                return null;
            }
            list.add(par as Number);
        }
        var round = new Round(name as String, list, now);
        round.id = d["r"] as String;
        round.track = (d["x"] == 1) as Boolean;
        return round;
    }
}
