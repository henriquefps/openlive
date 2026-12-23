// SPDX-License-Identifier: AGPL-3.0-only
package dev.hfps.openlive.audio

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.util.Log

/**
 * A job that does nothing but run, for the minute after the app is left while watching: Android 15
 * takes the network from an app about 10 s after it leaves the screen, and any version may freeze
 * it, and the video has to be stopped (10 s) and the viewer slot returned (1 min) after that. In
 * battery saver the network goes at once; only a job that asks for a network keeps it.
 */
class LeavingJobService : JobService() {
  override fun onStartJob(params: JobParameters): Boolean {
    running = this to params
    return wanted.also { if (!it) running = null }
  }

  override fun onStopJob(params: JobParameters): Boolean {
    running = null
    return false
  }

  companion object {
    private const val ID = 4102
    private var wanted = false
    private var running: Pair<LeavingJobService, JobParameters>? = null

    fun start(context: Context) {
      if (wanted) return
      wanted = true
      val scheduler = context.getSystemService(JobScheduler::class.java)
      val job = JobInfo.Builder(ID, ComponentName(context, LeavingJobService::class.java))
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
      // Expedited jobs have a daily quota; past it a plain one, which also starts soon.
      val expedited =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
          scheduler.schedule(job.setExpedited(true).build()) == JobScheduler.RESULT_SUCCESS
      if (!expedited) {
        val plain = JobInfo.Builder(ID, ComponentName(context, LeavingJobService::class.java))
          .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
          .setOverrideDeadline(0)
          .build()
        if (scheduler.schedule(plain) != JobScheduler.RESULT_SUCCESS) Log.w("Openlive", "no leaving job")
      }
    }

    fun stop(context: Context) {
      if (!wanted) return
      wanted = false
      running?.let { (service, params) -> service.jobFinished(params, false) }
      running = null
      context.getSystemService(JobScheduler::class.java).cancel(ID)
    }
  }
}
