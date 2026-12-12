package expo.modules.garminciq

import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Handler
import android.os.Looper
import com.garmin.android.connectiq.ConnectIQ
import com.garmin.android.connectiq.IQApp
import com.garmin.android.connectiq.IQDevice
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// A thin carrier, like the iOS module: it hands the phone's messages to the watch and the watch's messages to JavaScript. Every
// decision about what a message means is made in app/src/domain/watchLink.ts, where it is tested. UNVERIFIED on a device: written
// from Garmin's Android SDK documentation without a build, so the first Android build is the first test.

// The watch apps this phone talks to: the public Connect IQ Store app first, then the beta. Garmin's Store will not move a beta app
// to public; the public upload needs its own application id. So one phone build knows both. Same ids, same order as the iOS module.
private val WATCH_APP_IDS = listOf(
  "b47d7d58b84348b993c5654a86a04438", // Connect IQ Store, public
  "9460a43bfa5b4afa825139dbcaffa5e8", // Connect IQ Store, beta (0.1.x)
)
private const val GARMIN_CONNECT = "com.garmin.android.apps.connectmobile"

class GarminCiqModule : Module() {
  private var ciq: ConnectIQ? = null
  private var ready = false
  private var device: IQDevice? = null
  // One IQApp per watch app id. `active` is the one that last sent a message (the one on the wrist); until one has, a send tries
  // each in turn, public first, and stops at the first that Garmin accepts.
  private val apps = WATCH_APP_IDS.map { IQApp(it) }
  private var active: IQApp? = null
  private val handler = Handler(Looper.getMainLooper())

  override fun definition() = ModuleDefinition {
    Name("GarminCiq")
    Events("onMessage", "onStatus", "onDevice")

    // The URL scheme is an iOS thing (Garmin Connect returns to the app through it); Android needs nothing.
    Function("start") { _: String -> start() }

    // Android finds the paired watch by itself; this only opens Garmin Connect so the player can pair one.
    Function("chooseWatch") { openGarminConnect() }

    Function("handleUrl") { _: String -> false }

    AsyncFunction("send") { message: Map<String, Any?>, promise: Promise -> send(message, promise) }

    OnDestroy {
      handler.removeCallbacksAndMessages(null)
      try {
        ciq?.shutdown(appContext.reactContext)
      } catch (_: Exception) {
      }
      ciq = null
      ready = false
    }
  }

  private fun start() {
    val context = appContext.reactContext ?: return
    if (ciq != null) return
    // A build made for testing (GARMIN_TETHERED=1 when it was built) talks to Garmin's watch simulator over ADB instead of a real watch.
    val tethered = try {
      context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
        .metaData?.getBoolean("com.discores.garmin.tethered", false) == true
    } catch (_: Exception) {
      false
    }
    val sdk = ConnectIQ.getInstance(context, if (tethered) ConnectIQ.IQConnectType.TETHERED else ConnectIQ.IQConnectType.WIRELESS)
    ciq = sdk
    sdk.initialize(context, true, object : ConnectIQ.ConnectIQListener {
      override fun onSdkReady() {
        ready = true
        pickDevice()
      }

      override fun onInitializeError(status: ConnectIQ.IQSdkErrorStatus?) {
        ready = false
        sendEvent("onStatus", mapOf("connected" to false, "needsGarminConnect" to true))
      }

      override fun onSdkShutDown() {
        ready = false
      }
    })
    lookForWatch()
  }

  /**
   * The watch is not always known when the SDK starts (Garmin Connect may still be connecting, or the simulator not yet attached),
   * and messages that arrive before the module is listening to a watch are lost, including the watch's "hello". So look again every
   * few seconds until one is found.
   */
  private fun lookForWatch() {
    handler.postDelayed({
      if (ciq != null && device == null) {
        if (ready) pickDevice()
        lookForWatch()
      }
    }, 3000)
  }

  /** The first watch Garmin Connect knows (a connected one if there is one). */
  private fun pickDevice() {
    val sdk = ciq ?: return
    try {
      val chosen = sdk.connectedDevices?.firstOrNull() ?: sdk.knownDevices?.firstOrNull() ?: return
      if (device?.deviceIdentifier == chosen.deviceIdentifier) return
      device = chosen
      active = null
      sdk.registerForDeviceEvents(chosen) { _, status ->
        sendEvent("onStatus", mapOf("connected" to (status == IQDevice.IQDeviceStatus.CONNECTED)))
      }
      for (watchApp in apps) {
        sdk.registerForAppEvents(chosen, watchApp) { _, _, messages, _ ->
          // This app spoke, so it is the one on the wrist: replies go to it from now on.
          active = watchApp
          for (m in messages ?: emptyList()) {
            val map = (m as? Map<*, *>)?.entries?.associate { it.key.toString() to it.value }
            if (map != null) sendEvent("onMessage", mapOf("message" to map))
          }
        }
      }
      sendEvent("onDevice", mapOf("name" to (chosen.friendlyName ?: "Garmin watch")))
    } catch (_: Exception) {
      // Garmin Connect is not running or not ready; the next send tries again.
    }
  }

  private fun send(message: Map<String, Any?>, promise: Promise) {
    val sdk = ciq
    if (sdk == null || !ready) {
      promise.resolve("no-watch")
      return
    }
    if (device == null) pickDevice()
    val target = device
    if (target == null) {
      promise.resolve("no-watch")
      return
    }
    sendTo(sdk, target, active?.let { listOf(it) } ?: apps, whole(message), promise)
  }

  /** Sends to the first app in `targets` that Garmin accepts the message for. Only the installed watch app should accept it. */
  private fun sendTo(sdk: ConnectIQ, target: IQDevice, targets: List<IQApp>, body: Any?, promise: Promise) {
    val watchApp = targets.firstOrNull()
    if (watchApp == null) {
      promise.resolve("failed")
      return
    }
    try {
      sdk.sendMessage(target, watchApp, body) { _, _, status ->
        if (status == ConnectIQ.IQMessageStatus.SUCCESS) promise.resolve("sent") else sendTo(sdk, target, targets.drop(1), body, promise)
      }
    } catch (_: Exception) {
      sendTo(sdk, target, targets.drop(1), body, promise)
    }
  }

  private fun openGarminConnect() {
    val context = appContext.reactContext ?: return
    val launch = context.packageManager.getLaunchIntentForPackage(GARMIN_CONNECT)
      ?: Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$GARMIN_CONNECT"))
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    try {
      context.startActivity(launch)
    } catch (_: Exception) {
    }
  }
}

/**
 * JavaScript numbers arrive as doubles, but the watch wants a whole number as an integer (a version of 1.0 would not equal 1
 * there), so a whole double becomes an Int, or a Long when it is too big for one. Lists and maps are converted inside.
 */
internal fun whole(value: Any?): Any? = when (value) {
  is Double -> when {
    value % 1.0 != 0.0 || Math.abs(value) >= 1e15 -> value
    Math.abs(value) <= Int.MAX_VALUE -> value.toInt()
    else -> value.toLong()
  }
  is Map<*, *> -> value.entries.associate { it.key.toString() to whole(it.value) }
  is List<*> -> value.map { whole(it) }
  else -> value
}
