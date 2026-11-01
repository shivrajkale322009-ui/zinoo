# Zinoo Finance CRM

## Purpose and boundaries

The Finance CRM is an authenticated, individual-agent workflow for DSA loan enquiries. It uses separate Firestore collections from the existing property CRM `leads` collection. This version records partner referrals, updates reported by an agent, consent, and commission reconciliation; it does not submit applications to a lender or fetch live lender status or payouts.

The workspace is available from the signed-in profile's module switcher. It includes an overview, lead list and details, follow-ups, loan applications, partner records, and commission terms and reconciliation.

## Firestore target and access model

The app's `db` export in `src/firebaseConfig.js` initializes the primary database named `default` and labels it Enterprise. The separate `(default)` database is reserved for marketing data. Finance CRM operations use the primary `db` export. A live database listing could not be confirmed during implementation because the Firebase CLI credentials on this workstation have expired.

Every finance document stores an `ownerId`. The UI subscribes with an `ownerId == signed-in UID` filter; security rules independently enforce ownership. Agents cannot read, update, or create records for another UID. Finance collections have no client delete permission. There is no shared team access or reassignment in this individual-agent version.

| Collection | Purpose and access pattern |
| --- | --- |
| `financeLeads` | Customer, property, loan needs, status, and current consent state; owner-scoped by creation time. Mobile duplicate check filters by owner and normalized mobile. |
| `financeFollowUps` | Scheduled contact, outcome, completion, and next reminder; owner-scoped by follow-up time. |
| `financeApplications` | Manually recorded partner referral and reported application milestones; owner-scoped by update time. |
| `financePartners` | Agent-maintained lender/referral partner directory; owner-scoped by name. |
| `financeCommissionTerms` | Agent-entered percentage or fixed assumptions with effective dates; owner-scoped by creation time. |
| `financeCommissionRecords` | One reconciliation record per disbursed application; owner-scoped by creation time. |
| `financeConsentRecords` | Append-only grant/revocation events and notice version; owner-scoped by event time. |
| `financeAuditEvents` | Append-only workflow action history; owner-scoped by creation time. |

`firestore.rules` contains document validators, UID ownership checks, status and consent transition checks, and transaction-linked checks for referrals and consent events. `firestore.indexes.json` contains the owner-plus-sort composites and the owner-plus-normalized-mobile duplicate lookup index. Firestore single-field indexes support the remaining direct owner-scoped lookups.

## Consent and referral workflow

An agent can record a lead without referral consent. Before creating a partner application, the agent must record that the customer agreed to the displayed finance-referral notice. Grant and revocation operations atomically update the lead and append a consent event. A referral is only allowed for an owned lead with the current consent notice and an active partner owned by the same agent. Application, approval, and disbursal milestones are recorded against the application, not typed directly into the lead status field.

The notice version is `finance-referral-v1`. Update the notice version and consent capture flow together if the disclosure changes. These records document the agent's capture in the product; they do not themselves establish regulatory or legal sufficiency.

## Status and commission behavior

Follow-ups are bucketed as Today, Overdue, Upcoming, and Completed. Application status changes follow an explicit transition map. A disbursal requires a partner-confirmed positive amount. The system calculates an estimate only when a matching, effective partner term exists; otherwise it leaves the estimate blank. Estimates are not earnings. Confirmed and paid totals use reconciled amounts only, and paid records require a date and payment reference. No partner integration or default payout rate is assumed.

## Local verification and deployment

Run the application checks with `npm test`, `npm run test:rules`, and `npm run build`. The Firestore rules tests need the Firestore emulator at `127.0.0.1:8080`; `firebase.json` configures this port. A local emulator run does not deploy rules or indexes.

Before deployment, review the Finance rules together with the repository's existing rules and confirm the intended Firebase project/database. Deploy only after Firebase CLI authentication is restored and the emulator checks pass. Typical deployment commands are `firebase deploy --only firestore:rules` and `firebase deploy --only firestore:indexes` from the intended project checkout.

Security rules are an implementation prototype and require review against the production project's roles and operational requirements before broad rollout.
