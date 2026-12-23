// SPDX-License-Identifier: AGPL-3.0-only
package dev.hfps.openlive.push

import android.net.Uri
import android.util.Log
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONException
import org.json.JSONObject

/**
 * A message from one of the servers, which holds only ids (ADR 0063). The words come from the
 * server itself, asked with this device's key; the app does not have to be running.
 */
class PushService : FirebaseMessagingService() {
  override fun onMessageReceived(message: RemoteMessage) {
    val push = Push.of(message.data) ?: return
    val state = PushFile.read(this)?.let(::JSONObject) ?: return
    val server = Server.find(state, push.device) ?: return
    // Another server's Firebase project cannot speak for this one.
    if (message.from != server.senderId) return
    val notice =
      when (val answer = ask(server, push)) {
        is Answer.Show -> answer.notice
        Answer.Nothing -> return
        Answer.Failed -> null
      }
    Notices.show(this, state.optJSONObject("texts") ?: JSONObject(), server, push, notice)
  }

  private sealed interface Answer {
    class Show(val notice: JSONObject) : Answer

    /** The server says there is nothing to show: the stream ended, the message is gone. */
    data object Nothing : Answer

    data object Failed : Answer
  }

  private fun ask(server: Server, push: Push): Answer {
    val url =
      Uri.parse(server.origin)
        .buildUpon()
        .path("/api/push/notice")
        .appendQueryParameter("kind", push.kind)
        .appendQueryParameter("roomId", push.room)
        .appendQueryParameter("ref", push.ref)
        .build()
        .toString()
    var connection: HttpURLConnection? = null
    return try {
      connection =
        (URL(url).openConnection() as HttpURLConnection).apply {
          connectTimeout = TIMEOUT_MS
          readTimeout = TIMEOUT_MS
          instanceFollowRedirects = false
          setRequestProperty("Authorization", "Bearer ${server.key}")
        }
      when (connection.responseCode) {
        200 -> {
          val body = JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
          body.optJSONObject("notice")?.let { Answer.Show(it) } ?: Answer.Nothing
        }
        // The key was revoked: signed out, or turned off here.
        401 -> Answer.Nothing
        else -> Answer.Failed
      }
    } catch (e: IOException) {
      Log.w(TAG, "notice not fetched: ${e.javaClass.simpleName}")
      Answer.Failed
    } catch (e: JSONException) {
      Answer.Failed
    } finally {
      connection?.disconnect()
    }
  }

  private companion object {
    const val TAG = "OpenlivePush"
    /** Twice this stays under the 20 s Android gives a message. */
    const val TIMEOUT_MS = 7_000
  }
}

/** The ids of a message. */
class Push(val device: String, val kind: String, val space: String, val room: String, val ref: String) {
  companion object {
    fun of(data: Map<String, String>): Push? {
      val kind = data["kind"] ?: return null
      // A kind this version does not know is a newer server's: nothing to say about it.
      if (kind !in KINDS) return null
      return Push(
        device = data["device"] ?: return null,
        kind = kind,
        space = data["space"] ?: "",
        room = data["room"] ?: "",
        ref = data["ref"] ?: "",
      )
    }

    const val MENTION = "mention"
    const val STREAM = "stream"
    const val TEST = "test"
    val KINDS = setOf(MENTION, STREAM, TEST)
  }
}

/** A server this phone registered with. */
class Server(
  val origin: String,
  val name: String,
  val device: String,
  val key: String,
  val senderId: String,
  /** The icon its admin uploaded; null for the Openlive logo, which the small icon already is. */
  val iconUrl: String?,
) {
  companion object {
    fun find(state: JSONObject, device: String): Server? {
      val servers = state.optJSONObject("servers") ?: return null
      for (origin in servers.keys()) {
        val server = servers.optJSONObject(origin) ?: continue
        val registered = server.optJSONObject("device") ?: continue
        if (registered.optString("id") != device) continue
        return Server(
          origin = origin,
          name = server.optString("name", origin),
          device = device,
          key = registered.optString("key"),
          senderId = registered.optString("senderId"),
          iconUrl = server.optString("iconUrl").ifEmpty { null },
        )
      }
      return null
    }
  }
}
