import Toybox.Application;
import Toybox.Lang;

// What the watch keeps in its own storage. The round is saved after every change, because a watch app can be left at any time
// (screen timeout, a run of button presses, the battery) and must come back to the same hole with the same scores.
module RoundStore {
    const ROUND = "round";
    const SAVED = "saved";
    const MAX_SAVED = 20;

    /** The round in progress, or null. */
    function load() as Round? {
        var d = Application.Storage.getValue(ROUND);
        return Round.fromDict(d instanceof Dictionary ? d as Dictionary : null);
    }

    function save(round as Round) as Void {
        Link.flush(round);
        Application.Storage.setValue(ROUND, round.toDict() as Dictionary<Application.Storage.KeyType, Application.Storage.ValueType>);
    }

    function clear() as Void {
        Application.Storage.deleteValue(ROUND);
    }

    /**
     * Finishing a round keeps it, waiting to be sent to the phone (a later stage). Only the newest MAX_SAVED are kept, and a
     * round with no scored hole is not kept at all.
     */
    function finish(round as Round) as Void {
        Link.finish(round);
        if (round.scoredCount() > 0) {
            var all = savedRounds();
            all.add(round.toDict());
            while (all.size() > MAX_SAVED) {
                all.remove(all[0]);
            }
            Application.Storage.setValue(SAVED, all as Array<Application.Storage.ValueType>);
        }
        clear();
    }

    function savedRounds() as Array {
        var all = Application.Storage.getValue(SAVED);
        return all instanceof Array ? all as Array : [];
    }
}
