package com.druvio.app.dialer

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

object EncryptedCallQueue {
    private const val ALIAS = "zinoo-dialer-outbox-key"
    private const val FILE_NAME = "zinoo-dialer-outbox.bin"
    private const val WORK_NAME = "zinoo-dialer-outbox-sync"
    private val lock = Any()

    fun enqueue(context: Context, event: CallEvent) {
        if (event.ownerUid.isBlank()) return
        synchronized(lock) {
            val items = read(context).associateBy { it.idempotencyKey }.toMutableMap()
            items[event.idempotencyKey] = event
            write(context, items.values.toList())
        }
        scheduleSync(context)
    }

    fun scheduleSync(context: Context) {
        if (pendingCount(context) == 0) return
        val request = OneTimeWorkRequestBuilder<DialerSyncWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(WORK_NAME, ExistingWorkPolicy.APPEND_OR_REPLACE, request)
    }

    fun remove(context: Context, key: String) = synchronized(lock) {
        write(context, read(context).filterNot { it.idempotencyKey == key })
    }

    fun pendingCount(context: Context): Int = synchronized(lock) { read(context).size }

    fun pending(context: Context): List<CallEvent> = synchronized(lock) { read(context) }

    fun clear(context: Context) {
        synchronized(lock) { file(context).delete() }
        WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME)
    }

    private fun file(context: Context) = File(context.noBackupFilesDir, FILE_NAME)

    private fun read(context: Context): List<CallEvent> {
        val file = file(context)
        if (!file.exists()) return emptyList()
        return runCatching {
            val encoded = file.readText().split(':', limit = 2)
            require(encoded.size == 2)
            val iv = Base64.decode(encoded[0], Base64.NO_WRAP)
            val encrypted = Base64.decode(encoded[1], Base64.NO_WRAP)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(128, iv))
            val json = JSONArray(cipher.doFinal(encrypted).toString(Charsets.UTF_8))
            (0 until json.length()).map { CallEvent.fromJson(json.getJSONObject(it)) }
        }.getOrDefault(emptyList())
    }

    private fun write(context: Context, events: List<CallEvent>) {
        val target = file(context)
        if (events.isEmpty()) {
            target.delete()
            return
        }
        val plain = JSONArray().apply { events.forEach { put(it.toJson()) } }.toString().toByteArray(Charsets.UTF_8)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, secretKey())
        val encrypted = cipher.doFinal(plain)
        val temporary = File(context.noBackupFilesDir, "$FILE_NAME.tmp")
        temporary.writeText("${Base64.encodeToString(cipher.iv, Base64.NO_WRAP)}:${Base64.encodeToString(encrypted, Base64.NO_WRAP)}")
        if (!temporary.renameTo(target)) {
            temporary.delete()
            throw IllegalStateException("Encrypted call queue could not be saved.")
        }
    }

    private fun secretKey(): SecretKey {
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (keyStore.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build()
        )
        return generator.generateKey()
    }
}
