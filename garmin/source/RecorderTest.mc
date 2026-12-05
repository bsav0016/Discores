import Toybox.Lang;
import Toybox.Test;

// Tests for Recorder. The simulator can record an activity, so these start and end a real (simulated) session.

(:test)
function nothingIsRecordedUntilTheAppHasSettled(logger as Logger) as Boolean {
    Recorder.armed = false;
    Recorder.begin(newRound());
    Test.assert(!Recorder.isRecording());
    return true;
}

(:test)
function aRoundIsRecordedFromTheFirstChangeAndEndedWhenKeptOrDiscarded(logger as Logger) as Boolean {
    Recorder.arm();
    var round = newRound();
    Recorder.begin(round);
    Test.assert(Recorder.isRecording());
    Recorder.begin(round);                 // asking again must not start a second one
    Test.assert(Recorder.isRecording());
    Recorder.holeDone();
    Recorder.save();
    Test.assert(!Recorder.isRecording());

    Recorder.begin(round);
    Test.assert(Recorder.isRecording());
    Recorder.discard();
    Test.assert(!Recorder.isRecording());
    Recorder.armed = false;
    return true;
}

(:test)
function endingWithNothingRecordingDoesNothing(logger as Logger) as Boolean {
    Recorder.save();
    Recorder.discard();
    Recorder.holeDone();
    Test.assert(!Recorder.isRecording());
    return true;
}
