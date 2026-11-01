# Zinoo Performance Audit — Phase 1

**Audit date:** 2026-10-21  
**Scope:** Read-only review of the current working tree in C:/Users/shivr/Downloads/Druvio. Findings describe the checkout as it existed at audit start, including its existing local changes. No production Firebase data or resources were accessed.

## A. Audit status

**Partially complete.** The source, rules, current workflows, deployment configuration, existing tests, and safe local Functions validation were reviewed. The web production build could not load Vite's config in this sandbox, the Firestore emulator was unavailable, Android build tools were not run against the already populated Android build state, and no live browser or production telemetry was available. Those limitations prevent a verified current web bundle, emulator rules result, Android build result, and runtime performance baseline.

### Repository state at audit start

- Branch: main, tracking origin/main.
- 104 tracked files were already modified and 62 items were already untracked. No staged changes were observed.
- The pre-existing changes include source, tests, Firebase rules/configuration, dependency manifests, and Android build state. They were preserved and treated as user work; this audit does not attribute them to a baseline commit.
- No environment files, customer CSV contents, credentials, or secret values were inspected or reproduced.
- After validation, the same pre-existing changes remained. The only intended workspace addition is this report.

## Executive summary

Two P1 access-control concerns need Phase 2 validation and remediation before expanding data access or changing query behavior:

1. Any signed-in user can read complete raw project documents whose status is active. The buyer data loader subscribes to that raw collection even though the buyer UI is supplied from the sanitized public projection. The projection intentionally omits fields such as ownership, internal review data, and raw document lists.
2. Any signed-in user can read project media and project documents across uploader paths, including files stored under draft paths. The media rule comment says drafts stay private, but the rule grants reads to every authenticated user.

The most supported scale risks are unbounded live project/office feeds, an unbounded admin lead subscription, and the flats map fetching every active flat listing page into one in-memory array. Dialer lookup also stops after fixed per-query limits. The home screen references three large PNG banners without lazy loading; those local files total 5,147,786 bytes.

Validation is mixed: Functions tests and TypeScript compilation passed; the web test suite passed 236 of 238 tests. One failed test corresponds to the Saved screen being omitted from the desktop header condition. The other is a source-regex assertion that does not allow the current map effect's additional propertyType dependency. The Vite build did not reach application compilation because esbuild could not traverse a parent directory in this execution sandbox.

No production latency, traffic, Firestore read cost, document counts, or browser Core Web Vitals are inferred.

## Verified architecture overview

| Area | Observed implementation |
|---|---|
| Web client | React 18 with Vite 5. The root app uses React state and effects, custom pathname/history handling, and lazy imports for buyer, seller, finance, admin, login, and notification screens. Buyer map, flats, details, support, and other destinations are also loaded lazily. No Redux-style global state package or react-router dependency is declared. |
| PWA | Firebase Hosting serves dist. The manifest declares an installable standalone app. The production service worker is registered only in non-native browsers. It pre-caches index.html, manifest.json, the Zinoo logo, and the home hero; it maintains a bounded 60-entry image cache. It does not explicitly cache hashed JavaScript or CSS bundles. Offline startup across a fresh install was not tested. |
| Android | Capacitor 6 Android shell with Firebase Authentication, messaging, app update, share, keyboard, and status bar integrations. The tree also contains custom dialer and WhatsApp launcher plugins and notification services. Static Gradle settings show Gradle 8.11.1, AGP 8.10.1, compile/target SDK 36, and JDK 21 available. Android compilation and dependency resolution were not run. |
| Authentication and roles | Firebase Auth supports phone and Google flows. The app loads users/{uid} profiles and derives buyer, seller, finance, and admin permissions. Firestore self-updates are restricted to account/profile fields; role and permission fields are outside the self-update allowlist. Sensitive callable handlers commonly verify the signed-in profile server-side. |
| Firestore | Functions use the named default database for marketplace records and the separate (default) database for WhatsApp templates, campaigns, recipients, and conversations. Internal projects and sanitized publicProjects/publicLocations/publicOfficeLocations projections coexist. Other domains include flatListings, leads, visits, cashbacks, notifications, finance CRM records, callActivities, and admin records. |
| Maps and discovery | Google Maps JavaScript is loaded through the maps helper. Map markers and collision clusters are created client-side. The normal buyer map receives the full publicProjects array and disables MapScreen's bounds-loading helper, so map movement does not fetch a server-side viewport page. Flats use a separate paginated Firestore pipeline. |
| CRM, calls, and WhatsApp | The admin lead directory and campaign builder receive the shared leads array. A custom Capacitor dialer plugin records call events through callable Functions; lead detail subscribes to at most 50 callActivities. WhatsApp campaign and inbox data live in the separate marketing database; the scheduled sender selects up to four campaigns per minute and processes up to 25 pending recipients per campaign run. |
| Functions and AI | Firebase Functions v2 exports callable, HTTP, scheduled, and Firestore-triggered handlers. JavaScript Functions coexist with a TypeScript Genkit business analyst using Vertex AI. Other integrations include FCM, Google Maps/Routes, WhatsApp Cloud API, and Meta tracking/CAPI. AI callables return a completed response; no token-streaming path was found. |
| Media and SEO | Project and flat media live in Firebase Storage. The seller editor accepts images up to 10 MiB and videos/documents up to 50 MiB; the reviewed upload paths upload the selected file directly, with no resizing or video transcoding workflow found. Firebase Hosting rewrites public project, plot, sitemap, and catch-all routes to publicProjectSeo, which renders crawlable HTML and sitemap XML. |
| Build/deploy | Root scripts configure Vite build, Node test runs, Firebase deploy targets, and Android sync/build. GitHub Actions defines Hosting PR previews and deploy-on-merge workflows using npm ci and npm run build. No lint script is configured in the root package. |

