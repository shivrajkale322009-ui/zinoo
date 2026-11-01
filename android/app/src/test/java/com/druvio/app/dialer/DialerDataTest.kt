package com.druvio.app.dialer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DialerDataTest {
    @Test
    fun normalizesCommonIndianNumberForms() {
        assertEquals("+919876543210", DialerRepository.normalizePhone("98765 43210"))
        assertEquals("+919876543210", DialerRepository.normalizePhone("09876543210"))
        assertEquals("+919876543210", DialerRepository.normalizePhone("+91-98765-43210"))
        assertEquals("", DialerRepository.normalizePhone("123"))
    }

    @Test
    fun callUploadContainsMetadataButNoAudioOrSimIdentifiers() {
        val payload = CallEvent(
            ownerUid = "local-owner-only",
            idempotencyKey = "event-12345678",
            phoneNumberNormalized = "+919876543210",
            direction = "outgoing",
            startedAtMillis = 1_800_000_000_000,
            endedAtMillis = 1_800_000_017_000,
            answeredAtMillis = 1_800_000_001_000,
            durationSeconds = 16,
            callStatus = "connected",
            outcome = "Interested"
        ).toPayload()

        assertEquals("outgoing", payload["direction"])
        assertEquals("connected", payload["callStatus"])
        assertFalse(payload.containsKey("ownerUid"))
        assertFalse(payload.keys.any { key -> key.contains("imei", true) || key.contains("imsi", true) || key.contains("simSerial", true) || key.contains("audio", true) || key.contains("recording", true) })
        assertTrue(payload.containsKey("idempotencyKey"))
    }
}
