# Zinoo Dialer

Zinoo Dialer extends the existing Capacitor Android app with a native Kotlin and Jetpack Compose phone interface. Call attempts launched from Zinoo open Android's system Phone app; Zinoo saves a CRM entry without recording audio or importing the device call log. Firebase remains the source of truth for agents, CRM leads, and call activity.

## Repository mapping

| Dialer data | Existing Zinoo model | Access rule used by the dialer |
|---|---|---|
| Property, flat, and office interests | `leads/{leadId}` | Creator, assigned project owner, or administrator, matching the existing CRM rules |
| Loan contacts | `financeLeads/{leadId}` | Owning finance agent (`ownerId == uid`) |
| Unmatched person explicitly added by an agent | `leads/{leadId}` | Created through a callable and assigned to the signed-in agent |
| Call activity | `callActivities/{activityId}` | Private to the calling agent; client writes are denied |
| Loan callback | `financeFollowUps/{followUpId}` and `financeAuditEvents/{eventId}` | Created in the same callable transaction as the call activity |
| Property callback | Existing `leads.followUps[]` and `nextFollowUpAt` fields | Updated only when the caller can update the lead |

The repository has no canonical contacts collection or tenant/organization identifier. The implementation therefore reuses the lead collections and applies the existing per-user ownership and lead access checks in callable functions. It does not invent a tenant ID or expose one agent's call history to another. A future organization-wide CRM permission model will need to be added to the existing profile/record authorization rules before dialer sharing is enabled.

The native app uses the existing Firebase project and native Firebase Authentication session managed by the Capacitor Firebase Authentication plugin. No privileged backend key is packaged in the APK. The callable endpoints re-check authentication, profile availability, lead access, and payload validity on the server.

## Call activity contract

`callActivities/{sha256(uid + idempotencyKey)}` contains:

| Field | Meaning |
|---|---|
| `agentId`, `agentName` | Authenticated caller and server-derived display name |
| `leadId`, `leadCollection`, `leadName` | Optional CRM link, validated and labeled by the server |
| `phoneNumberNormalized` | Normalized phone number; India is the default context |
| `direction`, `startedAt`, `endedAt`, `answeredAt`, `durationSeconds` | Call timing when Android Telecom provides it; system Phone launches may only have an attempt time |
| `callStatus` | Technical state when available; `unknown` for calls handled outside Zinoo |
| `outcome`, `notes`, `followUpAt`, `followUpDate`, `followUpTime`, `followUpReason` | Agent-entered business wrap-up |
| `matchStatus`, `source`, `idempotencyKey`, `createdAt`, `updatedAt` | Match/import state and safe retry handling |

Call outcomes remain separate from technical status. Event identity is derived from the signed-in UID and an app-generated key; raw device identifiers, IMEI, IMSI, SIM serials, and call audio are not stored. Firestore indexes support an agent's recent calls and an agent's calls for one lead. Callable functions are the only writer; the mobile and web clients read the current agent's records.

The local offline outbox is encrypted with an Android Keystore AES-GCM key in the app's no-backup directory. WorkManager retries while online and only uploads an event when the signed-in native Firebase UID matches the UID captured with that event. The event key makes callable retries idempotent.

## Android behavior and permissions

- `DialerActivity` handles `ACTION_DIAL` with and without a `tel:` URI.
- Zinoo requests `RoleManager.ROLE_DIALER` only after the user taps the default-phone-app action. The app checks the role again on resume so a later role change is reflected.
- `ZinooInCallService` presents phone-call controls when the user has selected Zinoo as the system phone app.
- Tapping Call in Zinoo opens Android's system Phone app with the number prefilled and saves a call-attempt entry to an encrypted offline queue for Firebase sync.
- When the system Phone app handles the call, Zinoo may not receive its final status or duration. The CRM entry records an unknown status and the launch time; agents can add an outcome or notes in the call history.
- Zinoo does not read or import the device call log and does not record call audio.
- No device call-log, phone-state, contacts, microphone, SMS, notification scraping, accessibility, or hidden call API permission is used by the dialer.
- Emergency calls remain subject to Android's system phone handling. Do not rely on the app to replace the system's emergency-call flow.

## Web CRM integration

- The Finance workspace has a **Dialer** view for synced calls. On web, **Open Zinoo dialer** shows a phone-sized keypad, recent-call, and settings preview; calls and default-phone changes remain Android-only. In the Android app, the button launches the native dialer.
- Lead CRM call actions open the same Zinoo dialer with that lead's phone number prefilled. Android passes the lead ID into the next call record; web opens the preview with the lead preselected and never starts a call.
- Property lead activity history shows the agent's linked dialer calls, outcome, notes, timing, and follow-up.
- Existing Finance follow-up screens receive loan callbacks created from dialer wrap-up.
- Offline calls show in the encrypted local pending count and appear in web history after successful synchronization.

