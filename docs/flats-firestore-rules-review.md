# Flats Firestore Security Review

This is a review record for the Flats feature rules. The app targets the primary Firestore database named `default`; the WhatsApp marketing data in `(default)` is separate. The rules and indexes are local changes and have not been deployed.

## Data model

Collection: `flatListings/{listingId}`.

- `propertyType`: required string fixed to `flat`.
- `transactionType`: required string fixed to `buy`.
- `listingCategory`: required enum `resale` or `new_project`.
- `title`: required string, 5–120 characters.
- `description`: required string, at most 4,000 characters.
- `price`: required positive number, at most ₹100 billion; currency is INR by feature definition.
- `specifications`: required map with BHK, carpet area in canonical square feet, display unit, furnishing, bathroom/balcony counts, parking, and possession status. Optional built-up area, floor, and total floors are range checked.
- `location`: required map with address, locality and normalized query keys, city, and state. Latitude and longitude are optional as a pair and range checked.
- `categoryDetails`: required map. Resale permits optional property age; new-project requires project and developer names and permits an expected-completion date.
- `amenities`: optional-use list, maximum eight items from the fixed supported amenity set.
- `images`: 1–12 maps containing only an HTTPS Firebase Storage URL and a path scoped to this listing ID.
- `ownerId`: approved seller UID; immutable after creation.
- `createdBy`: authenticated creator UID; immutable after creation.
- `status`: `draft`, `pending`, `approved`, `active`, `inactive`, `sold`, or `rejected`.
- `createdAt` and `updatedAt`: required Firestore timestamps. Creation timestamps must equal `request.time`; updates must use the server request time.
- Optional review metadata: bounded `reviewNote`, `reviewedBy` UID, and `reviewedAt` timestamp. An active listing cannot retain a review note.

Nested maps keep the schema easy to inspect while reducing rule-expression work. The client flattens these fields for forms and cards; Firestore stores the nested representation.

## Access and validation

- Unauthenticated buyers can read only documents whose type is `flat`, transaction is `buy`, and status is `active`. The public query includes all three predicates.
- Owners and admins can read private listing states. Seller queries include the authenticated owner UID; admin queries can filter by owner and status.
- An approved seller can create only a pending listing owned by that seller. Admins may create for an approved seller.
- Sellers can edit their own draft, pending, rejected, or inactive listing and must return it to pending review. They cannot publish, transfer ownership, change the creator or creation time, or edit review metadata.
- Admins can review and publish. Create validation checks the full nested schema. Update validation keeps identity and creation fields fixed and validates any changed nested section; unchanged sections remain identical to a document that was previously validated.
- Both validators reject fields outside the schema. Numeric, text, list, image URL/path, and coordinate bounds are enforced. The expected-completion date rule checks `YYYY-MM-DD` format; the client also rejects impossible calendar dates.
- Seller/admin authority comes from the Firestore user profile. A user cannot alter their own role or permissions through the self-profile update rule.
- Storage accepts JPG, PNG, or WebP files up to 10 MiB. Uploads are private until the related flat purchase listing is active; rules do not permit object updates.
- Lead and visit records carry `flatListingId`, `projectId`, `projectOwnerId`, category, transaction type, and `source: flat-listing`. The buyer flow reuses an existing lead for the same buyer phone rather than creating another lead for each flat.

## Query and index paths

The Enterprise Firestore pipeline reads from `flatListings` only. Every query fixes `propertyType=flat` and `transactionType=buy`; public discovery additionally fixes `status=active`. Filters use category, nested city/locality keys, nested BHK/furnishing/possession values, price, and canonical carpet area. Pages are bounded to 12 results plus one lookahead row. Composite indexes for the base, seller/admin, common facet, and sort paths are in `firestore.indexes.json`; deploy those indexes to the `default` database before production traffic.

## Adversarial checks

The rules test suite covers public active-only reads, rental exclusion, seller resale/new-project creation, unsupported property types, malformed amenities, duplicate create attempts, owner changes, seller publish attempts, valid seller edits, admin-on-behalf creation, admin publication, invalid price updates, and review-note removal before public publication. Existing project and public-projection rule tests also run in the same suite.

The suite was run with Firebase Emulator Suite against a demo project and loads `firestore.rules` from the test harness. Firebase CLI warns that its emulator does not load the repository's multi-database config; it cannot emulate the named `default` and `(default)` databases together. Rules use the dynamic database path for Firestore access. Storage authorization was reviewed statically but does not have an emulator test in this suite.

## Remaining review points

- Active listing documents expose `ownerId` because buyer enquiry records need the seller reference; they contain no seller phone or email. Review-note text is blocked while status is active.
- The emulator exercises Firestore rules against its supported test database; it does not prove that deployed indexes, named-database configuration, or Storage metadata match production. Review those deployments before broad release.
- No data migration is needed because flats use a separate collection and existing plot `projects` are untouched.
