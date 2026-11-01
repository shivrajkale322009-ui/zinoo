package com.druvio.app.dialer

import android.app.role.RoleManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.telecom.Call
import android.telecom.TelecomManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.CallEnd
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MicOff
import androidx.compose.material.icons.filled.PhoneInTalk
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Speaker
import androidx.compose.material.icons.filled.SwapCalls
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Divider
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.IconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.google.firebase.Timestamp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Date
import java.util.Locale
import java.util.UUID

class DialerActivity : ComponentActivity() {
    private val roleLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        roleHeld.value = isDefaultDialer(this)
        feedback.value = if (roleHeld.value) "Zinoo is now your default phone app." else "Zinoo was not selected as the default phone app. Calls still use your system phone app."
    }
    internal val roleHeld = mutableStateOf(false)
    internal val dialedNumber = mutableStateOf("")
    internal val feedback = mutableStateOf("")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        roleHeld.value = isDefaultDialer(this)
        dialedNumber.value = initialNumber(intent)
        selectLeadFromIntent(intent)
        setContent {
            MaterialTheme(colorScheme = lightColorScheme(primary = Color(0xFF155EEF), secondary = Color(0xFF0B7A75), surface = Color.White)) {
                DialerApp(this)
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        dialedNumber.value = initialNumber(intent)
        selectLeadFromIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        roleHeld.value = isDefaultDialer(this)
        if (DialerRepository.signedInUid() != null && EncryptedCallQueue.pendingCount(this) > 0) {
            EncryptedCallQueue.scheduleSync(this)
        }
    }

    fun requestDefaultPhoneRole() {
        try {
            val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val manager = getSystemService(RoleManager::class.java)
                if (manager == null || !manager.isRoleAvailable(RoleManager.ROLE_DIALER)) {
                    feedback.value = "This Android version does not offer the default phone role to Zinoo."
                    return
                }
                manager.createRequestRoleIntent(RoleManager.ROLE_DIALER)
            } else {
                Intent(TelecomManager.ACTION_CHANGE_DEFAULT_DIALER).putExtra(TelecomManager.EXTRA_CHANGE_DEFAULT_DIALER_PACKAGE_NAME, packageName)
            }
            roleLauncher.launch(intent)
        } catch (_: Exception) {
            feedback.value = "Android could not open the default phone app settings. You can change this in system Settings."
        }
    }

    fun placeCall(numberInput: String) {
        val number = DialerRepository.normalizePhone(numberInput)
        if (number.isBlank()) {
            feedback.value = "Enter a complete phone number with area code."
            return
        }
        try {
            val telecomManager = getSystemService(TelecomManager::class.java)
            val uri = Uri.fromParts("tel", number, null)
            telecomManager?.placeCall(uri, Bundle())
            feedback.value = "Calling via Zinoo Dialer..."
            return
        } catch (_: Exception) {
            // TelecomManager denied or role missing, try direct CALL_PHONE
        }
        if (checkSelfPermission(android.Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED) {
            try {
                val callIntent = Intent(Intent.ACTION_CALL, Uri.fromParts("tel", number, null))
                startActivity(callIntent)
                feedback.value = "Calling via Zinoo Dialer..."
                return
            } catch (_: Exception) {
                // Fall through to system dialer
            }
        }
        val uid = DialerRepository.signedInUid(this)
        val dialIntent = createSystemDialIntent(number)
        if (dialIntent == null) {
            feedback.value = "No system Phone app is available. Choose a Phone app in Android Settings and try again."
            return
        }
        val selectedLead = CallStateStore.takeLeadForNextCall()
        if (uid != null) {
            val event = CallEvent(
                ownerUid = uid,
                idempotencyKey = UUID.randomUUID().toString(),
                phoneNumberNormalized = number,
                direction = "outgoing",
                startedAtMillis = System.currentTimeMillis(),
                endedAtMillis = null,
                answeredAtMillis = null,
                durationSeconds = null,
                callStatus = "unknown",
                source = "telecom",
                leadId = selectedLead?.first.orEmpty(),
                leadCollection = selectedLead?.second.orEmpty(),
                notes = "Call opened in the system Phone app from Zinoo. Call status and duration are unavailable to Zinoo."
            )
            try {
                EncryptedCallQueue.enqueue(applicationContext, event)
                CallStateStore.showWrapUp(event)
                startActivity(dialIntent)
                feedback.value = "Call opened in the system Phone app. Return to Zinoo to complete wrap-up notes."
            } catch (error: Exception) {
                EncryptedCallQueue.remove(applicationContext, event.idempotencyKey)
                startActivity(dialIntent)
                feedback.value = "Call opened in the system Phone app."
            }
        } else {
            startActivity(dialIntent)
            feedback.value = "Call opened in the system Phone app."
        }
    }

    private fun createSystemDialIntent(number: String): Intent? {
        val intent = Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", number, null))
        if (!isDefaultDialer(this)) {
            val resolved = intent.resolveActivity(packageManager)
            return intent.takeIf { resolved != null && resolved.packageName != packageName }
        }

        val preferredPackages = listOf("com.google.android.dialer", "com.samsung.android.dialer", "com.android.phone", "com.android.contacts")
        val otherDialers = packageManager.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY)
            .filter { it.activityInfo?.packageName != packageName && it.activityInfo?.exported == true }
        val target = otherDialers.firstOrNull { it.activityInfo.packageName in preferredPackages }
            ?: otherDialers.firstOrNull { it.activityInfo.applicationInfo.flags and ApplicationInfo.FLAG_SYSTEM != 0 }
            ?: otherDialers.firstOrNull()
        return target?.let { intent.setPackage(it.activityInfo.packageName) }
    }

    private fun selectLeadFromIntent(intent: Intent?) {
        val uid = intent?.getStringExtra("com.druvio.app.dialer.UID")
        if (!uid.isNullOrBlank()) {
            DialerRepository.setExplicitUid(this, uid)
        }
        CallStateStore.selectLeadForNextCall(
            intent?.getStringExtra("com.druvio.app.dialer.LEAD_ID").orEmpty(),
            intent?.getStringExtra("com.druvio.app.dialer.LEAD_COLLECTION").orEmpty()
        )
    }

    companion object {
        const val ACTION_SHOW_CALL = "com.druvio.app.dialer.SHOW_CALL"
        private fun initialNumber(intent: Intent?): String {
            val uriNumber = intent?.data?.takeIf { it.scheme == "tel" }?.schemeSpecificPart
            return DialerRepository.digitsToNumber(uriNumber ?: intent?.getStringExtra("android.telecom.extra.PHONE_NUMBER").orEmpty())
        }

        fun isDefaultDialer(context: Context): Boolean = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                context.getSystemService(RoleManager::class.java)?.isRoleHeld(RoleManager.ROLE_DIALER) == true
            } else {
                context.getSystemService(TelecomManager::class.java)?.defaultDialerPackage == context.packageName
            }
        }.getOrDefault(false)
    }
}