### Index inventory

The checked-in default-database index file contains 36 composite indexes: 14 for flatListings, 3 for publicProjects, and indexes for CRM, finance, notifications, feeds, campaigns, recipients, and calls. The marketing index file contains no composite indexes and one field override. No missing index is confirmed from static review; index deployment state and production query errors were not available.

## B. Prioritized findings

### SEC-01 — P1 — Security / raw project data

**Summary:** Signed-in buyers can read full active documents from projects, while the application also has a sanitized public projection.

**Evidence:** firestore.rules:406-408 permits reads whenever status is active for any signed-in user. src/App.jsx:674-676 builds a buyer query over projects filtered only by active status. The resulting records are mapped into app data. The rendered buyer screen is separately supplied publicProjects at src/App.jsx:965. The public projection uses an allowlist, and functions/publicProjectProjection.test.js:12-22 asserts that ownerId, sellerUid, whatsappNumber, reviewedBy, and documents are omitted.

**Confirmed:** The access rule and client query exist. The public projection deliberately excludes those raw fields. The active source collection query has no limit.

**Impact and uncertainty:** Any authenticated account can query active raw project documents and see every field in those documents, not only the public projection. The actual contents of production documents were not inspected, so exposure of a particular customer or internal value is not asserted. The buyer query makes this path reachable from the shipped client. The Firestore rules emulator suite was not run.

**Next step and dependencies:** Before changing rules, confirm no buyer workflow requires raw projects. Move all buyer reads to publicProjects, then constrain raw project reads to owner/admin and required server workflows. Deploy client and rules in a compatible order.

**Required regression tests:** In the Firestore emulator, test an unrelated signed-in buyer reading an active raw project document and querying active projects; verify both are denied. Verify the same buyer can read only active public projections, while the owner and admin retain their required raw-project access.

**Acceptance criteria:** Unrelated buyers cannot read any raw project fields or enumerate raw active projects. Public discovery continues to work from the active sanitized projection. Seller/admin workflows and callable operations retain their intended access.

**Rollback considerations:** Keep the previous rules snapshot and a compatible client release ready. If permission errors appear after tightening, roll back the client/rules pair together; reverting only the rules reopens the exposure.

### SEC-02 — P1 — Security / Storage project media and documents

**Summary:** Project document and media read rules grant access to every signed-in user, including draft paths.

**Evidence:** storage.rules:49-56 allows any authenticated user to read project-documents under any uploader ID. storage.rules:61-68 allows reads when request.auth is non-null or when the project is public. SellerDashboard.jsx:464 uploads documents beneath project-documents/{uploader}/drafts; SellerDashboard.jsx:520 uploads draft media beneath project-media/{uid}/drafts. The rule comment at storage.rules:59-60 says draft uploads stay private. By comparison, flat-listings reads are scoped to uploader, admin, or an active listing at storage.rules:74-79.

**Confirmed:** Draft project documents/media use these paths and the rules allow reads to any signed-in user. Upload size/type limits exist, but they do not narrow read authorization.

