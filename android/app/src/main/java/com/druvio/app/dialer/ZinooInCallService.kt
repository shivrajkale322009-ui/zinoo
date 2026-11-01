package com.druvio.app.dialer

import android.telecom.Call
import android.telecom.CallAudioState
import android.telecom.InCallService

class ZinooInCallService : InCallService() {
    override fun onCallAdded(call: Call) {
        super.onCallAdded(call)
        CallStateStore.add(call, this)
        CallStateStore.showCallScreen(this)
    }

    override fun onCallRemoved(call: Call) {
        CallStateStore.remove(call)
        super.onCallRemoved(call)
    }

    @Suppress("DEPRECATION")
    override fun onCallAudioStateChanged(audioState: CallAudioState) {
        super.onCallAudioStateChanged(audioState)
        CallStateStore.onAudioStateChanged(audioState)
    }

    override fun onDestroy() {
        CallStateStore.detach(this)
        super.onDestroy()
    }
}
