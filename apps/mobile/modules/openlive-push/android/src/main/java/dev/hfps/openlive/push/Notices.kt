// SPDX-License-Identifier: AGPL-3.0-only
package dev.hfps.openlive.push

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import org.json.JSONObject

/** The notifications themselves. Their words are the app's (`texts`, in its language). */
object Notices {
  private const val MENTIONS = "openlive-mentions"
  private const val STREAMS = "openlive-streams"
  private const val ID = 4201
  /** The icon's background (app.json, adaptiveIcon). */
  private const val ACCENT = 0xFF5B7A3A.toInt()

  @Volatile var appInFront = false

  /** `notice` is what the server answered; null when it did not: a line of what the phone knows. */
  fun show(context: Context, texts: JSONObject, server: Server, push: Push, notice: JSONObject?) {
    // The open app says a mention itself, with a toast.
    if (push.kind == Push.MENTION && appInFront) return
    val names =
      mapOf(
        "name" to notice?.optString("userName").orEmpty(),
        "room" to notice?.optString("roomName").orEmpty(),
        "space" to notice?.optString("spaceName").orEmpty(),
        "server" to server.name,
      )
    fun text(key: String) =
      names.entries.fold(texts.optString(key)) { line, (name, value) -> line.replace("{{$name}}", value) }

    val title: String
    val body: String
    if (notice == null || push.kind == Push.TEST) {
      title = server.name
      body = text("${push.kind}Plain")
    } else {
      title = text("${push.kind}Title")
      body = if (push.kind == Push.MENTION) notice.optString("text") else text("${push.kind}Body")
    }

    val channel = if (push.kind == Push.STREAM) STREAMS else MENTIONS
    val builder =
      if (Build.VERSION.SDK_INT >= 26) {
        manager(context)
          .createNotificationChannel(
            NotificationChannel(channel, texts.optString("$channel-name", "Openlive"), NotificationManager.IMPORTANCE_HIGH)
          )
        Notification.Builder(context, channel)
      } else {
        @Suppress("DEPRECATION")
        Notification.Builder(context)
          .setPriority(Notification.PRIORITY_HIGH)
          .setDefaults(Notification.DEFAULT_ALL)
      }
    builder
      .setSmallIcon(R.drawable.ic_openlive_notice)
      .setColor(ACCENT)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(Notification.BigTextStyle().bigText(body))
      .setCategory(if (push.kind == Push.MENTION) Notification.CATEGORY_MESSAGE else Notification.CATEGORY_EVENT)
      .setAutoCancel(true)
      .setShowWhen(true)
      .setContentIntent(open(context, server, push, names.getValue("room")))
    server.iconUrl?.let { ServerIcon.load(context, server.origin, it, reachable = notice != null) }?.let(builder::setLargeIcon)
    // Which server, when the title does not already say it.
    if (title != server.name) builder.setSubText(server.name)
    manager(context).notify(tag(server.origin, push.kind, push.room), ID, builder.build())
  }

  fun clear(context: Context, origin: String, room: String) {
    for (kind in Push.KINDS) manager(context).cancel(tag(origin, kind, room), ID)
  }

  /** One notification per room and kind: the newest replaces the one before. */
  private fun tag(origin: String, kind: String, room: String) = "$origin/$kind/$room"

  private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)

  /** The app follows openlive://open itself (src/lib/deeplink.ts). */
  private fun open(context: Context, server: Server, push: Push, roomName: String): PendingIntent {
    val uri =
      Uri.Builder()
        .scheme("openlive")
        .authority("open")
        .appendQueryParameter("instance", server.origin)
        .apply {
          if (push.room.isNotEmpty()) {
            appendQueryParameter("space", push.space)
            appendQueryParameter("room", push.room)
            appendQueryParameter("name", roomName)
          }
        }
        .build()
    val intent =
      Intent(Intent.ACTION_VIEW, uri)
        .setPackage(context.packageName)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    // The address is part of what tells two pending intents apart, so each keeps its own room.
    return PendingIntent.getActivity(
      context,
      0,
      intent,
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
  }
}