**Impact and uncertainty:** A signed-in account may read or list another uploader's project files if it can address the object path. Project documents can contain sensitive property records. Production object contents and paths were not accessed. Upload code also obtains download URLs, so any migration must consider existing persisted URLs as well as rules.

**Next step and dependencies:** Define the intended access matrix for uploader, owning seller, admin, and unauthenticated/public buyers. Restrict draft reads to the owner/admin and allow public access only through a verified active projection. Add Storage emulator tests before deploying. Review existing stored download URLs and revoke/rotate any that must no longer grant access.

**Required regression tests:** Storage rules tests for unauthenticated user, unrelated authenticated user, uploader, owning seller, admin, draft object, and published active object. Include both object read and list behavior. Verify flat listing public/owner behavior remains intact.

**Acceptance criteria:** Unrelated users cannot read or list draft files. Owners/admins retain required editor access. Buyers can retrieve only media intentionally published for active projects. Existing project editing and deletion flows pass.

**Rollback considerations:** Deploy only after the emulator matrix passes. Keep a rules rollback ready, but treat reopening draft access as a security exception requiring an explicit decision. Media migration must preserve active public images and videos.

### DB-01 — P2 — Database / unbounded live collections

**Summary:** Several screens subscribe to full collections without server limits or cursor pagination.

**Evidence:** src/App.jsx:567-596 attaches live listeners to every matching publicProjects record and every publicOfficeLocations record without a limit. src/App.jsx:662 returns the complete leads collection for admin mode. Those snapshots are mapped into in-memory arrays at src/App.jsx:725 onward. The listener cleanup is present; the issue is collection scope, not a confirmed listener leak.

**Confirmed:** These feeds are unbounded. The buyer map receives the publicProjects array, and admin screens receive the shared leads array. App listener cleanup and deferred startup of non-project listeners are present.

**Impact and uncertainty:** Initial reads, update payloads, localStorage cache size, filtering/sorting work, and map marker work grow with collection size. Production counts, update frequency, and user impact are unknown. No production read-cost estimate is made.

**Next step and dependencies:** Keep public projections. Introduce cursor-based pages or bounded viewport/service queries for growing lists. For admin CRM, use server-side filtering/pagination and separate aggregate counts from row loading. Add any required composite indexes before client rollout. Preserve import deduplication and live updates.

**Required regression tests:** Seed more records than one page; verify next/previous behavior, no duplicate or omitted records during stable pagination, filter/sort accuracy, listener unsubscribe on role/view change, and accurate totals/import deduplication.

**Acceptance criteria:** Each list request has a documented maximum page size and stable cursor. Buyer startup does not fetch all public documents solely to render the first viewport. Admin lead rows are paged while totals remain correct.

**Rollback considerations:** Use backward-compatible callable/query responses during rollout. Retain existing indexes while old and new query paths coexist. Revert client and service code together if lead totals, ownership filters, or campaign audience selection diverge.

### MAP-01 — P2 — Maps / flats map reads the complete active inventory

**Summary:** Selecting flats on the buyer map fetches every active flat listing page serially and retains all rows in memory.

**Evidence:** src/components/BuyerApp.jsx:188-199 loops loadFlatListingPage with pageSize 36 until no more pages remain. src/services/flatListingService.js:73-80 uses offset pagination, allows offsets up to 50,000, and requests pageSize + 1. The browse screen separately loads one page and exposes Show more at BuyerFlatsScreen.jsx:100-130.

**Confirmed:** The normal map workflow performs all-page loading; the browse screen itself is paged. The pipeline query filters public active purchase flats. No viewport query or maximum map result count is applied.

**Impact and uncertainty:** Map entry latency and Firestore reads grow with all active listings; large inventories also increase memory and client marker work. Actual inventory size and current latency were not measured. Offset cost and page-boundary drift become more relevant as users move deeper into the result set or new records arrive.

**Next step and dependencies:** Design a viewport or geographically partitioned query with a small overlap buffer and cursor pagination. Keep current browse filters/sorts and detail lookup semantics. Deploy indexes before enabling the new query.

**Required regression tests:** Test dense and sparse viewport bounds, boundary-crossing listings, filters, sorting, repeated panning, changed inventory between pages, and cancellation of stale requests.

**Acceptance criteria:** Opening the map reads only the bounded first viewport page; panning loads a bounded page for the new region; duplicate/missing markers do not occur across page boundaries. The flats browse screen still returns at most 36 rows per request.

