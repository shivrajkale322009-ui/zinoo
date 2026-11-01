package com.druvio.app.dialer

import android.content.Intent
import android.net.Uri
import android.telecom.Call
import android.telecom.CallAudioState
import android.telecom.DisconnectCause
import android.telecom.InCallService
import android.util.Log
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.IdentityHashMap
import java.util.UUID

data class CallSnapshot(
    val call: Call,
    val number: String,
    val direction: String,
    val state: Int,
    val startedAtMillis: Long,
    val answeredAtMillis: Long?,
    val muted: Boolean = false,
    val audioRoute: Int = CallAudioState.ROUTE_EARPIECE,
    val supportedAudioRoutes: Int = CallAudioState.ROUTE_EARPIECE or CallAudioState.ROUTE_SPEAKER,
    val holdSupported: Boolean = true
)

object CallStateStore {
    private data class Tracked(
        val call: Call,
        var eventKey: String,
        var direction: String,
        val startedAt: Long,
        var leadId: String = "",
        var leadCollection: String = "",
        var answeredAt: Long? = null
    )
    private val tracked = IdentityHashMap<Call, Tracked>()
    private val _activeCall = MutableStateFlow<CallSnapshot?>(null)
    private val _wrapUp = MutableStateFlow<CallEvent?>(null)
    val activeCall = _activeCall.asStateFlow()
    val wrapUp = _wrapUp.asStateFlow()
    @Volatile private var inCallService: InCallService? = null
    @Volatile private var audioState: CallAudioState? = null
    @Volatile private var nextCallLead: Pair<String, String>? = null

    fun attach(service: InCallService) { inCallService = service }
    fun detach(service: InCallService) { if (inCallService === service) inCallService = null }

    @Synchronized fun add(call: Call, service: InCallService) {
        attach(service)
        if (tracked.containsKey(call)) return
        val direction = if (call.state == Call.STATE_RINGING) "incoming" else "outgoing"
        val selectedLead = if (direction == "outgoing") nextCallLead.also { nextCallLead = null } else null
        val track = Tracked(
            call,
            UUID.randomUUID().toString(),
            direction,
            System.currentTimeMillis(),
            leadId = selectedLead?.first.orEmpty(),
            leadCollection = selectedLead?.second.orEmpty()
        )
        tracked[call] = track
        call.registerCallback(object : Call.Callback() {
            override fun onStateChanged(changedCall: Call, state: Int) = update(changedCall)
            override fun onDetailsChanged(changedCall: Call, details: Call.Details) = update(changedCall)
            override fun onParentChanged(changedCall: Call, parent: Call?) = update(changedCall)
        })
        update(call)
    }

    @Synchronized fun remove(call: Call) {
        tracked.remove(call)
        if (_activeCall.value?.call === call) _activeCall.value = tracked.values.lastOrNull()?.let { snapshot(it) }
    }

    @Synchronized private fun update(call: Call) {
        val track = tracked[call] ?: return
        if (call.state == Call.STATE_ACTIVE && track.answeredAt == null) {
            val connected = runCatching { call.details.connectTimeMillis }.getOrNull()?.takeIf { it > 0 }
            track.answeredAt = connected ?: System.currentTimeMillis()
        }
        if (call.state == Call.STATE_DISCONNECTED) {
            recordEnded(track)
            return
        }
        _activeCall.value = snapshot(track)
    }

    private fun snapshot(track: Tracked): CallSnapshot {
        val details = runCatching { track.call.details }.getOrNull()
        val address = runCatching { details?.handle }.getOrNull()?.let(Uri::getSchemeSpecificPart).orEmpty()
        val currentAudio = audioState
        return CallSnapshot(
            call = track.call,
            number = address,
            direction = track.direction,
            state = track.call.state,
            startedAtMillis = track.startedAt,
            answeredAtMillis = track.answeredAt,
            muted = currentAudio?.isMuted ?: false,
            audioRoute = currentAudio?.route ?: CallAudioState.ROUTE_EARPIECE,
            supportedAudioRoutes = currentAudio?.supportedRouteMask ?: (CallAudioState.ROUTE_EARPIECE or CallAudioState.ROUTE_SPEAKER),
            holdSupported = runCatching { track.call.details.can(RCallCapability.HOLD) }.getOrDefault(false)
        )
    }

    private fun recordEnded(track: Tracked) {
        val endedAt = System.currentTimeMillis()
        val disconnectCode = runCatching { track.call.details.disconnectCause?.code }.getOrNull()
        val status = when (disconnectCode) {
            DisconnectCause.REJECTED -> "rejected"
            DisconnectCause.BUSY -> "busy"
            DisconnectCause.MISSED -> "missed"
            DisconnectCause.ERROR, DisconnectCause.REMOTE -> if (track.answeredAt == null) "failed" else "connected"
            else -> if (track.answeredAt != null) "connected" else "ended"
        }
        val number = runCatching { track.call.details.handle?.schemeSpecificPart }.getOrNull().orEmpty()
        val normalized = DialerRepository.normalizePhone(number)
        val uid = DialerRepository.signedInUid()
        if (normalized.isNotBlank() && uid != null) {
            val event = CallEvent(
                ownerUid = uid,
                idempotencyKey = track.eventKey,
                phoneNumberNormalized = normalized,
                direction = track.direction,
                startedAtMillis = track.startedAt,
                endedAtMillis = endedAt,
                answeredAtMillis = track.answeredAt,
                durationSeconds = track.answeredAt?.let { ((endedAt - it) / 1000).toInt().coerceAtLeast(0) } ?: 0,
                callStatus = status,
                source = "telecom",
                leadId = track.leadId,
                leadCollection = track.leadCollection
            )
            _wrapUp.value = event
            inCallService?.let { EncryptedCallQueue.enqueue(it.applicationContext, event) }
        }
        if (_activeCall.value?.call === track.call) _activeCall.value = null
        Log.d("ZinooDialer", "Telecom call ended; metadata queued when a Zinoo agent was signed in.")
    }

    fun onAudioStateChanged(state: CallAudioState) {
        audioState = state
        _activeCall.value?.let { _activeCall.value = snapshot(tracked[it.call] ?: return) }
    }

    fun answer(call: Call) = call.answer(android.telecom.VideoProfile.STATE_AUDIO_ONLY)
    fun reject(call: Call) = call.reject(false, null)
    fun hangUp(call: Call) = call.disconnect()
    fun toggleHold(call: Call) { if (call.state == Call.STATE_HOLDING) call.unhold() else call.hold() }
    fun setMuted(muted: Boolean) { inCallService?.setMuted(muted) }
    fun setAudioRoute(route: Int) { inCallService?.setAudioRoute(route) }
    fun clearWrapUp() { _wrapUp.value = null }
    fun showWrapUp(event: CallEvent) { _wrapUp.value = event }
    fun selectLeadForNextCall(leadId: String, collectionName: String) {
        nextCallLead = if (leadId.isNotBlank() && collectionName in setOf("leads", "financeLeads")) leadId to collectionName else null
    }

    @Synchronized fun takeLeadForNextCall(): Pair<String, String>? = nextCallLead.also { nextCallLead = null }

    fun showCallScreen(service: InCallService) {
        runCatching {
            service.startActivity(
                Intent(service, DialerActivity::class.java)
                    .setAction(DialerActivity.ACTION_SHOW_CALL)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            )
        }.onFailure { Log.w("ZinooDialer", "Unable to foreground call UI", it) }
    }

    private object RCallCapability { const val HOLD = Call.Details.CAPABILITY_SUPPORT_HOLD }
}
