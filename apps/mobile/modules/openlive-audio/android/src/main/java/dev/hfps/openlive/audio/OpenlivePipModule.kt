// SPDX-License-Identifier: AGPL-3.0-only
package dev.hfps.openlive.audio

import android.app.PendingIntent
import android.app.PictureInPictureParams
import android.app.RemoteAction
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.drawable.Icon
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Rational
import android.view.Gravity
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.annotation.RequiresApi
import androidx.core.app.PictureInPictureModeChangedInfo
import androidx.core.content.ContextCompat
import androidx.core.util.Consumer
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import com.facebook.react.bridge.ReactContext
import com.oney.WebRTCModule.OpenliveWebrtcBridge
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Android picture-in-picture for the stream being watched (Android 12+, src/player/pip.ts).
//
// In the window the activity is paused though visible, so React Native stops its timers and its
// screen updates and reports "background". It is left that way: everything that follows the app's
// state behaves as with the app away. The window is drawn here instead, over the app: the video, a
// line or two when there is none, and Android's buttons. JavaScript says what to show (`update`) and
// keeps time by OpenliveClockModule.
class OpenlivePipModule : Module(), DefaultLifecycleObserver {
  private val main = Handler(Looper.getMainLooper())
  private val onModeChange = Consumer<PictureInPictureModeChangedInfo> { modeChanged(it.isInPictureInPictureMode) }
  private var activity: ComponentActivity? = null
  private var content = emptyMap<String, Any?>()
  private var inPip = false
  private var dismissing = false
  private var window: Window? = null
  private val covered = mutableListOf<SurfaceView>()

