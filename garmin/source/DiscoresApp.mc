import Toybox.Application;
import Toybox.Lang;
import Toybox.WatchUi;

// Opens on the round in progress if there is one (the watch app can be left at any time), otherwise on the start screen.
class DiscoresApp extends Application.AppBase {
    function initialize() {
        AppBase.initialize();
    }

    function getInitialView() as [Views] or [Views, InputDelegates] {
        var demo = Demo.view();
        if (demo != null) {
            return demo as [Views, InputDelegates];
        }
        var round = RoundStore.load();
        if (round != null) {
            var view = new HoleView(round);
            return [view, new HoleDelegate(view)];
        }
        return [new StartView(null), new StartDelegate()];
    }
}
