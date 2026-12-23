// SPDX-License-Identifier: AGPL-3.0-only
package dev.hfps.openlive.audio

import android.app.PictureInPictureParams
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Rational
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams
import androidx.activity.ComponentActivity
import androidx.core.app.PictureInPictureModeChangedInfo
import androidx.core.util.Consumer
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import com.oney.WebRTCModule.OpenliveWebrtcBridge
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Android picture-in-picture for the stream player (Android 12+, src/player/pip.ts).
//
// In the window the activity is paused though visible, so React Native stops its timers and its
// screen updates and reports "background". It is left that way: everything that follows the app's
// state behaves as with the app away. The window gets what it needs from here instead: a video view
// of its own on top of the app, and a headless task, which keeps the JavaScript timers running (the
// viewer slot is renewed by one).
class OpenlivePipModule : Module(), DefaultLifecycleObserver {
  private val main = Handler(Looper.getMainLooper())
  private val onModeChange = Consumer<PictureInPictureModeChangedInfo> { modeChanged(it.isInPictureInPictureMode) }
  private var activity: ComponentActivity? = null
  private var streamUrl: String? = null
  private var inPip = false
  private var overlay: View? = null
  private var task: Int? = null

  override fun definition() = ModuleDefinition {
    Name("OpenlivePip")
    Events("onChange")

    // The stream to show in the window; leaving the app opens it while there is one.
    Function("setStream") { url: String? ->
      main.post { setStream(url) }
      Unit
    }

    OnDestroy { main.post { detach() } }
  }

  private fun setStream(url: String?) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
    streamUrl = url
    val current = appContext.currentActivity as? ComponentActivity ?: activity ?: return
    if (!current.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) return
    if (current !== activity) {
      detach()
      activity = current
      current.addOnPictureInPictureModeChangedListener(onModeChange)
      current.lifecycle.addObserver(this)
    }
    current.setPictureInPictureParams(
      PictureInPictureParams.Builder()
        .setAspectRatio(Rational(16, 9))
        .setAutoEnterEnabled(url != null)
        .build()
    )
    overlay?.let { OpenliveWebrtcBridge.setStream(it, url) }
  }

  private fun modeChanged(pip: Boolean) {
    inPip = pip
    if (pip) {
      show()
    } else {
      hide()
      // Back to the app the activity is still started; the window's X stops it first.
      if (activity?.lifecycle?.currentState?.isAtLeast(Lifecycle.State.STARTED) != true) emit("closed")
    }
  }

  // The screen went off and on with the window open.
  override fun onStart(owner: LifecycleOwner) {
    if (inPip) show()
  }

  override fun onStop(owner: LifecycleOwner) {
    if (!inPip) return
    hide()
    emit("hidden")
  }

  private fun show() {
    val context = appContext.reactContext as? ReactContext ?: return
    val activity = activity ?: return
    if (overlay != null) return
    overlay = OpenliveWebrtcBridge.createView(context).also {
      activity.addContentView(it, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
      OpenliveWebrtcBridge.setStream(it, streamUrl)
    }
    task = HeadlessJsTaskContext.getInstance(context)
      .startTask(HeadlessJsTaskConfig("OpenlivePip", Arguments.createMap(), 0, true))
    emit("shown")
  }

  private fun hide() {
    overlay?.let { (it.parent as? ViewGroup)?.removeView(it) }
    overlay = null
    val context = appContext.reactContext as? ReactContext
    task?.let { id -> context?.let { HeadlessJsTaskContext.getInstance(it).finishTask(id) } }
    task = null
  }

  private fun detach() {
    hide()
    activity?.removeOnPictureInPictureModeChangedListener(onModeChange)
    activity?.lifecycle?.removeObserver(this)
    activity = null
  }

  private fun emit(state: String) = sendEvent("onChange", mapOf("state" to state))
}
