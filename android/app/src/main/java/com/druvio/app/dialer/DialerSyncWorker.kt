package com.druvio.app.dialer

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters

class DialerSyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val uid = DialerRepository.signedInUid() ?: return Result.retry()
        val pending = EncryptedCallQueue.pending(applicationContext)
        for (event in pending) {
            if (event.ownerUid != uid) continue
            try {
                DialerRepository.saveCall(event)
                EncryptedCallQueue.remove(applicationContext, event.idempotencyKey)
            } catch (_: Exception) {
                return Result.retry()
            }
        }
        return Result.success()
    }
}
