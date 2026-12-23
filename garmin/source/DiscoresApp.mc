import Toybox.Application;
import Toybox.Communications;
import Toybox.Lang;
import Toybox.Time;
import Toybox.Timer;
import Toybox.WatchUi;

// Opens on the round in progress if there is one (the watch app can be left at any time), otherwise on the start screen.
// While it is open it listens for the phone: a round the phone starts replaces the screen, and a round already shared with
// the phone has its unsent scores sent again.
class DiscoresApp extends Application.AppBase {
    private var helloTimer as Timer.Timer = new Timer.Timer();
    private var drainTimer as Timer.Timer = new Timer.Timer();

    function initialize() {
        AppBase.initialize();
    }

    /** The app is closing. An activity still recording is saved rather than lost; a round resumed later starts a new one. */
    function onStop(state as Dictionary?) as Void {
        Recorder.save();
        Tracker.stop();
    }

    function getInitialView() as [Views] or [Views, InputDelegates] {
        listenToPhone();
        var demo = Demo.view();
        if (demo != null) {
            return demo as [Views, InputDelegates];
        }
        var round = RoundStore.load();
        helloTimer.start(method(:sayHello), 1500, false);
        if (round != null) {
            round.resendAll();     // the phone may have missed some while the app was closed
            RoundStore.save(round);
            var view = new HoleView(round);
            return [view, Controls.wrap(new HoleDelegate(view))];
        }
        return [new StartView(null), Controls.wrap(new StartDelegate())];
    }

    // Registered here, not in onStart: the test runner starts the app too and the simulator stalls on the registration there.
    private function listenToPhone() as Void {
        if (Toybox has :Communications && Communications has :registerForPhoneAppMessages) {
            Communications.registerForPhoneAppMessages(method(:onPhoneMessage));
        }
    }

    /** Said a moment after the app opens (not at once: the app settles first, and the simulator stalls on a send during start-up). */
    function sayHello() as Void {
        Recorder.arm();
        Link.hello(RoundStore.load());
        Link.retryPending();
    }

    /**
     * The phone asks for this round again. Only the round in hand is sent; the phone's own copy decides what it was missing.
     * Garmin's send queue is small (Link.MAX_PER_SAVE a time), so a long backlog drains over a few seconds.
     */
    private function answerSync(id as String) as Void {
        var current = RoundStore.load();
        if (current != null && current.id.equals(id)) {
            current.resendAll();
            RoundStore.save(current);
            drain();
            drainTimer.stop();
            drainTimer.start(method(:drain), 3000, true);
        }
        Link.retryPending();
    }

    /** Sends the next few unsent scores and throws; stops the timer when nothing is left. */
    function drain() as Void {
        var current = RoundStore.load();
        if (current == null || (current.unsentHoles().size() == 0 && current.unsentShotCount() == 0)) {
            drainTimer.stop();
            return;
        }
        Link.flush(current);
        RoundStore.save(current);
    }

    /** A message from the phone. Only a well-formed "start" or "sync" is used; anything else is ignored. */
    function onPhoneMessage(message as Communications.PhoneAppMessage) as Void {
        var syncId = Protocol.parseSync(message.data as Object?);
        if (syncId != null) {
            answerSync(syncId as String);
            return;
        }
        var incoming = Protocol.parseStart(message.data as Object?, Time.now().value());
        if (incoming == null) {
            return;
        }
        var current = RoundStore.load();
        var round = Link.accept(current, incoming);
        RoundStore.save(round);
        var view = new HoleView(round);
        WatchUi.switchToView(view, Controls.wrap(new HoleDelegate(view)), WatchUi.SLIDE_LEFT);
        if (round.track && round != current) {
            // GPS on the wrist is worth a second question: the phone already asked, this one is on the watch itself
            WatchUi.pushView(new WatchUi.Confirmation("Track throws with GPS?"), new TrackDelegate(round), WatchUi.SLIDE_UP);
        }
    }
}

/** The answer to "Track throws with GPS?". No turns tracking off for this round: START confirms par again and the GPS is released. */
class TrackDelegate extends WatchUi.ConfirmationDelegate {
    var round as Round;

    function initialize(round as Round) {
        ConfirmationDelegate.initialize();
        self.round = round;
    }

    function onResponse(response as WatchUi.Confirm) as Boolean {
        if (response == WatchUi.CONFIRM_NO) {
            round.track = false;
            RoundStore.save(round);
            Tracker.stop();
            WatchUi.requestUpdate();
        }
        return true;
    }
}