private val dialerBlue = Color(0xFF155EEF)
private val pageBackground = Color(0xFFF6F8FC)
private val callOutcomes = listOf(
    "Connected and discussed", "No answer", "Busy", "Call rejected", "Wrong number",
    "Interested", "Not interested", "Callback requested", "Meeting scheduled", "Loan assistance required", "Other"
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DialerApp(activity: DialerActivity) {
    val activeCall by CallStateStore.activeCall.collectAsState()
    val wrapUp by CallStateStore.wrapUp.collectAsState()
    val initialNumber by activity.dialedNumber
    var selectedTab by remember { mutableStateOf("Keypad") }
    var input by remember { mutableStateOf(initialNumber) }
    LaunchedEffect(initialNumber) { if (initialNumber.isNotBlank()) input = initialNumber }
    Surface(modifier = Modifier.fillMaxSize(), color = pageBackground) {
        when {
            activeCall != null -> ActiveCallScreen(activity, activeCall!!)
            wrapUp != null -> PostCallScreen(activity, wrapUp!!) { CallStateStore.clearWrapUp() }
            else -> Scaffold(
                topBar = {
                    Text("Zinoo Dialer", modifier = Modifier.padding(start = 20.dp, top = 18.dp, bottom = 12.dp), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, color = Color(0xFF172B4D))
                },
                bottomBar = {
                    NavigationBar(containerColor = Color.White) {
                        listOf("Keypad", "Recent", "Settings").forEachIndexed { index, destination ->
                            NavigationBarItem(
                                selected = selectedTab == destination,
                                onClick = { selectedTab = destination },
                                icon = {
                                    Icon(
                                        when (index) { 0 -> Icons.Default.Call; 1 -> Icons.Default.History; else -> Icons.Default.Settings },
                                        contentDescription = destination,
                                        modifier = Modifier.size(22.dp)
                                    )
                                },
                                label = null
                            )
                        }
                    }
                },
                containerColor = pageBackground
            ) { padding ->
                Box(Modifier.padding(padding).fillMaxSize()) {
                    when (selectedTab) {
                        "Keypad" -> KeypadScreen(activity, input, { input = it })
                        "Recent" -> RecentCallsScreen(activity, onOpenActivity = { item ->
                            val uid = DialerRepository.signedInUid()
                            val event = item.toCallEvent(uid)
                            if (event != null) CallStateStore.showWrapUp(event)
                        }, onCallAgain = { number -> input = number; selectedTab = "Keypad" })
                        else -> DialerSettingsScreen(activity)
                    }
                }
            }
        }
    }
}

@Composable
private fun KeypadScreen(activity: DialerActivity, input: String, onInput: (String) -> Unit) {
    var matches by remember { mutableStateOf<List<DialerLeadMatch>>(emptyList()) }
    var crmSearchQuery by remember { mutableStateOf("") }
    var selectedMatch by remember { mutableStateOf<DialerLeadMatch?>(null) }
    var searching by remember { mutableStateOf(false) }
    var searchError by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 14.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        OutlinedTextField(
            value = input,
            onValueChange = {
                onInput(DialerRepository.digitsToNumber(it))
                selectedMatch = null
                CallStateStore.selectLeadForNextCall("", "")
            },
            modifier = Modifier.fillMaxWidth(),
            placeholder = { Text("Enter number") },
            singleLine = true,
            textStyle = MaterialTheme.typography.headlineSmall.copy(textAlign = TextAlign.Center),
            trailingIcon = { TextButton(onClick = { onInput(input.dropLast(1)) }) { Text("⌫") } }
        )
        Spacer(Modifier.height(8.dp))
        OutlinedTextField(
            value = crmSearchQuery,
            onValueChange = { crmSearchQuery = it.take(120); matches = emptyList(); selectedMatch = null },
            modifier = Modifier.fillMaxWidth(),
            placeholder = { Text("Search leads") },
            singleLine = true
        )
        IconButton(onClick = {
            scope.launch {
                searching = true; searchError = ""; matches = emptyList()
                selectedMatch = null
                val query = crmSearchQuery.trim().ifBlank { input }
                try { matches = withContext(Dispatchers.IO) { DialerRepository.findMatches(query) } }
                catch (_: Exception) { searchError = if (DialerRepository.signedInUid() == null) "Sign in to Zinoo to search your CRM leads." else "CRM search is unavailable. Check your connection and try again." }
                finally { searching = false }
            }
        }, enabled = (crmSearchQuery.isNotBlank() || input.isNotBlank()) && !searching, modifier = Modifier.align(Alignment.End).size(48.dp)) {
            Icon(Icons.Default.Search, contentDescription = "Search Zinoo CRM", tint = dialerBlue, modifier = Modifier.size(22.dp))
        }
        if (searchError.isNotBlank()) Text(searchError, color = Color(0xFFB42318), modifier = Modifier.padding(8.dp))
        matches.forEach { lead ->
            Card(Modifier.fillMaxWidth().padding(top = 8.dp).clickable {
                selectedMatch = lead
                if (DialerRepository.normalizePhone(lead.phone).isNotBlank()) onInput(DialerRepository.normalizePhone(lead.phone))
                CallStateStore.selectLeadForNextCall(lead.id, lead.collectionName)
            }, colors = CardDefaults.cardColors(containerColor = if (selectedMatch?.id == lead.id && selectedMatch?.collectionName == lead.collectionName) Color(0xFFEAF2FF) else Color.White)) {
                Column(Modifier.padding(12.dp)) {
                    Text(lead.name, fontWeight = FontWeight.SemiBold)
                    if (lead.phone.isNotBlank()) Text(lead.phone, style = MaterialTheme.typography.bodySmall, color = Color(0xFF475467))
                    Text(listOf(lead.leadType, lead.project, lead.stage).filter(String::isNotBlank).joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = Color(0xFF667085))
                    Text("Assigned to ${lead.assignedAgent.ifBlank { "Not listed" }}", style = MaterialTheme.typography.labelSmall, color = Color(0xFF667085))
                    lead.lastInteractionAtMillis?.let { Text("Last interaction ${formatDate(it)}", style = MaterialTheme.typography.labelSmall, color = Color(0xFF667085)) }
                    lead.nextFollowUpAtMillis?.let { Text("Next follow-up ${formatDate(it)}", style = MaterialTheme.typography.labelSmall, color = Color(0xFF067647)) }
                    if (lead.phone.isBlank()) Text("No phone number is saved on this record.", style = MaterialTheme.typography.labelSmall, color = Color(0xFFB54708))
                }
            }
        }
        selectedMatch?.let { Text("Selected for the next call: ${it.name}", modifier = Modifier.padding(top = 6.dp), color = Color(0xFF067647), style = MaterialTheme.typography.bodySmall) }
        if (matches.isEmpty() && !searching && (crmSearchQuery.isNotBlank() || input.isNotBlank()) && searchError.isBlank()) {
            Text("No matching Zinoo lead found. Calls can still be logged without a lead link.", modifier = Modifier.padding(vertical = 7.dp), color = Color(0xFF667085), style = MaterialTheme.typography.bodySmall)
        }
        Spacer(Modifier.height(12.dp))
        val keys = listOf(listOf("1", "2", "3"), listOf("4", "5", "6"), listOf("7", "8", "9"), listOf("*", "0", "#"))
        keys.forEach { row ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                row.forEach { key ->
                    FilledTonalButton(onClick = { onInput(input + key) }, modifier = Modifier.size(74.dp), shape = CircleShape, colors = ButtonDefaults.filledTonalButtonColors(containerColor = Color.White, contentColor = Color(0xFF172B4D))) {
                        Text(key, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Medium)
                    }
                }
            }
            Spacer(Modifier.height(8.dp))
        }
        Spacer(Modifier.height(10.dp))
        Button(onClick = { activity.placeCall(input) }, modifier = Modifier.size(72.dp), shape = CircleShape, colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF12B76A))) {
            Icon(Icons.Default.Call, contentDescription = "Call using system Phone app", tint = Color.White, modifier = Modifier.size(30.dp))
        }
        if (activity.feedback.value.isNotBlank()) Text(activity.feedback.value, color = Color(0xFFB42318), textAlign = TextAlign.Center, modifier = Modifier.padding(top = 10.dp))
        if (!activity.roleHeld.value) Button(onClick = activity::requestDefaultPhoneRole, modifier = Modifier.fillMaxWidth().padding(top = 14.dp)) { Text("Set Zinoo as default phone app") }
    }
}

