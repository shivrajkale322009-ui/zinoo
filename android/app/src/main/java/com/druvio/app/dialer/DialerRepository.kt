package com.druvio.app.dialer

import android.content.Context
import com.google.android.gms.tasks.Tasks
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import com.google.firebase.functions.FirebaseFunctions

data class DialerLeadMatch(
    val id: String,
    val collectionName: String,
    val name: String,
    val phone: String,
    val leadType: String,
    val project: String,
    val stage: String,
    val assignedAgent: String,
    val nextFollowUpAtMillis: Long?,
    val lastInteractionAtMillis: Long?,
    val notes: List<Map<String, Any?>> = emptyList()
)

object DialerRepository {
    private val auth by lazy { FirebaseAuth.getInstance() }
    private val functions by lazy { FirebaseFunctions.getInstance("us-central1") }
    private val firestore by lazy {
        FirebaseFirestore.getInstance(com.google.firebase.FirebaseApp.getInstance(), "default")
    }
    @Volatile private var explicitUid: String? = null

    fun setExplicitUid(context: Context?, uid: String?) {
        val clean = uid?.trim()?.ifBlank { null }
        explicitUid = clean
        context?.let { ctx ->
            runCatching {
                ctx.getSharedPreferences("druvio_dialer_prefs", Context.MODE_PRIVATE)
                    .edit()
                    .putString("session_uid", clean)
                    .apply()
            }
        }
    }

    fun signedInUid(context: Context? = null): String? {
        val nativeUid = auth.currentUser?.uid
        if (!nativeUid.isNullOrBlank()) return nativeUid
        if (!explicitUid.isNullOrBlank()) return explicitUid
        context?.let { ctx ->
            val stored = runCatching {
                ctx.getSharedPreferences("druvio_dialer_prefs", Context.MODE_PRIVATE)
                    .getString("session_uid", null)
            }.getOrNull()
            if (!stored.isNullOrBlank()) {
                explicitUid = stored
                return stored
            }
        }
        return null
    }

    fun normalizePhone(input: String): String {
        val trimmed = input.trim()
        val digits = trimmed.filter(Char::isDigit)
        return when {
            digits.length == 10 -> "+91$digits"
            digits.length == 11 && digits.startsWith("0") -> "+91${digits.drop(1)}"
            digits.length == 12 && digits.startsWith("91") -> "+$digits"
            trimmed.startsWith("+") && digits.length in 8..15 -> "+$digits"
            else -> ""
        }
    }

    fun digitsToNumber(input: String) = input.filter { it.isDigit() || it == '+' || it == '*' || it == '#' }

    fun findMatches(searchText: String): List<DialerLeadMatch> {
        val query = searchText.trim().take(120)
        if (query.isBlank()) return emptyList()
        val normalized = normalizePhone(query)
        val payload = if (normalized.isNotBlank()) mapOf("phoneNumber" to normalized) else mapOf("searchText" to query)
        val result = Tasks.await(functions.getHttpsCallable("findDialerMatches").call(payload))
        val data = result.data as? Map<*, *> ?: return emptyList()
        val matches = data["matches"] as? List<*> ?: return emptyList()
        return matches.mapNotNull { value ->
            val row = value as? Map<*, *> ?: return@mapNotNull null
            val id = row["id"] as? String ?: return@mapNotNull null
            val rawNotes = (row["notes"] as? List<*>)?.mapNotNull { item ->
                @Suppress("UNCHECKED_CAST")
                item as? Map<String, Any?>
            } ?: emptyList()
            DialerLeadMatch(
                id = id,
                collectionName = row["collectionName"] as? String ?: "",
                name = row["name"] as? String ?: "Unnamed contact",
                phone = row["phone"] as? String ?: normalized,
                leadType = row["leadType"] as? String ?: "",
                project = row["project"] as? String ?: "",
                stage = row["stage"] as? String ?: "",
                assignedAgent = row["assignedAgent"] as? String ?: "",
                nextFollowUpAtMillis = (row["nextFollowUpAtMillis"] as? Number)?.toLong(),
                lastInteractionAtMillis = (row["lastInteractionAtMillis"] as? Number)?.toLong(),
                notes = rawNotes
            )
        }
    }

    fun saveCall(event: CallEvent) {
        Tasks.await(functions.getHttpsCallable("recordDialerCall").call(event.toPayload()))
    }

    fun deleteCallHistory(): Int {
        val response = Tasks.await(functions.getHttpsCallable("deleteDialerCallHistory").call())
        val data = response.data as? Map<*, *>
        return (data?.get("deleted") as? Number)?.toInt() ?: 0
    }

    fun observeHistory(onChange: (List<Map<String, Any?>>) -> Unit, onError: (String) -> Unit): () -> Unit {
        val uid = signedInUid() ?: run { onChange(emptyList()); return {} }
        val registration = firestore.collection("callActivities")
            .whereEqualTo("agentId", uid)
            .orderBy("startedAt", Query.Direction.DESCENDING)
            .limit(100)
            .addSnapshotListener { snapshot, error ->
                if (error != null) onError("Call history could not be loaded.")
                else onChange(snapshot?.documents?.mapNotNull { document ->
                    document.data?.plus("id" to document.id)
                } ?: emptyList())
            }
        return { registration.remove() }
    }

    fun createUnmatchedLead(name: String, phoneNumber: String, idempotencyKey: String): String {
        val normalized = normalizePhone(phoneNumber)
        val cleaned = name.trim().take(120)
        require(cleaned.length >= 2) { "Enter a name with at least two characters." }
        require(normalized.isNotBlank()) { "Enter a valid phone number." }
        val data = mapOf("name" to cleaned, "phoneNumber" to normalized, "idempotencyKey" to idempotencyKey)
        val response = Tasks.await(functions.getHttpsCallable("createDialerLead").call(data))
        val result = response.data as? Map<*, *>
        return result?.get("id") as? String ?: throw IllegalStateException("The lead was not created.")
    }
}