**Rollback considerations:** Retain the existing browse-page service and behind a temporary feature switch keep the old map path available for rollback. Revert only the map loader if viewport coverage is incomplete.

### CRM-01 — P2 — CRM / dialer search has fixed scan caps

**Summary:** Name/ID search and phone search inspect only bounded subsets and have no continuation path.

**Evidence:** functions/dialerCalls.js:108-145 uses limit(500) for text searches and limit(100) for each phone-field variant query, then filters and caps returned matches at 40.

**Confirmed:** The query limits are enforced in code. Exact document-ID lookups are performed first. Access is filtered by lead ownership/admin status after the query.

**Impact and uncertainty:** A match outside the first 500 records or beyond a 100-result field query may not be offered to the dialer. The actual rate of duplicates, lead counts, and search misses is unknown.

**Next step and dependencies:** Replace substring scanning with indexed normalized fields/search tokens or a cursor-based server search. Keep the existing per-record access check and safeLead field allowlist.

**Required regression tests:** Seed more than 500 leads with the only name match after the current query boundary; create more than 100 records sharing a phone variant; verify complete or explicitly paginated results and that inaccessible leads never appear.

**Acceptance criteria:** Results are complete within an explicit page contract, or the UI clearly indicates and can continue a truncated search. Ownership behavior remains identical.

**Rollback considerations:** Preserve the existing callable contract or version the response. If the indexed search is incomplete, fall back to the current callable without weakening access checks.

### CRM-02 — P2 — WhatsApp / campaign audience reads before enforcing its cap

**Summary:** Campaign creation may read the whole selected lead query before applying the 2,000-recipient limit; custom audiences fetch up to 2,000 documents concurrently.

**Evidence:** functions/index.js:580-618 configures a 120-second callable. For all/project/single-stage audiences, createWhatsAppCampaign calls leadQuery.get() without a limit. For multiple stages it reads the query then filters in memory. The 2,000 eligible-recipient check occurs after the read. Custom audiences use Promise.all for up to 2,000 individual document gets. The scheduled sender itself is bounded to four campaigns and 25 recipients per campaign per run at functions/index.js:752-782.

**Confirmed:** The 2,000 cap exists, but the general query is uncapped before checking it. The worker is separately bounded and sends sequentially.

**Impact and uncertainty:** Large lead collections can increase campaign setup reads, memory, and timeout risk. No campaign sizes or runtime measurements are available. No actual sending was initiated in this audit.

**Next step and dependencies:** Apply eligibility and audience constraints server-side, reject oversized audiences before loading all rows, and consider chunked custom-ID reads. Preserve opt-in validation, batch sizes, campaign state transitions, and Meta rate-limit handling.

**Required regression tests:** Exercise audiences just below/at/above 2,000, mixed opt-in/invalid phone rows, multiple stages, repeated requests, and batch restart behavior. Confirm no message is sent during audience preparation.

**Acceptance criteria:** Audience preparation reads a documented bounded set per chunk; over-limit requests fail before an unbounded full snapshot; all eligible recipients under the cap are retained exactly once.

**Rollback considerations:** Keep campaign creation backward-compatible with the current scheduled worker's recipient schema. Do not alter already queued campaign records during rollout.

### MEDIA-01 — P2 — Media / large eager homepage banners and raw uploads

**Summary:** Three homepage banners are large PNGs in the rendered home panel and have no loading=lazy attribute; media upload paths retain the selected file without a resize/transcode step.

**Evidence:** BuyerHomePanel.jsx:79-92 renders home-cashback-banner.png, loan-banner.png, and home-construction-upcoming-horizontal.png without lazy loading. Their on-disk sizes are 1,979,678 B, 1,189,928 B, and 1,978,180 B respectively (5,147,786 B combined). index.html preloads zinoo-home-hero.webp, which is 181,139 B. SellerDashboard.jsx:512-525 accepts 10 MiB images and 50 MiB videos and uploads the original file. PropertyMediaDocumentsManager.jsx measures image dimensions but uploads the original file at its project-media path.

**Confirmed:** The three banner files are currently referenced in the home UI, and no responsive source set or lazy-loading attribute is present on those images. Project uploads have size/type checks; no image resize, thumbnail-generation, or video-transcoding workflow was found in reviewed paths.