@Composable
private fun ActiveCallScreen(activity: DialerActivity, call: CallSnapshot) {
    var seconds by remember { mutableStateOf(0L) }
    LaunchedEffect(call.call, call.answeredAtMillis) {
        while (true) {
            seconds = call.answeredAtMillis?.let { ((System.currentTimeMillis() - it) / 1000).coerceAtLeast(0) } ?: 0
            delay(1000)
        }
    }
    val incoming = call.state == Call.STATE_RINGING
    Column(Modifier.fillMaxSize().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        Icon(Icons.Default.PhoneInTalk, null, tint = dialerBlue, modifier = Modifier.size(54.dp))
        Spacer(Modifier.height(20.dp))
        Text(if (incoming) "Incoming call" else if (call.state == Call.STATE_DIALING || call.state == Call.STATE_CONNECTING) "Calling" else "On a call", style = MaterialTheme.typography.titleMedium, color = Color(0xFF667085))
        Text(call.number.ifBlank { "Unknown caller" }, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 6.dp))
        Text(if (call.answeredAtMillis == null) "Waiting for the other person…" else String.format(Locale.getDefault(), "%02d:%02d", seconds / 60, seconds % 60), modifier = Modifier.padding(top = 8.dp), color = Color(0xFF475467))
        Spacer(Modifier.height(40.dp))
        if (incoming) {
            Row(horizontalArrangement = Arrangement.spacedBy(30.dp)) {
                Button(onClick = { CallStateStore.reject(call.call) }, colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFD92D20)), shape = CircleShape, modifier = Modifier.size(72.dp)) { Icon(Icons.Default.CallEnd, "Reject", tint = Color.White) }
                Button(onClick = { CallStateStore.answer(call.call) }, colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF12B76A)), shape = CircleShape, modifier = Modifier.size(72.dp)) { Icon(Icons.Default.Call, "Answer", tint = Color.White) }
            }
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                ControlButton(if (call.muted) "Unmute" else "Mute", if (call.muted) Icons.Default.MicOff else Icons.Default.Mic) { CallStateStore.setMuted(!call.muted) }
                if (call.supportedAudioRoutes and android.telecom.CallAudioState.ROUTE_SPEAKER != 0) {
                    ControlButton(if (call.audioRoute == android.telecom.CallAudioState.ROUTE_SPEAKER) "Earpiece" else "Speaker", Icons.Default.Speaker) {
                        val route = if (call.audioRoute == android.telecom.CallAudioState.ROUTE_SPEAKER) android.telecom.CallAudioState.ROUTE_EARPIECE else android.telecom.CallAudioState.ROUTE_SPEAKER
                        CallStateStore.setAudioRoute(route)
                    }
                }
                if (call.holdSupported) ControlButton(if (call.state == Call.STATE_HOLDING) "Resume" else "Hold", Icons.Default.SwapCalls) { CallStateStore.toggleHold(call.call) }
            }
            Spacer(Modifier.height(34.dp))
            Button(onClick = { CallStateStore.hangUp(call.call) }, colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFD92D20)), shape = CircleShape, modifier = Modifier.size(74.dp)) { Icon(Icons.Default.CallEnd, "Hang up", tint = Color.White, modifier = Modifier.size(30.dp)) }
        }
        Text("Calls use your device's cellular calling service. Only call logs (time, duration, status) are saved; audio is never recorded.", textAlign = TextAlign.Center, color = Color(0xFF667085), style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 28.dp))
    }
}

