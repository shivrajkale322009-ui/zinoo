# Zinoo Privacy Policy

**Version:** 0.1.0-draft  
**Effective Date:** TODO — not effective until approved  
**Last Updated:** 23 October 2026
**Owner / Proposed Data Fiduciary:** Shivraj Kale (Individual), India  
**Contact:** shivrajkale322009@gmail.com

## Purpose

This Policy explains how Zinoo proposes to handle personal data in its real-estate marketplace application. It describes the known pre-launch design and does not claim compliance or a live processing practice.

## Scope

It applies to users of the Zinoo mobile application and related support interactions. A future website may require additional disclosures.

## Contents

1. Definitions
2. Information collected
3. How information is used
4. Sharing and providers
5. Storage, transfers, security, and retention
6. Children
7. Rights and deletion
8. Changes, law, and contact

## 1. Definitions

“Zinoo,” “we,” “us,” and “our” refer to Shivraj Kale operating the Zinoo service, subject to the identity TODO below. “User” means a person who accesses Zinoo. “Buyer” includes a user seeking property. “Seller” includes a property owner, developer, broker, or other listing/contact recipient, as applicable. “Personal data” means information relating to an identifiable individual. “Processing” includes collecting, using, storing, sharing, or deleting personal data.

> **TODO — Operating identity:** Confirm the legal/trading name, complete postal address, and whether Shivraj Kale or a future entity will be the data fiduciary. Update every document and store listing before launch.

## 2. Information We Collect

### Information you provide

- Phone number and OTP-related authentication records;
- name and optional profile photo;
- manual location searches;
- saved properties, inquiries, expressions of interest, site-visit or booking requests;
- reviews, ratings, and support or deletion communications.

Zinoo does not offer email, Google, or Apple login in the described MVP.

### Information generated through use

Zinoo may store search history, viewed and saved properties, property inquiries, booking requests, cashback history, reviews, and ratings.

When an agent taps Call in Zinoo Dialer, Zinoo opens the Android system Phone app and saves a call-attempt entry with the number, direction, launch time, linked lead, and any outcome, notes, or follow-up the agent adds. This entry records the launch, not proof the call was placed or answered. Android may not share final call status or duration with Zinoo. Zinoo does not record call audio or read/import the device call log. Entries are available to the agent who created them and can be deleted through Dialer settings.

### Information collected automatically

The configured services may collect device model, operating system, app version, usage events, crash reports, diagnostics, and IP address where required to operate, secure, or deliver the service. Firebase Analytics and Firebase Crashlytics are planned/used as stated in the project facts.

> **TODO — Data map:** Verify exact Firebase event names, identifiers, advertising settings, Crashlytics logs, IP handling, authentication metadata, storage locations, and whether analytics is enabled before consent or login.

### Location information

GPS permission is optional. If granted, Zinoo may use device location to support nearby results and recommendations. Users may deny or revoke permission and use manual search instead. Zinoo should not collect background or precise location unless separately documented and justified.

## 3. How We Use Information

Subject to the final lawful-basis and consent design, Zinoo may use information to:

- authenticate users and maintain accounts;
- provide search, favourites, inquiry, site-visit, booking-request, cashback, review, and support features;
- save call-attempt entries launched from Zinoo in the agent's CRM history and support lead follow-up;
- show recommendations based on search history, favourites, activity, and location when permission is granted;
- transmit a user-initiated inquiry to the relevant seller;
- maintain reliability, diagnose crashes, measure usage, prevent abuse, and secure the service;
- respond to rights requests and meet legal obligations.

Recommendations improve discovery and are not intended to make legal, lending, employment, insurance, or other decisions producing legal or similarly significant effects.

> **TODO — Notice and consent:** Map each purpose to a lawful basis under applicable law; design clear notices, affirmative consent and withdrawal where required, including separate treatment for optional location, analytics/advertising, and children.

## 4. Information Sharing and Service Providers

### User-directed sharing with sellers

Zinoo does **not** automatically share buyer information with sellers. When a user deliberately selects actions such as **Contact Seller**, **Express Interest**, **Book Site Visit**, or **Submit Inquiry**, Zinoo may disclose the information needed for that request to the relevant seller or contact recipient.

Before submission, the interface should identify the recipient and fields to be shared. The recipient may then contact the user and may process the data under its own notice.