**Impact and uncertainty:** Banner bytes may be downloaded earlier than needed and add mobile transfer time. Original uploads can increase storage and delivery bytes. Actual cache hits, viewport behavior, network transfer, and image quality are unmeasured.

**Next step and dependencies:** Generate responsive compressed variants, defer offscreen banners, preserve the hero preload, and serve dimensions appropriate to the viewport. Add image thumbnails and a video transcode/thumbnail path only after defining quality and storage retention behavior.

**Required regression tests:** Visual compare at supported mobile/desktop sizes; verify alt text and layout stability; exercise upload, replace, delete, preview, active public delivery, and old-file fallback paths.

**Acceptance criteria:** Offscreen banners are not requested before they approach the viewport. Image payload for the three current banners is reduced by at least 50% from the measured 5,147,786 B while preserving approved visual quality. Upload limits and accepted formats remain enforced.

**Rollback considerations:** Keep old originals and URLs until new variants are verified; use a fallback URL when a variant is missing. Revert the source selection without deleting original media.

### AI-01 — P2 — AI retrieval / unbounded developer scan and bounded search coverage

**Summary:** Business-data search scans at most the first 1,000 documents; the new developer summary reads the full users collection.

**Evidence:** functions/aiService.js:56-82 describes and implements an ordered first-1,000-document scan and returns truncated when the limit is reached. functions/src/ai/tools/developerTool.ts:39-43 calls users.get(), maps every document, and filters developers in memory. Lead analytics uses ordered cursor pages and a scan budget in functions/leadAnalytics.js:332-373.

**Confirmed:** Search truncation is represented in the tool output. Developer summary is unbounded. The new analyst callable authenticates and checks the admin profile before loading the Genkit agent.

**Impact and uncertainty:** A search match beyond the first 1,000 can be absent; a full user scan grows with account count. Tool output explicitly signals truncation, but the model-facing effect was not tested. No latency or token measurements were available. The Functions test run emitted a deprecation warning for @genkit-ai/vertexai.

**Next step and dependencies:** Preserve explicit incomplete-result signaling; use indexed/searchable fields or cursor continuation for search and a server-maintained developer count or indexed query for the summary. Review the Genkit provider migration separately against a supported version.

**Required regression tests:** Test 1,001+ documents with the only match after the current boundary; test account-count aggregation and permission denial for non-admin callers; verify no private record is returned to the model except the intended aggregate.

**Acceptance criteria:** Search either returns complete paged results or exposes a reliable continuation/incomplete status. Developer summary does not fetch every user document. Admin authorization and private-field sanitization remain intact.

**Rollback considerations:** Keep the prior tool schema available while switching retrieval. Roll back provider changes independently from data-query changes.

### SEO-01 — P3 — SEO / sitemap full collection scans

**Summary:** Each uncached sitemap execution reads all active public projects and all public locations into memory.

**Evidence:** functions/publicProjectSeo.js:234-243 issues two unbounded get() calls, then builds the sitemap. Other SEO routes use explicit limits or a 24-item cursor page. firebase.json configures sitemap caching headers.

**Confirmed:** The sitemap query is unbounded. Hosting headers specify public max-age 300 and s-maxage 900 for sitemap responses.

**Impact and uncertainty:** Generation cost, response size, and memory grow with published inventory. CDN cache reduces repeat executions if honored, but cache hit ratio and current inventory are unknown.

**Next step and dependencies:** Measure sitemap generation and output size at representative inventory levels; add sharded sitemap pages or a maintained sitemap projection if limits become material.

**Required regression tests:** Validate all active canonical URLs, omit inactive projects, handle locations, and enforce sitemap protocol/output limits using a large synthetic fixture.

**Acceptance criteria:** Sitemap URLs remain complete and canonical while each generated shard stays within an agreed response-size and latency budget; cache headers remain effective.

**Rollback considerations:** Keep the current endpoint as fallback until all sitemap shards and hosting rewrites are verified.

### UX-01 — P2 — Desktop shell / Saved screen loses persistent header

**Summary:** The desktop header render condition excludes the saved destination, contrary to the existing architecture test.

**Evidence:** src/components/BuyerApp.jsx:1382 renders the header only for home, map, nearby, support, and developer. src/components/buyerShellArchitecture.test.js:7-10 expects saved to be included. The web suite failed this assertion.

**Confirmed:** The Saved destination is absent from the current condition and the test expects it. No browser interaction test was available to confirm the visible impact across every viewport.

