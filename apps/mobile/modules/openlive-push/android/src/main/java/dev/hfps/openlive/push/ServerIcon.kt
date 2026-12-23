// SPDX-License-Identifier: AGPL-3.0-only
package dev.hfps.openlive.push

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * A server's own icon, for its notifications. The address changes with the icon, so a file kept
 * under it is never old. `reachable`: false when the server has just not answered. Only from the server itself, and never bigger than the server may store.
 */
object ServerIcon {
  private const val TIMEOUT_MS = 2_500
  private const val MAX_BYTES = 512 * 1024
  private const val SIDE = 256

  fun load(context: Context, origin: String, url: String, reachable: Boolean): Bitmap? {
    if (!url.startsWith("$origin/")) return null
    val name = MessageDigest.getInstance("SHA-256").digest(url.toByteArray()).joinToString("") { "%02x".format(it) }
    val file = File(context.cacheDir, "server-icon-$name")
    val bytes =
      try {
        if (file.exists()) file.readBytes() else if (reachable) download(url)?.also(file::writeBytes) else null
      } catch (_: IOException) {
        null
      } ?: return null
    // The size first: a small file can hold a huge picture.
    val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
    val scale = maxOf(options.outWidth, options.outHeight) / SIDE
    options.inJustDecodeBounds = false
    options.inSampleSize = maxOf(1, scale)
    return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
  }

  private fun download(url: String): ByteArray? {
    val connection = URL(url).openConnection() as HttpURLConnection
    try {
      connection.connectTimeout = TIMEOUT_MS
      connection.readTimeout = TIMEOUT_MS
      connection.instanceFollowRedirects = false
      if (connection.responseCode != 200) return null
      val bytes = connection.inputStream.use { it.readAtMost(MAX_BYTES + 1) }
      return bytes.takeIf { it.size <= MAX_BYTES }
    } finally {
      connection.disconnect()
    }
  }

  /** At most `limit` bytes: Android has readNBytes only since 13. */
  private fun java.io.InputStream.readAtMost(limit: Int): ByteArray {
    val out = java.io.ByteArrayOutputStream()
    val buffer = ByteArray(16 * 1024)
    while (out.size() < limit) {
      val read = read(buffer, 0, minOf(buffer.size, limit - out.size()))
      if (read < 0) break
      out.write(buffer, 0, read)
    }
    return out.toByteArray()
  }
}