@Composable
private fun ControlButton(label: String, icon: androidx.compose.ui.graphics.vector.ImageVector, action: () -> Unit) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        FilledTonalButton(onClick = action, modifier = Modifier.size(62.dp), shape = CircleShape) { Icon(icon, label) }
        Text(label, style = MaterialTheme.typography.labelSmall, modifier = Modifier.padding(top = 5.dp))
    }
}

@Composable
private fun PostCallScreen(activity: DialerActivity, initialEvent: CallEvent, onSaved: () -> Unit) {
    val scope = rememberCoroutineScope()
    var event by remember(initialEvent.idempotencyKey) { mutableStateOf(initialEvent) }
    var matches by remember { mutableStateOf<List<DialerLeadMatch>>(emptyList()) }
    var selectedMatch by remember { mutableStateOf<DialerLeadMatch?>(null) }
    var loading by remember { mutableStateOf(true) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    var createRequestId by remember(initialEvent.idempotencyKey) { mutableStateOf(UUID.randomUUID().toString()) }
    var outcome by remember(initialEvent.idempotencyKey) { mutableStateOf(initialEvent.outcome.ifBlank { if (event.callStatus == "connected") "Connected and discussed" else if (event.callStatus == "missed") "No answer" else "" }) }
    var notes by remember(initialEvent.idempotencyKey) { mutableStateOf(initialEvent.notes) }
    var followUp by remember(initialEvent.idempotencyKey) { mutableStateOf(initialEvent.followUpAtMillis?.let(::formatLocalDateTime).orEmpty()) }
    var followUpReason by remember(initialEvent.idempotencyKey) { mutableStateOf(initialEvent.followUpReason) }
    var showOutcome by remember { mutableStateOf(false) }
    LaunchedEffect(event.phoneNumberNormalized) {
        loading = true
        try {
            matches = withContext(Dispatchers.IO) {
                val phoneMatches = DialerRepository.findMatches(event.phoneNumberNormalized)
                if (initialEvent.leadId.isNotBlank() && phoneMatches.none { it.id == initialEvent.leadId && it.collectionName == initialEvent.leadCollection }) {
                    DialerRepository.findMatches(initialEvent.leadId) + phoneMatches
                } else phoneMatches
            }.distinctBy { it.collectionName to it.id }
            selectedMatch = matches.firstOrNull { it.id == initialEvent.leadId && it.collectionName == initialEvent.leadCollection }
        }
        catch (_: Exception) { error = "CRM matching is unavailable. You can save this call without a lead and retry the match later." }
        finally { loading = false }
    }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp)) {
        Text("Call wrap-up", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, color = Color(0xFF172B4D))
        Text("${if (event.direction == "incoming") "Incoming" else "Outgoing"} · ${event.phoneNumberNormalized}", color = Color(0xFF475467), modifier = Modifier.padding(top = 4.dp))
        Text("Call status: ${event.callStatus.replaceFirstChar { it.uppercase() }}${event.durationSeconds?.let { " · ${it / 60}m ${it % 60}s" } ?: ""}", color = Color(0xFF667085), modifier = Modifier.padding(top = 3.dp))
        Spacer(Modifier.height(16.dp))
        Text("Link to a CRM lead", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
        when {
            loading -> Text("Checking your permitted leads…", modifier = Modifier.padding(vertical = 12.dp))
            matches.isNotEmpty() -> {
                if (matches.size > 1) Text("More than one lead uses this number. Select the right lead.", color = Color(0xFF667085), style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(vertical = 5.dp))
                matches.forEach { lead ->
                    Card(Modifier.fillMaxWidth().padding(top = 7.dp).clickable {
                        selectedMatch = lead
                        event = event.copy(leadId = lead.id, leadCollection = lead.collectionName)
                    }, colors = CardDefaults.cardColors(containerColor = if (selectedMatch?.id == lead.id && selectedMatch?.collectionName == lead.collectionName) Color(0xFFEAF2FF) else Color.White)) {
                        Column(Modifier.padding(12.dp)) {
                            Text(lead.name, fontWeight = FontWeight.SemiBold)
                            if (lead.phone.isNotBlank()) Text(lead.phone, style = MaterialTheme.typography.bodySmall, color = Color(0xFF475467))
                            Text(listOf(lead.leadType, lead.project, lead.stage).filter(String::isNotBlank).joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = Color(0xFF667085))
                            if (lead.assignedAgent.isNotBlank()) Text("Assigned to ${lead.assignedAgent}", style = MaterialTheme.typography.labelSmall, color = Color(0xFF667085))
                            lead.lastInteractionAtMillis?.let { Text("Last interaction ${formatDate(it)}", style = MaterialTheme.typography.labelSmall, color = Color(0xFF667085)) }
                            lead.nextFollowUpAtMillis?.let { Text("Next follow-up ${formatDate(it)}", style = MaterialTheme.typography.labelSmall, color = Color(0xFF067647)) }
                        }
                    }
                }
                if (selectedMatch == null) TextButton(onClick = { selectedMatch = null; event = event.copy(leadId = "", leadCollection = "") }) { Text("Leave this call unlinked") }
            }
            else -> {
                Text(if (error.isNotBlank()) error else "No matching lead was found. This call will not create a contact automatically.", color = Color(0xFF667085), style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp))
                if (event.leadId.isNotBlank()) {
                    Text("The selected CRM link will be validated when this call syncs.", color = Color(0xFF475467), style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 7.dp))
                    TextButton(onClick = { selectedMatch = null; event = event.copy(leadId = "", leadCollection = "") }) { Text("Leave this call unlinked") }
                } else {
                    OutlinedTextField(value = name, onValueChange = { name = it.take(120) }, modifier = Modifier.fillMaxWidth().padding(top = 8.dp), label = { Text("Name for a new lead") }, singleLine = true)
                    OutlinedButton(onClick = {
                        scope.launch {
                            saving = true; error = ""
                            try {
                                val id = withContext(Dispatchers.IO) { DialerRepository.createUnmatchedLead(name, event.phoneNumberNormalized, createRequestId) }
                                val match = DialerLeadMatch(id, "leads", name.trim(), event.phoneNumberNormalized, "property", "", "New", "", null, null)
                                selectedMatch = match; matches = listOf(match); event = event.copy(leadId = id, leadCollection = "leads")
                            } catch (failure: Exception) { error = failure.message ?: "The lead could not be created." }
                            finally { saving = false }
                        }
                    }, enabled = name.trim().length >= 2 && !saving, modifier = Modifier.fillMaxWidth().padding(top = 6.dp)) { Text(if (saving) "Creating lead…" else "Create lead after confirmation") }
                }
            }
        }
        Spacer(Modifier.height(16.dp))
        Box {
            OutlinedButton(onClick = { showOutcome = true }, modifier = Modifier.fillMaxWidth()) { Text(outcome.ifBlank { "Choose call outcome" }) }
            DropdownMenu(expanded = showOutcome, onDismissRequest = { showOutcome = false }) {
                callOutcomes.forEach { item -> DropdownMenuItem(text = { Text(item) }, onClick = { outcome = item; showOutcome = false }) }
            }
        }
        selectedMatch?.notes?.takeIf { it.isNotEmpty() }?.let { prevNotes ->
            Spacer(Modifier.height(10.dp))
            Text("Previous CRM notes (${prevNotes.size})", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = Color(0xFF172B4D))
            Column(Modifier.fillMaxWidth().padding(top = 4.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                prevNotes.take(5).forEach { noteItem ->
                    val author = noteItem["createdByName"] as? String ?: "Agent"
                    val text = noteItem["text"] as? String ?: ""
                    val outcomeTag = noteItem["callOutcome"] as? String ?: ""
                    Card(colors = CardDefaults.cardColors(containerColor = Color(0xFFF8FAFC)), modifier = Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(8.dp)) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(author, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold, color = Color(0xFF334155))
                                if (outcomeTag.isNotBlank()) {
                                    Text(outcomeTag, style = MaterialTheme.typography.labelSmall, color = Color(0xFF155EEF))
                                }
                            }
                            if (text.isNotBlank()) {
                                Text(text, style = MaterialTheme.typography.bodySmall, color = Color(0xFF1E293B), modifier = Modifier.padding(top = 2.dp))
                            }
                        }
                    }
                }
            }
        }
        OutlinedTextField(value = notes, onValueChange = { notes = it.take(2000) }, modifier = Modifier.fillMaxWidth().padding(top = 9.dp), label = { Text("Notes") }, minLines = 3, maxLines = 5)
        OutlinedTextField(value = followUp, onValueChange = { followUp = it.take(16) }, modifier = Modifier.fillMaxWidth().padding(top = 9.dp), label = { Text("Follow-up (YYYY-MM-DD HH:MM, optional)") }, singleLine = true)
        if (followUp.isNotBlank()) OutlinedTextField(value = followUpReason, onValueChange = { followUpReason = it.take(120) }, modifier = Modifier.fillMaxWidth().padding(top = 8.dp), label = { Text("Follow-up reason") }, singleLine = true)
        if (error.isNotBlank() && matches.isNotEmpty()) Text(error, color = Color(0xFFB42318), modifier = Modifier.padding(top = 5.dp))
        Button(onClick = {
            val nextFollowUp = if (followUp.isBlank()) null else runCatching {
                LocalDateTime.parse(followUp, DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm"))
                    .atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
            }.getOrNull()
            if (followUp.isNotBlank() && nextFollowUp == null) { error = "Enter the follow-up as YYYY-MM-DD HH:MM."; return@Button }
            val currentUid = if (event.ownerUid.isNotBlank()) event.ownerUid else DialerRepository.signedInUid(activity).orEmpty()
            if (currentUid.isBlank()) { error = "Sign in to Zinoo before saving call activity."; return@Button }
            saving = true; error = ""
            val date = if (nextFollowUp == null) "" else followUp.trim().substringBefore(' ')
            val time = if (nextFollowUp == null) "" else followUp.trim().substringAfter(' ', "")
            event = event.copy(
                ownerUid = currentUid,
                outcome = outcome,
                notes = notes.trim(),
                followUpAtMillis = nextFollowUp,
                followUpDate = date,
                followUpTime = time,
                followUpReason = followUpReason.trim().ifBlank { "Callback requested from Zinoo Dialer" }
            )
            EncryptedCallQueue.enqueue(activity, event)
            activity.feedback.value = "Call details saved on this device and queued for secure sync."
            onSaved()
            saving = false
        }, enabled = !saving, modifier = Modifier.fillMaxWidth().padding(top = 12.dp)) { Text("Save call activity") }
        TextButton(onClick = onSaved, modifier = Modifier.fillMaxWidth()) { Text("Close without wrap-up") }
    }
}

