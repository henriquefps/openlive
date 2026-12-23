// SPDX-License-Identifier: AGPL-3.0-only
package dev.hfps.openlive.push

import android.content.Context
import android.util.AtomicFile
import java.io.File
import java.io.IOException

/**
 * One private JSON file, left out of backups: each device key in it belongs to this phone. Written
 * by src/push/state.ts, read by PushService.
 */
object PushFile {
  private fun file(context: Context) = AtomicFile(File(context.noBackupFilesDir, "openlive-push.json"))

  @Synchronized
  fun read(context: Context): String? =
    try {
      file(context).readFully().toString(Charsets.UTF_8)
    } catch (_: IOException) {
      null
    }

  @Synchronized
  fun write(context: Context, json: String) {
    val file = file(context)
    val out = file.startWrite()
    try {
      out.write(json.toByteArray(Charsets.UTF_8))
      file.finishWrite(out)
    } catch (e: IOException) {
      file.failWrite(out)
      throw e
    }
  }
}