**Impact and uncertainty:** Desktop users may lose the persistent search/navigation header on the Saved screen. This is a functional regression signal, not a performance measurement.

**Next step and dependencies:** Restore the intended shell coverage or update the product contract if the header is intentionally absent. Keep navigation state and mobile behavior unchanged.

**Required regression tests:** Run the shell architecture test and a browser check that navigation between home/map/saved/nearby/support/developer retains the expected desktop header.

**Acceptance criteria:** The agreed header appears on all required desktop buyer destinations; web test suite passes.

**Rollback considerations:** Revert only the shell visibility change if it interferes with another destination, preserving the existing mobile sheet rules.

## C. Build, test, and validation results

| Command/check | Result | Notes |
|---|---|---|
| Initial git status | Recorded before inspection | main tracks origin/main; 104 tracked files modified, 62 untracked, none staged. |
| npm test | Failed: 236 passed, 2 failed, 0 skipped of 238; 4.8 s test-runner time | Failures: desktop persistent header test (Saved omitted), and map layout static-regex test. |
| npm --prefix functions test | Passed: 85 passed, 0 failed, 0 skipped; 5.2 s | Emits a @genkit-ai/vertexai deprecation warning. |
| npm --prefix functions run typecheck | Passed | tsc --noEmit; ran with Node 24.13.0 even though functions/package.json declares Node 20. |
| npm --prefix functions run build -- --outDir C:/Users/shivr/Downloads/Druvio/functions/.phase1-audit-594577fcb36848acb22454ef2d138031 | Passed | Compiled 18 files (21,910 bytes) to a fresh audit-only folder; that folder was removed after measurement. No existing functions/lib output was overwritten. |
| npm run build -- --outDir C:/Users/shivr/AppData/Local/Temp/zinoo-phase1-build-5232ee7f4be6415bb7cf394f3a819788 | Failed before app compilation | Vite config load failed: esbuild reported “Cannot read directory ../..: Access is denied” and could not resolve vite.config.js. |
| npm run build -- --outDir C:/Users/shivr/Downloads/Druvio/dist/.phase1-audit-572f75d6baf240f7b177891334ebed62 | Failed before app compilation | Same sandbox/config-loader failure. No source-level build result can be inferred. |
| npm run test:rules | Not run | Firestore emulator port 8080 was unavailable. No production or customer data was tested. Storage rules tests were not found. |
| Android Gradle build/tests | Not run | Wrapper and JDK are present, but the checkout already contains untracked Android build state and modified Gradle files; Gradle may rewrite that state or download dependencies. Compatibility remains unverified. |
| npm lint / ESLint | Not configured | No root lint script or lint configuration was found during package review. |
| git diff --check | Exit 2 | Existing diff has a blank line at EOF in android/app/proguard-rules.pro:27 and widespread LF-to-CRLF advisory messages. Nothing was reformatted or fixed. |

### Web bundle and asset evidence

The existing dist directory was not regenerated. It contains a prior hashed bundle snapshot, not a verified output from the current modified source. Raw file sizes in that snapshot include vendor-firebase 739,770 B, vendor-misc 666,374 B, vendor-react 202,801 B, index JavaScript 68,529 B, and index CSS 807,325 B. The PDF worker is 1,264,342 B and is a separate feature asset. Vite sets chunkSizeWarningLimit to 1000 kB. Treat these as observed disk artifacts only, not current production bundle measurements.

The three home banner files listed in MEDIA-01 are measured from public/. The hero WebP is 181,139 B and is preloaded. No compression transfer size, image cache hit ratio, initial network waterfall, LCP, INP, CLS, map frame rate, Functions latency, Firestore read count, or live campaign throughput was measured.

## D. Maps, flats, CRM, media, and SEO observations

- MapScreen has bounds filtering code, but both current buyer-map call sites pass loadVisibleProjects=false. The normal map therefore uses the already loaded full project array instead of fetching viewport pages. Flat markers use the separate all-pages loop in MAP-01.
- Flat browse requests at most 36 rows per page and exposes Show more. The pipeline uses offset rather than a cursor; no production index errors or missing records were tested.
- Call history subscription in LeadDetailWorkspace is limited to 50 records. Dialer lookup has 500/100 limits, as recorded in CRM-01.
- WhatsApp inbox limits conversations to 100 and message history to 200; campaign and recipient subscriptions in the campaign manager have no explicit list limit. Campaign worker processing is bounded, as documented in CRM-02.
- Project image and video previews use lazy image loading in several galleries and video preload metadata/none policies. The reviewed upload pipeline has no thumbnail/transcoding stage.
- Public SEO project pages use cursor pagination (24 per page); location pages cap project results at 100; the sitemap remains unbounded and CDN-cached.
- Firestore indexes are present for flat and finance queries. Index readiness cannot be confirmed without a safe emulator or Firebase console state.

