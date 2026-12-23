// SPDX-License-Identifier: AGPL-3.0-only
package dev.hfps.openlive.push

import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailabilityLight
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.FirebaseMessaging
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

/** The public settings of a server's own Firebase project, as the server hands them out. */
class FirebaseProject : Record {
  @Field val projectId: String = ""
  @Field val appId: String = ""
  @Field val apiKey: String = ""
  @Field val senderId: String = ""
}

// Push from each server's own Firebase project (ADR 0063). Firebase takes any number of app
// objects at run time; React Native's Firebase packages only message through the built-in one,
// which this app does not have.
class OpenlivePushModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("OpenlivePush")

    /** Whether Google Play services, which carry the messages, are on this phone. */
    Function("available") {
      GoogleApiAvailabilityLight.getInstance().isGooglePlayServicesAvailable(context) ==
        ConnectionResult.SUCCESS
    }

    /** The device's token in `project`. Google keeps it; asking again is cheap. */
    AsyncFunction("token") { project: FirebaseProject, promise: Promise ->
      messaging(project).token.addOnCompleteListener { task ->
        if (task.isSuccessful) promise.resolve(task.result)
        else promise.reject("ERR_PUSH_TOKEN", task.exception?.message, task.exception)
      }
    }

    /** The token stops working; Google forgets this phone in that project. */
    AsyncFunction("deleteToken") { project: FirebaseProject, promise: Promise ->
      messaging(project).deleteToken().addOnCompleteListener { task ->
        if (task.isSuccessful) promise.resolve(null)
        else promise.reject("ERR_PUSH_TOKEN", task.exception?.message, task.exception)
      }
    }

    // What PushService needs with no JavaScript running; JavaScript owns the contents
    // (src/push/state.ts).
    Function("load") { PushFile.read(context) }
    Function("save") { json: String -> PushFile.write(context, json) }

    /** The room is on screen: its notifications have been seen. */
    Function("clearRoom") { origin: String, roomId: String ->
      Notices.clear(context, origin, roomId)
    }

    OnActivityEntersForeground { Notices.appInFront = true }
    OnActivityEntersBackground { Notices.appInFront = false }
  }

  private fun messaging(project: FirebaseProject): FirebaseMessaging {
    // The Firebase app id names one app of one project, so servers that share it share the token.
    val app =
      FirebaseApp.getApps(context).firstOrNull { it.name == project.appId }
        ?: FirebaseApp.initializeApp(
          context,
          FirebaseOptions.Builder()
            .setProjectId(project.projectId)
            .setApplicationId(project.appId)
            .setApiKey(project.apiKey)
            .setGcmSenderId(project.senderId)
            .build(),
          project.appId,
        )
    return app.get(FirebaseMessaging::class.java)
  }
}
