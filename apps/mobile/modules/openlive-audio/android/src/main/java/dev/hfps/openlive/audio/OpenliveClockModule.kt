// SPDX-License-Identifier: AGPL-3.0-only
package dev.hfps.openlive.audio

import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// An alarm clock for JavaScript while the app is not in front (src/background/clock.ts). React
// Native runs its timers on the display's frame callback and stops them when the activity pauses;
// this one runs on the main looper, so it also works with the screen off.
class OpenliveClockModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private val ring = Runnable { sendEvent("onWake", emptyMap<String, Any?>()) }

  override fun definition() = ModuleDefinition {
    Name("OpenliveClock")
    Events("onWake")

    // One alarm: a new one replaces it, a negative delay cancels it.
    Function("wakeIn") { ms: Double ->
      main.removeCallbacks(ring)
      if (ms >= 0) main.postDelayed(ring, ms.toLong())
      Unit
    }

    // The app was left while watching: it keeps the processor and the network until false.
    Function("keepRunning") { on: Boolean ->
      main.post {
        appContext.reactContext?.let { if (on) LeavingJobService.start(it) else LeavingJobService.stop(it) }
      }
      Unit
    }

    OnDestroy {
      main.removeCallbacks(ring)
      main.post { appContext.reactContext?.let { LeavingJobService.stop(it) } }
    }
  }
}
