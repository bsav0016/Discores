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

    function initialize() {
        AppBase.initialize();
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
            return [view, new HoleDelegate(view)];
        }
        return [new StartView(null), new StartDelegate()];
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
    }

    /** A message from the phone. Only a well-formed "start" is used; anything else is ignored. */
    function onPhoneMessage(message as Communications.PhoneAppMessage) as Void {
        var incoming = Protocol.parseStart(message.data as Object?, Time.now().value());
        if (incoming == null) {
            return;
        }
        var round = Link.accept(RoundStore.load(), incoming);
        RoundStore.save(round);
        var view = new HoleView(round);
        WatchUi.switchToView(view, new HoleDelegate(view), WatchUi.SLIDE_LEFT);
    }
}
