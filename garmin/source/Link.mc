import Toybox.Communications;
import Toybox.Lang;
import Toybox.Time;

// The watch's end of the phone link: sends scores and the finish to the Discores phone app, and decides what to do with a
// round the phone starts. What the messages look like is in Protocol.mc. Sending is best effort: if the phone is out of
// range a score stays marked as unsent (Round.sent) and goes the next time the round is saved while connected, or when the
// phone says hello.
module Link {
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

    class QuietListener extends Communications.ConnectionListener {
        function initialize() {
            ConnectionListener.initialize();
        }

        function onComplete() as Void {
        }

        function onError() as Void {
        }
    }

    function transmit(message as Dictionary, listener as Communications.ConnectionListener) as Void {
        if (Toybox has :Communications && Communications has :transmit) {
            Communications.transmit(message as Dictionary<Communications.TransmitKeyType, Communications.TransmitType>, null, listener);
        }
    }

    /** Sends the score of every hole the phone has not got yet. Only for rounds that came from the phone. */
    function flush(round as Round) as Void {
        if (!Protocol.isShared(round)) {
            return;
        }
        flushShots(round);
        var holes = round.unsentHoles();
        for (var i = 0; i < holes.size(); i++) {
            var h = holes[i];
            round.sent[h] = round.times[h];
            transmit(Protocol.scoreMessage(round, h, round.times[h]), new SendListener(round, h));
        }
    }

    /** Sends the throws the phone has not got yet, oldest first. A failed send takes the counter back so they all go again. */
    function flushShots(round as Round) as Void {
        while (round.shotsSent < round.shots.size()) {
            var i = round.shotsSent;
            round.shotsSent = i + 1;
            transmit(Protocol.shotMessage(round, i), new ShotListener(round, i));
        }
    }

    /** The round is over: send any scores still unsent, then the finish. */
    function finish(round as Round) as Void {
        if (!Protocol.isShared(round)) {
            return;
        }
        flush(round);
        transmit(Protocol.finishMessage(round, Time.now().value()), new QuietListener());
    }

    /** Tell the phone the watch app is open and which round it is on, so the phone can resend or start one. */
    function hello(round as Round?) as Void {
        transmit(Protocol.helloMessage(round), new QuietListener());
    }
}
