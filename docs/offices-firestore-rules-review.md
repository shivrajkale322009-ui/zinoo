# Offices Firestore data and rule review

## Scope

- Target project: `druvio`.
- Target database: `default`, selected by the user for this feature. The app labels this as its primary marketplace database in `src/firebaseConfig.js`.
- Collection: `offices/{officeId}`. Firestore generates each document ID.
- Read path: the admin Offices page runs one Enterprise pipeline over the `offices` collection when opened.
- Write path: the admin Offices page creates, edits, activates, or deactivates office records through the modular Web SDK.
- Authorization: the existing `admin()` rule helper checks the signed-in user's trusted `users/{uid}` profile.

## Office document

| Field | Type | Requirement |
| --- | --- | --- |
| `latitude` | number | Required; from -90 through 90 |
| `longitude` | number | Required; from -180 through 180 |
| `address` | string | Optional; at most 500 characters |
| `createdAt` | timestamp | Required; must equal Firestore `request.time` |
| `createdBy` | string | Required; must equal the authenticated admin UID |
| `isActive` | boolean | Required on new records; inactive offices remain in the admin list but do not appear on the buyer map. Legacy records without this field are treated as active. |
| `updatedAt` | timestamp | Required on updates; must equal Firestore `request.time` |
| `updatedBy` | string | Required on updates; must equal the authenticated admin UID |

No office name or property fields are stored. Admins can update coordinates, address, and active status. Office records are never deleted from the client; deactivation retains the source record and removes its public projection.

## Buyer-map projection

The buyer map reads `publicOfficeLocations/{officeId}`, a separate projection
that contains only `latitude`, `longitude`, and an optional public `address`.
It never reads the admin `offices` documents, which contain the administrator's
`createdBy` UID. Projection IDs match their source office IDs. Office creation
writes both records in one batch; opening the admin Offices page also syncs any
existing office records into the projection. Projection create/update rules
require an administrator and verify with `getAfter()` that the public fields
match the corresponding source office. Public users can read this sanitized
collection. Admin projection deletion is allowed only in the same operation as
source-office deactivation. The buyer map uses a real-time listener so new,
edited, and deactivated office locations appear correctly without a page reload.

## Static adversarial review

| Attempt | Expected result from current rules |
| --- | --- |
| Unauthenticated list or read | Denied by `admin()` |
| Signed-in non-admin read or create | Denied by `admin()` |
| Admin creates out-of-range or non-numeric coordinates | Denied by `validOfficeLocation()` |
| Admin writes an extra field or an oversized address | Denied by strict field and size checks |
| Admin forges `createdBy` or supplies a client timestamp | Denied by UID equality and `request.time` checks |
| Non-admin edits or changes office status | Denied by the admin role gate |
| Admin changes immutable creator or creation timestamp | Denied by the update validator |
| Admin edits coordinates without matching the public projection | Denied by the paired source/projection check |
| Admin deactivates without removing the public marker | Public projection no longer matches an active source and is denied |
| Any user deletes an office source record | Denied; source office deletion remains disabled |
| Admin runs the page's unfiltered collection read | Allowed; all documents in this collection are admin-only |
| Unauthenticated buyer reads office `createdBy` UID | Denied; only the sanitized projection is public |
| Admin writes a public office point without a matching office record | Denied; projection rules compare against `getAfter()` source data |
| Non-admin writes or changes a public office projection | Denied; create/update require `admin()` and source match |

The Firestore rules test suite now runs against the Firebase Emulator using a demo project and loads the repository's `firestore.rules` directly. It verifies admin-only creation and edits, creator/timestamp immutability, matched public projection updates, deactivation projection removal, reactivation, and rejection of mismatched projection data. The latest run passed 13/13 tests. Firebase CLI reports that the emulator cannot load the repository's multiple named-database configuration; therefore this verifies the rules logic in the test database, not production database wiring. No rules or indexes were deployed.