## Local development

1. Install the repository's JavaScript dependencies with `npm ci` and `npm --prefix functions ci`.
2. Build the web app with `npm run build`; check callable code with `npm --prefix functions run build` and `npm --prefix functions test`.
3. Synchronize Capacitor assets with `npx cap sync android` after web changes.
4. Configure Android Studio/SDK and the repository's normal Firebase Android configuration. From PowerShell run `Push-Location android; .\gradlew.bat :app:assembleDebug; Pop-Location` (or open `android/` in Android Studio and assemble the debug variant).
5. Deploy callable functions, Firestore rules, and indexes through the project's normal reviewed Firebase release process. Do not deploy production resources from a local development check.

The debug APK, when the Android toolchain is available, is emitted under `android/app/build/outputs/apk/debug/`. A successful web or Functions build does not verify the native APK.

## Verification

Automated coverage includes callable authorization/idempotency tests, call data normalization/privacy tests, and Firestore rules tests. The existing web app and Functions build checks should also be run before integration. This repository must still be exercised on physical devices because Telecom routing, system-selected SIM behavior, incoming-call presentation, and role transitions vary by Android version and manufacturer.

### Physical-device acceptance plan

Use test accounts and non-production leads. Record the Android version, device model, carrier, and SIM arrangement for each run.

1. Install the debug build, sign in, open the dial pad, and verify Zinoo is not the default until the user chooses it. Decline the role prompt and verify CRM screens still work.
2. Accept the role; launch Zinoo from a plain dial action and a `tel:` URI. Check role state after changing the default app away and back.
3. Make an outgoing cellular call on one SIM and on each SIM of a multi-SIM device. Verify system-default selection, explicit account selection, no-SIM/no-service errors, and that no call starts without a tap.
4. Receive a call with the screen on and off. Verify answer, reject, mute, speaker, hold/resume where supported, hang-up, and duration.
5. Confirm the device's emergency-call behavior remains system controlled; do not place a live emergency call for testing. Use Android/emulator test mechanisms approved by the device lab.
6. Search by phone, name, and exact lead ID; verify multiple matches, caller authorization, and unlinked calls. Create a new lead only after the agent explicitly confirms it; repeat the same request to check idempotency and duplicate prevention.
7. Save technical call status, business outcome, notes, and a follow-up. Verify the same call appears once in native history, property timeline or Finance history, and the intended follow-up view.
8. Toggle offline before wrap-up, confirm the encrypted pending count, restore connectivity, and verify one synchronized activity. Switch accounts on the device and confirm queued events are never uploaded to the other user.
9. Verify the dialer records only calls managed by Zinoo and never reads the device call log. Calls must continue using Android's system-selected SIM.
10. Confirm a different agent cannot query, read, update, or delete another agent's call activity or link calls to unauthorized leads. Confirm no audio or persistent SIM/device identifiers are transmitted.

## Release checklist and remaining validation

- Complete physical-device acceptance across supported Android releases and single/multi-SIM hardware.
- Configure a reusable review sign-in in Firebase Authentication (for example, a test phone number with a fixed code), then provide the credentials and exact steps in Play Console **App content → Sign-in details**. Keep the account active and usable across regions through review.
- Review the collection notice, purpose, retention period, deletion process, incident handling, and user rights with Indian privacy counsel. The [DPDP Act commencement notification](https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf) stages provisions, and the [DPDP Rules notification](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf) has staged commencement; confirm the provisions effective on the intended launch date.
- Confirm Firestore rules and indexes deploy to the intended named database and validate callable options, quotas, and monitoring in a staging project.
- Confirm the final privacy notice describes call metadata captured for calls managed by Zinoo, the agent-private history model, retention, and deletion.
- Verify an Android release build, signing, minification, update path, and Play pre-launch report.

Verification in the current workspace: the Vite build, Functions TypeScript build, all 85 Functions tests, and all 6 CRM-focused tests pass. The full web test suite still has one buyer-shell navigation expectation failure in the existing working tree. Firestore rule tests could not start because the local emulator did not come up, and the native Gradle wrapper could not download Gradle because `services.gradle.org` was unreachable. The Android unit tests and physical-device behavior are therefore unverified here. This document describes the implementation and test plan, not legal advice or a Play approval guarantee.