> **TODO — Shared fields:** Confirm whether name, phone number, property, message, preferred time, location, or other fields are disclosed for each action.

### Technology providers

Depending on configuration, Zinoo uses or plans to use:

- **Firebase Authentication** for phone/OTP authentication;
- **Firebase Firestore** for application data;
- **Firebase Storage** for files such as profile or listing images;
- **Firebase Analytics** for usage measurement;
- **Firebase Crashlytics** for crash diagnostics;
- **Google Maps Platform** for maps, places, geocoding, or location functions;
- **WhatsApp integration** when a user chooses a WhatsApp interaction;
- **Meta Pixel / Facebook Analytics** for measurement or advertising-related analytics, if actually enabled.

These providers may receive identifiers, device/network information, events, content, or location depending on configuration. Their own terms and notices may apply.

> **TODO — Provider audit:** Confirm the contracting party, product configuration, processor/controller role, retention, sub-processors, privacy links, consent requirements, Meta SDK/pixel status, and WhatsApp data flow. Remove any provider not actually used.

Zinoo may also disclose information when reasonably necessary to comply with applicable law, respond to lawful process, protect users or the service, investigate abuse, or support a business reorganisation, with appropriate safeguards and notice where required. Zinoo does not state that it sells personal data.

## 5. Storage, Transfers, Security, and Retention

### International transfers

Firebase, Google, Meta, WhatsApp, or their sub-processors may process information outside India, depending on service configuration.

> **TODO — Transfers:** Confirm processing countries, contractual safeguards, any government restrictions, and the disclosure required under the DPDP Act and Rules as commenced.

### Security

Zinoo intends to use safeguards appropriate to risk, such as secure authentication, access controls, Firebase security features, transport or storage encryption where supported and appropriately configured, logging, and restricted administrative access. No system is completely secure, and these statements must be verified against the production architecture.

### Retention

Zinoo intends to retain information only as long as needed for the stated purposes, account operation, dispute handling, security, or legal obligations, then delete or anonymise it where appropriate.

An agent can delete their synced dialer call history from Dialer settings.

> **TODO — Launch blocker:** Approve a category-by-category retention schedule, inactivity standard, backup deletion cycle, legal holds, and processor deletion settings. Until then, no specific retention promise can be made.

## 6. Children’s Privacy

The current product facts say people under 18 are allowed. Under India’s DPDP framework, a person under 18 is a child, and processing children’s data may require verifiable parental consent and other protections. Zinoo has not yet documented age assurance or parental consent and should not represent the current design as compliant.

> **TODO — Launch blocker:** Choose either (a) an 18+ service with proportionate age assurance, or (b) a child-accessible service with verified parental consent and controls addressing tracking, behavioural monitoring, targeted advertising, withdrawal, and best-interests requirements. Obtain specialist review before launch.

## 7. User Rights and Account Deletion

Subject to applicable law and verification, users may be entitled to request information about processing, access relevant information, correct or update data, erase data, withdraw consent, nominate another person, and raise a grievance. Withdrawing consent does not necessarily affect earlier lawful processing and may make some features unavailable.

Requests may currently be emailed to **shivrajkale322009@gmail.com**. Account deletion is described in the [Data Deletion Policy](data-deletion-policy.md). Zinoo may request proportionate information to authenticate the requester and must avoid collecting unnecessary identity documents.

> **TODO — Rights operations:** Define request forms, authentication, response deadlines, appeals/escalation, consent withdrawal in-app, authorised representatives/nominees, and the public Google Play deletion URL.

## 8. Changes, Governing Law, Contact, and Final Notice

Material changes will be communicated through an appropriate channel and, where required, advance notice or renewed consent. Versions are managed under [VERSIONING.md](VERSIONING.md).

This Policy is intended to be governed by Indian law, without limiting mandatory rights available under applicable law.

Questions or privacy requests: **shivrajkale322009@gmail.com**

> **TODO — Contact:** Add the legal identity, postal address, grievance contact/title, and jurisdiction-specific regulator/complaint information after counsel review.

This draft is informational and not yet an effective privacy notice.

## Related Documents

[Terms](terms-and-conditions.md) · [Data Deletion Policy](data-deletion-policy.md) · [Cookie Policy](cookie-policy.md)

## Future Review Notes

Review before every SDK, permission, advertising, payment, minor-access, seller-sharing, website, or international expansion change.