@Composable
private fun RecentCallsScreen(activity: DialerActivity, onOpenActivity: (Map<String, Any?>) -> Unit, onCallAgain: (String) -> Unit) {
    var calls by remember { mutableStateOf<List<Map<String, Any?>>>(emptyList()) }
    var error by remember { mutableStateOf("") }
    var filter by remember { mutableStateOf("All") }
    var search by remember { mutableStateOf("") }
    DisposableEffect(DialerRepository.signedInUid()) {
        val unsubscribe = DialerRepository.observeHistory({ calls = it }, { error = it })
        onDispose { unsubscribe() }
    }
    Column(Modifier.fillMaxSize().padding(16.dp)) {
        OutlinedTextField(value = search, onValueChange = { search = it }, modifier = Modifier.fillMaxWidth(), label = { Text("Search calls or CRM leads") }, singleLine = true)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(vertical = 10.dp)) {
            listOf("All", "Missed", "Follow-ups").forEach { item -> FilterButton(item, filter == item) { filter = item } }
        }
        val filtered = calls.filter { call ->
            val status = call["callStatus"] as? String ?: ""
            val due = call["followUpAt"] != null
            (filter == "All" || (filter == "Missed" && status == "missed") || (filter == "Follow-ups" && due)) &&
                listOf(call["phoneNumberNormalized"], call["leadName"], call["notes"]).any { it.toString().contains(search, true) }
        }
        if (error.isNotBlank()) Text(error, color = Color(0xFFB42318))
        if (DialerRepository.signedInUid() == null) Text("Sign in to Zinoo to see call activity synced to your CRM.", color = Color(0xFF667085))
        else if (filtered.isEmpty()) Text("No call activity in this view yet. Attempts started in Zinoo appear here after sync.", color = Color(0xFF667085), modifier = Modifier.padding(top = 18.dp))
        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(filtered, key = { it["id"].toString() }) { item ->
                val durationLabel = (item["durationSeconds"] as? Number)?.toInt()?.let { "${it}s" } ?: "Duration unavailable"
                Card(colors = CardDefaults.cardColors(containerColor = Color.White), modifier = Modifier.fillMaxWidth().clickable { onOpenActivity(item) }) {
                    Column(Modifier.padding(14.dp)) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(item["leadName"] as? String ?: item["phoneNumberNormalized"] as? String ?: "Unknown caller", fontWeight = FontWeight.SemiBold)
                            Text((item["callStatus"] as? String ?: "unknown").replaceFirstChar { it.uppercase() }, color = if (item["callStatus"] == "missed") Color(0xFFD92D20) else Color(0xFF667085))
                        }
                        Text("${item["direction"] ?: "Call"} · ${formatDate(item["startedAt"])} · $durationLabel", style = MaterialTheme.typography.bodySmall, color = Color(0xFF667085))
                        (item["outcome"] as? String)?.takeIf(String::isNotBlank)?.let { Text("Outcome: $it", modifier = Modifier.padding(top = 3.dp), style = MaterialTheme.typography.bodySmall) }
                        (item["notes"] as? String)?.takeIf(String::isNotBlank)?.let { Text(it, modifier = Modifier.padding(top = 3.dp), style = MaterialTheme.typography.bodySmall, color = Color(0xFF475467)) }
                        TextButton(onClick = { onCallAgain(item["phoneNumberNormalized"] as? String ?: "") }) { Text("Call again") }
                    }
                }
            }
        }
    }
}