  private val buttons = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      intent.getStringExtra("id")?.let { sendEvent("onAction", mapOf("id" to it)) }
    }
  }

  override fun definition() = ModuleDefinition {
    Name("OpenlivePip")
    Events("onChange", "onAction")

    Function("isSupported") {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
        appContext.reactContext?.packageManager
          ?.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE) == true
    }

    // What the window shows, and whether leaving the app opens it (`autoEnter`).
    Function("update") { next: Map<String, Any?> ->
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) main.post { update(next) }
      Unit
    }

    // Watching ended: the window goes, the app stays where it was.
    Function("close") {
      main.post {
        if (inPip) {
          dismissing = true
          activity?.moveTaskToBack(true)
        }
      }
      Unit
    }

    OnDestroy { main.post { detach() } }
  }

  @RequiresApi(Build.VERSION_CODES.S)
  private fun update(next: Map<String, Any?>) {
    content = next
    val current = appContext.currentActivity as? ComponentActivity ?: activity ?: return
    if (current !== activity) {
      detach()
      activity = current
      current.addOnPictureInPictureModeChangedListener(onModeChange)
      current.lifecycle.addObserver(this)
      ContextCompat.registerReceiver(
        current, buttons, IntentFilter(ACTION), ContextCompat.RECEIVER_NOT_EXPORTED,
      )
    }
    val params = PictureInPictureParams.Builder()
      .setAspectRatio(ratio(next["width"], next["height"]))
      .setAutoEnterEnabled(next["autoEnter"] == true)
      .setActions(actions(current, next["actions"] as? List<*>))
    (next["rect"] as? List<*>)?.map { (it as Number).toInt() }?.let { (x, y, w, h) ->
      params.setSourceRectHint(Rect(x, y, x + w, y + h))
    }
    current.setPictureInPictureParams(params.build())
    window?.show(next)
  }

  /** The stream's own shape, within what Android accepts (2.39:1 either way). */
  private fun ratio(width: Any?, height: Any?): Rational {
    val w = (width as? Number)?.toInt() ?: 0
    val h = (height as? Number)?.toInt() ?: 0
    if (w <= 0 || h <= 0) return Rational(16, 9)
    return when {
      w * 100 > h * 239 -> Rational(239, 100)
      h * 100 > w * 239 -> Rational(100, 239)
      else -> Rational(w, h)
    }
  }

  private fun actions(context: Context, list: List<*>?): List<RemoteAction> =
    list.orEmpty().filterIsInstance<Map<*, *>>().mapIndexed { index, action ->
      val id = action["id"] as String
      val label = action["label"] as String
      val icon = when (action["icon"]) {
        "sound" -> R.drawable.ic_openlive_speaker_high
        "soundOff" -> R.drawable.ic_openlive_speaker_slash
        "mic" -> R.drawable.ic_openlive_microphone
        "micOff" -> R.drawable.ic_openlive_microphone_slash
        else -> R.drawable.ic_openlive_check
      }
      val intent = Intent(ACTION).setPackage(context.packageName).putExtra("id", id)
      RemoteAction(
        Icon.createWithResource(context, icon), label, label,
        PendingIntent.getBroadcast(
          context, index, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        ),
      )
    }

  private fun modeChanged(pip: Boolean) {
    inPip = pip
    if (pip) {
      show()
      return
    }
    hide()
    // Back to the app the activity is still started; the window's X stops it first.
    val back = activity?.lifecycle?.currentState?.isAtLeast(Lifecycle.State.STARTED) == true
    emit(if (back) "expanded" else if (dismissing) "hidden" else "closed")
    dismissing = false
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
    if (window != null) return
    // The app's own videos are under the window, unseen: they stop being drawn.
    collect(activity.window.decorView)
    covered.forEach { it.visibility = View.INVISIBLE }
    window = Window(context).also {
      activity.addContentView(it, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
      it.show(content)
    }
    emit("shown")
  }

  private fun hide() {
    window?.let {
      it.release()
      (it.parent as? ViewGroup)?.removeView(it)
    }
    window = null
    covered.forEach { it.visibility = View.VISIBLE }
    covered.clear()
  }

  private fun collect(view: View) {
    if (view is SurfaceView && view.visibility == View.VISIBLE) covered += view
    if (view is ViewGroup) for (i in 0 until view.childCount) collect(view.getChildAt(i))
  }

  private fun detach() {
    hide()
    activity?.let {
      it.removeOnPictureInPictureModeChangedListener(onModeChange)
      it.lifecycle.removeObserver(this)
      it.unregisterReceiver(buttons)
    }
    activity = null
  }

  private fun emit(state: String) = sendEvent("onChange", mapOf("state" to state))

  /** The window's content: the video, and over it (or alone) a title and a line. */
  private class Window(context: ReactContext) : FrameLayout(context) {
    private val video = OpenliveWebrtcBridge.createView(context)
    private val words = LinearLayout(context)
    private val title = line(16f, Typeface.DEFAULT_BOLD)
    private val text = line(13f, Typeface.DEFAULT)
    private var url: String? = null

    init {
      setBackgroundColor(Color.BLACK)
      addView(video, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
      words.orientation = LinearLayout.VERTICAL
      words.gravity = Gravity.CENTER
      val side = (12 * resources.displayMetrics.density).toInt()
      words.setPadding(side, 0, side, 0)
      words.addView(title)
      words.addView(text)
      addView(words, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    }

    fun show(content: Map<String, Any?>) {
      val next = content["url"] as? String
      if (next != url) OpenliveWebrtcBridge.setStream(video, next)
      url = next
      title.text = content["title"] as? String ?: ""
      text.text = content["text"] as? String ?: ""
      text.visibility = if (text.text.isEmpty()) GONE else VISIBLE
      words.visibility = if (title.text.isEmpty()) GONE else VISIBLE
      words.setBackgroundColor(if (next == null) Color.BLACK else Color.argb(184, 0, 0, 0))
    }

    fun release() = OpenliveWebrtcBridge.setStream(video, null)

    private fun line(size: Float, face: Typeface) = TextView(context).apply {
      textSize = size
      typeface = face
      gravity = Gravity.CENTER
      maxLines = 2
      setTextColor(Color.rgb(251, 251, 249))
    }
  }

  private companion object {
    const val ACTION = "dev.hfps.openlive.PIP_ACTION"
  }
}