## E. Recommended Phase 2 sequence

1. **Close and test the two P1 data-access paths first.** Add Firestore and Storage emulator tests, move buyer reads to publicProjects, and establish the storage access matrix. Do not add client reads to private source data as part of a performance change.
2. **Restore the buyer desktop shell contract.** Fix the Saved header behavior and rerun the web suite; update the map regex test only if the additional dependency is intentional and covered.
3. **Bound and page data reads.** Add cursor-based public/admin list APIs and separate admin aggregates from lead rows. Add indexes before deploying query changes. Preserve CRM filters, import deduplication, totals, ownership, and live update expectations.
4. **Replace the flats map full scan.** Add bounded viewport/region queries with cursor semantics and stale-request cancellation. Preserve the separately paged browse screen.
5. **Make CRM search/campaign reads complete and bounded.** Add dialer continuation/indexes and enforce campaign limits before full audience materialization. Preserve opt-in, ownership, idempotency, and sequential sending/rate-limit behavior.
6. **Reduce media delivery bytes.** Produce responsive variants and defer offscreen banners, then add an image thumbnail/video processing workflow if approved. Preserve originals until rollout is verified.
7. **Improve AI and sitemap retrieval.** Keep explicit truncation signals, avoid reading all users for an aggregate, assess sitemap sharding at measured scale, and plan the Genkit provider migration.
8. **Establish runtime baselines before further tuning.** Capture browser network/field metrics on representative mobile and desktop devices, emulator read counts, Functions cold/warm latency, and Android build results.

## F. Dependencies, regression strategy, acceptance, and rollback

### Cross-workflow regression coverage

Before a Phase 2 release, validate guest, buyer, seller, finance, and admin roles; public project pages, project detail routes, map filtering, office markers, flat browse/map/detail, seller uploads/reviews, CRM filtering and lead ownership, dialer lookup/call recording/history, WhatsApp opt-in/audience/campaign status and replies, finance lead isolation, account deletion, sitemap URLs, PWA update/offline behavior, and Android authentication/update/dialer paths.

Use synthetic emulator records only. Include datasets larger than each former cap (36, 50, 100, 500, 1,000, and 2,000 as relevant). Confirm no duplicates or omissions at page boundaries and no cross-account access.

### Acceptance criteria

- Security: emulator matrix proves unrelated authenticated users cannot read raw active projects or private Storage objects; owners/admins/public projections retain intended paths.
- Data loading: list queries have explicit maximum page sizes and stable cursors; normal map entry does not enumerate all flat listings; admin totals match a complete server-side aggregate.
- CRM and campaigns: search completeness/truncation is visible; audience over-limit is rejected before unbounded reads; no duplicate recipients or call activities.
- Media: offscreen banners are deferred; the three current banner payloads are at most half their measured combined 5,147,786 B while passing visual review.
- AI/SEO: incomplete AI search is explicit or pageable; developer counts do not require loading all user documents; sitemap output contains exactly the active canonical routes across shards.
- Build/test: web build passes in a normal CI environment; web and Functions tests pass; both Firestore and Storage rule tests pass in an emulator; Android build and native tests pass on the supported toolchain.
- Runtime: collect fresh current-source bundle sizes and browser metrics before selecting numeric performance targets for first paint, interaction, and map work.

### Rollback approach

Deploy security rules only after tests pass and after clients stop depending on the broad access. Keep a reviewed prior rules version and roll back compatible client/rules changes as a pair. Deploy indexes before code that depends on them and retain old indexes during transition. Keep media originals and URLs while validating new variants. Version callable response changes or preserve the existing schema until clients migrate. Keep campaign/call records untouched. Revert map and search loaders independently behind a temporary feature switch if coverage regressions appear. Do not delete old data or media as part of the initial rollout.

## G. Changes made

No application source, configuration, rules, tests, dependencies, lockfiles, or environment files were changed. No package was installed or upgraded, and no Firebase resource was deployed or modified. The temporary Functions build output was removed after measurement. This audit report is the only intended new workspace file.

