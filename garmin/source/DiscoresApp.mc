import Toybox.Application;
import Toybox.Lang;
import Toybox.WatchUi;

// Stage 1 placeholder: opens one screen with the app name. No phone link and no scoring yet.
class DiscoresApp extends Application.AppBase {
    function initialize() {
        AppBase.initialize();
    }

    function getInitialView() as [Views] or [Views, InputDelegates] {
        return [new DiscoresView()];
    }
}
