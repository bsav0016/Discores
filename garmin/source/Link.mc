import Toybox.Communications;
import Toybox.Lang;
import Toybox.Time;

// The watch's end of the phone link: sends scores and the finish to the Discores phone app, and decides what to do with a
// round the phone starts. What the messages look like is in Protocol.mc. Sending is best effort: if the phone is out of
// range a score stays marked as unsent (Round.sent) and goes the next time the round is saved while connected, or when the
// phone says hello.
module Link {
    /** Set by tests only: the simulator stalls when a message is really sent, so a test that finishes a shared round mutes sending. */
    var mute as Boolean = false;

    /** The round to carry on with when the phone starts `incoming`: the one in hand if it is the same round, else the new one. */
    function accept(current as Round?, incoming as Round) as Round {
        if (current != null && current.id.equals(incoming.id)) {
            return current as Round;
        }
        return incoming;
    }

    /** Remembers which hole it was sent for, so a failed send marks the hole unsent again. */
    class SendListener extends Communications.ConnectionListener {
        var round as Round;
        var hole as Number;

        function initialize(round as Round, hole as Number) {
            ConnectionListener.initialize();
            self.round = round;
            self.hole = hole;
        }

        function onComplete() as Void {
        }

        function onError() as Void {
            round.sent[hole] = 0;
        }
    }

    class ShotListener extends Communications.ConnectionListener {
        var round as Round;
        var index as Number;

        function initialize(round as Round, index as Number) {
            ConnectionListener.initialize();
            self.round = round;
            self.index = index;
        }

        function onComplete() as Void {
        }

        function onError() as Void {
            if (round.shotsSent > index) {
                round.shotsSent = index;
            }
        }
    }

    /** The phone received the finish: the saved round no longer needs sending. */
    class FinishListener extends Communications.ConnectionListener {
        var id as String;

        function initialize(id as String) {
            ConnectionListener.initialize();
            self.id = id;
        }

        function onComplete() as Void {
            RoundStore.markDelivered(id);
        }

        function onError() as Void {
        }
    }

    class QuietListener extends Communications.ConnectionListener {
        function initialize() {
            ConnectionListener.initialize();
        }

        function onComplete() as Void {
        }

        function onError() as Void {
        }
    }

    /** The most messages one save sends. Garmin's send queue is small, so a long backlog goes a few at a time, on later saves and opens. */
    const MAX_PER_SAVE = 6;

    /** Set by tests only: every send fails at once, the way a full send queue does (the error handler runs inside transmit). */
    var simulateFull as Boolean = false;

    function transmit(message as Dictionary, listener as Communications.ConnectionListener) as Void {
        if (simulateFull) {
            listener.onError();
            return;
        }
        if (!mute && Toybox has :Communications && Communications has :transmit) {
            Communications.transmit(message as Dictionary<Communications.TransmitKeyType, Communications.TransmitType>, null, listener);
        }
    }

    /** Sends the score of every hole the phone has not got yet. Only for rounds that came from the phone. */
    function flush(round as Round) as Void {
        if (!Protocol.isShared(round)) {
            return;
        }
        var budget = MAX_PER_SAVE - flushShots(round);
        var holes = round.unsentHoles();
        for (var i = 0; i < holes.size() && i < budget; i++) {
            var h = holes[i];
            round.sent[h] = round.times[h];
            transmit(Protocol.scoreMessage(round, h, round.times[h]), new SendListener(round, h));
        }
    }

    /**
     * Sends the throws the phone has not got yet, oldest first, and returns how many it sent. A send that fails takes the counter
     * back for the next time. The loop runs over a count fixed up front: a failed send reports at once, and a loop that
     * re-read the counter would send again, forever, until the watch's watchdog stopped the app.
     */
    function flushShots(round as Round) as Number {
        var first = round.shotsSent;
        var count = round.shots.size() - first;
        if (count > MAX_PER_SAVE) {
            count = MAX_PER_SAVE;
        }
        round.shotsSent = first + count;
        for (var n = 0; n < count; n++) {
            var i = first + n;
            transmit(Protocol.shotMessage(round, i), new ShotListener(round, i));
        }
        return count;
    }

    /** The round is over: send any scores still unsent, then the finish. Once the phone has the finish the saved round stops waiting. */
    function finish(round as Round) as Void {
        if (!Protocol.isShared(round)) {
            return;
        }
        flush(round);
        transmit(Protocol.finishMessage(round, Time.now().value()), new FinishListener(round.id));
    }

    /** A throw that was already sent was a wrong tap: tell the phone to remove it. */
    function unshot(round as Round, taken as Dictionary) as Void {
        if (Protocol.isShared(round)) {
            transmit(Protocol.unshotMessage(round, taken["h"] as Number, taken["at"] as Number), new QuietListener());
        }
    }

    /** Rounds finished on the watch whose finish the phone has not confirmed (it was out of range): send them again, newest first. */
    function retryPending() as Void {
        var saved = RoundStore.savedRounds();
        var tried = 0;
        for (var i = saved.size() - 1; i >= 0 && tried < 3; i--) {
            var d = saved[i];
            if (d instanceof Dictionary && (d as Dictionary)["pending"] == true) {
                var round = Round.fromDict(d as Dictionary);
                if (round != null && Protocol.isShared(round)) {
                    round.resendAll();
                    finish(round);
                    tried++;
                }
            }
        }
    }

    /** Tell the phone the watch app is open and which round it is on, so the phone can resend or start one. */
    function hello(round as Round?) as Void {
        transmit(Protocol.helloMessage(round), new QuietListener());
    }
}
