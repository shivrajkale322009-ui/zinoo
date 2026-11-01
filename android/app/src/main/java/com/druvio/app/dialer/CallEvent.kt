package com.druvio.app.dialer

import org.json.JSONObject

data class CallEvent(
    val ownerUid: String,
    val idempotencyKey: String,
    val phoneNumberNormalized: String,
    val direction: String,
    val startedAtMillis: Long,
    val endedAtMillis: Long?,
    val answeredAtMillis: Long?,
    val durationSeconds: Int?,
    val callStatus: String,
    val source: String = "telecom",
    val leadId: String = "",
    val leadCollection: String = "",
    val outcome: String = "",
    val notes: String = "",
    val followUpAtMillis: Long? = null,
    val followUpDate: String = "",
    val followUpTime: String = "",
    val followUpReason: String = "Callback requested from Zinoo Dialer"
) {
    fun toPayload(): Map<String, Any?> = mapOf(
        "idempotencyKey" to idempotencyKey,
        "phoneNumberNormalized" to phoneNumberNormalized,
        "direction" to direction,
        "startedAtMillis" to startedAtMillis,
        "endedAtMillis" to endedAtMillis,
        "answeredAtMillis" to answeredAtMillis,
        "durationSeconds" to durationSeconds,
        "callStatus" to callStatus,
        "source" to source,
        "leadId" to leadId,
        "leadCollection" to leadCollection,
        "outcome" to outcome,
        "notes" to notes,
        "followUpAtMillis" to followUpAtMillis,
        "followUpDate" to followUpDate,
        "followUpTime" to followUpTime,
        "followUpReason" to followUpReason
    )

    fun toJson() = JSONObject().apply {
        put("ownerUid", ownerUid)
        put("idempotencyKey", idempotencyKey)
        put("phoneNumberNormalized", phoneNumberNormalized)
        put("direction", direction)
        put("startedAtMillis", startedAtMillis)
        putNullable("endedAtMillis", endedAtMillis)
        putNullable("answeredAtMillis", answeredAtMillis)
        putNullable("durationSeconds", durationSeconds)
        put("callStatus", callStatus)
        put("source", source)
        put("leadId", leadId)
        put("leadCollection", leadCollection)
        put("outcome", outcome)
        put("notes", notes)
        putNullable("followUpAtMillis", followUpAtMillis)
        put("followUpDate", followUpDate)
        put("followUpTime", followUpTime)
        put("followUpReason", followUpReason)
    }

    companion object {
        fun fromJson(json: JSONObject) = CallEvent(
            ownerUid = json.optString("ownerUid"),
            idempotencyKey = json.optString("idempotencyKey"),
            phoneNumberNormalized = json.optString("phoneNumberNormalized"),
            direction = json.optString("direction"),
            startedAtMillis = json.optLong("startedAtMillis"),
            endedAtMillis = json.nullableLong("endedAtMillis"),
            answeredAtMillis = json.nullableLong("answeredAtMillis"),
            durationSeconds = json.nullableLong("durationSeconds")?.toInt(),
            callStatus = json.optString("callStatus"),
            source = json.optString("source", "telecom"),
            leadId = json.optString("leadId"),
            leadCollection = json.optString("leadCollection"),
            outcome = json.optString("outcome"),
            notes = json.optString("notes"),
            followUpAtMillis = json.nullableLong("followUpAtMillis"),
            followUpDate = json.optString("followUpDate"),
            followUpTime = json.optString("followUpTime"),
            followUpReason = json.optString("followUpReason", "Callback requested from Zinoo Dialer")
        )
    }
}

private fun JSONObject.putNullable(key: String, value: Number?) {
    if (value == null) put(key, JSONObject.NULL) else put(key, value)
}

private fun JSONObject.nullableLong(key: String): Long? =
    if (isNull(key) || !has(key)) null else optLong(key)