@Composable
private fun FilterButton(label: String, selected: Boolean, action: () -> Unit) {
    if (selected) Button(onClick = action) { Text(label) } else OutlinedButton(onClick = action) { Text(label) }
}

@Composable
private fun DialerSettingsScreen(activity: DialerActivity) {
    var showDeleteConfirm by remember { mutableStateOf(false) }
    var deleteStatus by remember { mutableStateOf("") }
    var pending by remember { mutableStateOf(EncryptedCallQueue.pendingCount(activity)) }
    val scope = rememberCoroutineScope()
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Card(colors = CardDefaults.cardColors(containerColor = Color.White)) {
            Column(Modifier.padding(16.dp)) {
                Text("Default phone app", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                Text(if (DialerActivity.isDefaultDialer(activity)) "Zinoo is the current default phone app." else "Your system Phone app is still the default. Zinoo calling controls become available after you choose it." , modifier = Modifier.padding(top = 6.dp), color = Color(0xFF475467))
                if (!DialerActivity.isDefaultDialer(activity)) Button(onClick = activity::requestDefaultPhoneRole, modifier = Modifier.fillMaxWidth().padding(top = 12.dp)) { Text("Choose Zinoo as default") }
            }
        }
        Card(colors = CardDefaults.cardColors(containerColor = Color.White)) {
            Column(Modifier.padding(16.dp)) {
                Text("Sync and privacy", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                Text("${pending} call log${if (pending == 1) "" else "s"} waiting on this device. Pending call metadata is encrypted with the Android Keystore and syncs when you are online and signed in as the same Zinoo agent.", modifier = Modifier.padding(top = 6.dp), color = Color(0xFF475467), style = MaterialTheme.typography.bodySmall)
                Text("Zinoo only saves call log metadata (time, duration, direction, status) to your CRM history. Zinoo does not record call audio or read your device call history.", modifier = Modifier.padding(top = 8.dp), color = Color(0xFF475467), style = MaterialTheme.typography.bodySmall)
                OutlinedButton(onClick = { showDeleteConfirm = true }, modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) { Text("Delete my synced call activity") }
                if (deleteStatus.isNotBlank()) Text(deleteStatus, color = Color(0xFF475467), modifier = Modifier.padding(top = 5.dp))
                if (activity.feedback.value.isNotBlank()) Text(activity.feedback.value, color = Color(0xFF475467), modifier = Modifier.padding(top = 5.dp))
            }
        }
        Card(colors = CardDefaults.cardColors(containerColor = Color(0xFFEAF2FF))) {
            Column(Modifier.padding(16.dp)) {
                Text("SIM and emergency calls", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                Text("Calls opened from Zinoo are handled by your system Phone app. Use the system Phone app directly for emergency calls.", modifier = Modifier.padding(top = 5.dp), style = MaterialTheme.typography.bodySmall, color = Color(0xFF344054))
            }
        }
    }
    if (showDeleteConfirm) AlertDialog(
        onDismissRequest = { showDeleteConfirm = false },
        title = { Text("Delete synced call history?") },
        text = { Text("This removes your synced Zinoo call activity and the encrypted calls waiting to sync from this device.") },
        confirmButton = { TextButton(onClick = {
            showDeleteConfirm = false
            scope.launch {
                deleteStatus = "Deleting…"
                try {
                    val count = withContext(Dispatchers.IO) { DialerRepository.deleteCallHistory() }
                    EncryptedCallQueue.clear(activity)
                    pending = 0
                    deleteStatus = "$count call logs deleted."
                }
                catch (_: Exception) { deleteStatus = "Call history could not be deleted. Check your connection and try again." }
                pending = EncryptedCallQueue.pendingCount(activity)
            }
        }) { Text("Delete") } },
        dismissButton = { TextButton(onClick = { showDeleteConfirm = false }) { Text("Cancel") } }
    )
}

private fun formatDate(value: Any?): String {
    val date = when (value) {
        is Timestamp -> value.toDate()
        is Date -> value
        is Number -> Date(value.toLong())
        else -> null
    } ?: return ""
    return java.text.SimpleDateFormat("dd MMM, HH:mm", Locale.getDefault()).format(date)
}

private fun Map<String, Any?>.toCallEvent(uid: String?): CallEvent? {
    if (uid.isNullOrBlank()) return null
    val idempotencyKey = this["idempotencyKey"] as? String ?: return null
    val startedAt = this["startedAt"] as? Timestamp ?: return null
    val endedAt = this["endedAt"] as? Timestamp
    val answeredAt = this["answeredAt"] as? Timestamp
    val followUpAt = this["followUpAt"] as? Timestamp
    return CallEvent(
        ownerUid = uid,
        idempotencyKey = idempotencyKey,
        phoneNumberNormalized = this["phoneNumberNormalized"] as? String ?: return null,
        direction = this["direction"] as? String ?: "outgoing",
        startedAtMillis = startedAt.toDate().time,
        endedAtMillis = endedAt?.toDate()?.time,
        answeredAtMillis = answeredAt?.toDate()?.time,
        durationSeconds = (this["durationSeconds"] as? Number)?.toInt(),
        callStatus = this["callStatus"] as? String ?: "unknown",
        source = this["source"] as? String ?: "telecom",
        leadId = this["leadId"] as? String ?: "",
        leadCollection = this["leadCollection"] as? String ?: "",
        outcome = this["outcome"] as? String ?: "",
        notes = this["notes"] as? String ?: "",
        followUpAtMillis = followUpAt?.toDate()?.time,
        followUpDate = this["followUpDate"] as? String ?: "",
        followUpTime = this["followUpTime"] as? String ?: "",
        followUpReason = this["followUpReason"] as? String ?: "Callback requested from Zinoo Dialer"
    )
}

private fun formatLocalDateTime(millis: Long): String =
    java.text.SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.getDefault()).format(Date(millis))
