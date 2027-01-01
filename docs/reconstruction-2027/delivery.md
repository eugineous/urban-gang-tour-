# Delivery register

Open until verified. Track each row with revision, test evidence, environment, owner and unresolved risks. Use the [initial inventory](routes.md), [recovery guide](recovery.md) and dated release evidence below. Checked boxes require full verification.

## A · Establish a recoverable baseline

- [ ] **01 · Direction.** Compare the complete submitted command and A5 reference to [the plan](README.md). Verify identities, brand files, wording, school offer, contact details and rights against original records. Record discrepancies.
- [ ] **02 · Inventory.** Compare main, Claude contributions, live HTML and Worker assets, redirects, cache versions, platform bindings, jobs and secrets by name only. Identify all live-only changes before rebuilding. Reproduce cold and warm mobile failures. Record network, console, API status and actual failing dependency per task.
- [ ] **03 · Data.** Count records and bytes by dataset. Identify owners, retention, read/write paths, duplicates, orphan risks and quota ceilings. Test an encrypted restore to isolation and compare counts, references and balances. Dry-run changes with reversible migrations. Quarantine doubtful material. Never purge customer or school records as part of a redesign.
- [ ] **04 · Reliability.** Check inexpensive storage against measured traffic, egress and backup needs. No new paid services or perpetual free assumptions. Monitor capacity and failures. Serve last approved public information during outages with withdrawal controls. Keep private pages uncached. Disable sales whenever current price or stock cannot be established.

## B · Replace public discovery

- [ ] **05 · Retirement.** Inventory legacy news routes, discovery, writing, schedules, API spending, feeds, admin dependencies, search, sitemaps, push and app shortcuts. Stop only newsroom work. Verify payment reconciliation, ticket delivery, order handling and refunds still run. Remove general publishing surfaces. Use equivalent redirects or a real gone response for withdrawn content. Protect the private archive.
- [ ] **06 · Shell.** Build the six destinations and consistent footer. Verify all route decisions including deep links, aliases and query state. Check official logo and favicon at browser and installed sizes. Test English and Kiswahili, keyboard, contrast, reduced motion, 44 px targets, screen readers and large text.
- [ ] **07 · Home and About.** Test confirmed, cancelled, no-upcoming and offline variants. Ensure opening footage never delays the first useful action. Provide proof and credits near the top. Remove repetitive intros, loading-only public views, jargon and unapproved brand claims.
- [ ] **08 · Contact and schools.** Verify direct channels. Submit to a test inbox, deduplicate retries, assign staff and show a reference only after persistence. Keep school details private. Offer a printable approved programme with learning purpose, timetable, supervision, media opt-out, emergency escalation, accessibility and cost basis. Run a takedown drill including caches. Review Kenyan data protection requirements with [ODPC guidance](https://www.odpc.go.ke/).

## C · Deliver the portfolio and commercial journeys

- [ ] **09 · Gallery.** Keep original files private. Require rights and consent status, event ID, date, credit, caption, alt text and withdrawal controls. Strip location metadata from public derivatives. Resume interrupted batches, checksum duplicates, retry failures individually. Load small responsive previews by cursor with bounded rendered items. Test 10,000 fixture assets, memory, requests, interrupted uploads, deep links, keyboard and swipe, scroll restoration and removal. Report measurements before claiming capacity.
- [ ] **10 · Events.** Compare historical school and campus records to gallery and event sources. Reconcile cancellations and missing dates without assuming attendance. Verify admin edits reach public listings. Test individual and teacher group orders, seat holds, capacity races, transfer, cancellation, refund and reissue. Minimise student data.
- [ ] **11 · Paystack only.** Support M-Pesa and cards through supported Paystack channels. Use server totals and stable order IDs. Signed webhooks and server verification must match reference, amount, currency and order. Distinguish initiated, pending, cancelled, failed, expired, paid and refunded. Keep uncertain payments pending. Retry reconciliation before asking for another payment. Test duplicate and out-of-order callbacks. Exactly one paid order, one receipt and the purchased ticket quantity. No real charges.
- [ ] **12 · Admission and finance.** Guest retrieval by verified contact with rate limits. Test repeated scans across gates online and on a shared local venue coordinator. With no shared authority, route uncertain scans to supervised resolution. Test resync, revoked tickets, affiliate attribution, commission reversals, dual payout approvals and audit. Never promise cross-device deduplication while isolated.
- [ ] **13 · Shop.** Validate variants, DTF previews, sizing, stock, images, delivery and tracking. Check two products through reload, browser restart, cancellation and completion. A stale cart must be repriced with explicit confirmation. Avoid replacing real inventory with a design catalogue.

## D · Make the organisation operable

- [ ] **14 · Control Room.** Ten work areas — Dashboard, Business, Events, Schools, Partners, Tickets, Shop, Media, Finance, Settings. Map existing functions before hiding menus. Validate server-side permissions for chief executive, managing director, events lead, schools and safeguarding lead, partnerships, creative, media, finance, customer care and technology. Test denied access too. Separate media release from upload and payment approval from initiation. Log business changes without secrets.
- [ ] **15 · Automation.** Use queues with retry limits, visibility of failures and human recovery. Optional Qwen or NVIDIA help may draft briefs, propose tags or flag duplicate enquiries on permitted data. No student data, autonomous publishing, spending, external outreach or financial actions. Test with providers disconnected.
- [ ] **16 · Social and measurement.** Link official Instagram, Facebook, TikTok, YouTube and X. Use approved first-party recaps. Confirm Meta Pixel 2460251651384909 fires once per eligible navigation after consent and stops on withdrawal. Exclude staff, school-sensitive, account, ticket and payment data. Validate metadata, canonical URLs and sitemaps. Count confirmed orders separately from clicks, qualified enquiries separately from contact taps.
- [ ] **17 · Private 2027 flagship brief.** Assign event lead. Set venue options, school calendar, target capacity, access, security, medical plan, insurance, safeguarding, permission requirements, production, talent, transport, weather fallback, sponsor deliverables and cancellation rules. Model break-even tickets as uncovered fixed costs divided by net contribution per ticket, rounded up. Reject scenarios above usable capacity. Require approved funding, signed venue and safety review before any public announcement.

## E · Release and follow through

- [ ] **18 · Mobile.** Check 320, 360, 390, 430, tablet and desktop widths. Test iPhone Safari, Android Chrome, installed modes and Android wrapper separately. Test safe areas, keyboard, back, orientation and old-worker upgrades. Preserve carts and in-flight payments through updates. No sideways overflow, obscured buttons or stale desktop shell.
- [ ] **19 · Quality.** Require passing build, types, critical tests, internal links and error-state tests. Zero unhandled critical errors and duplicate payments. Target Lighthouse mobile performance ≥90 and accessibility, best practices and SEO ≥95. Measure field [Core Web Vitals](https://web.dev/articles/vitals) at p75 when traffic permits, LCP ≤2.5 s, INP ≤200 ms, CLS ≤0.1. Separate lab results from field evidence.
- [ ] **20 · Release.** Review each small change against the active production baseline. Use GitHub main and Cloudflare only. Capture rollback version and restore procedure. Verify assets, bindings, jobs, auth and test journeys on a safe build before production. Monitor errors and roll back on broken checkout, inaccessible tickets, privacy regressions or lost enquiries.
- [ ] **21 · Acceptance.** Verify the deployed revision on the public domain and installed app. Record a before/after comparison for event discovery, gallery success, checkout completion, qualified enquiries, payment discrepancies, staff turnaround and storage consumption. Recheck after 24 hours and seven days when access permits. Keep exceptions open with owners.

## Implementation log

- **06 and 08, partial.** Main revision 58d8fa84 updates the installed navigation, footer and direct contact. Route logic and simulated contact insertion passed in V8. Run node scripts/check-tour-navigation.mjs in the checkout. Check the underlying server shell and real devices separately.
- **05, partial.** The scheduler change removes scheduled urban-news, editorial and content-announcements, public snapshot refresh, wire collection and GitHub dispatch. The GitHub feed workflow ignores dispatches from older Workers. Keep the stored branch and private material intact. The editorial job also processes staged merchandise retirement and activation. Both are paused with their records preserved. Review the actual catalogue before resuming any merchandise migration. Do not reactivate the legacy Color Blast range.
- **11 and 12, dependencies only.** The operational list keeps payment reconciliation, ticket sweeping, email delivery, magazine delivery retries and search submission. Magazine creation requires explicit opt-in in code. V8 tests used doubles for internal calls. Run node scripts/check-operational-scheduler.mjs and the full suite in the checkout. Verify any separate Node host, external timers, direct cron callers, sitemaps and pending paid issues before declaring retirement. Verify the deployed schedule against the live revision. GitHub changes alone cannot stop an older deployed Worker.

### Release evidence · 26 December 2026 UTC

- **01–04.** Read the submitted goal in full. The A5 print reference is still inaccessible. The institutional and school briefs are separate documents. Compared the retained public Worker modules with main and preserved the live membership, order, trivia, shop and ticket handlers. No recovery dump was found in this checkout. No production data was copied or deleted.
- **04, 10–12.** Before and after release, /api/site-data/products and /api/site-data/events returned HTTP 503. A filtered Worker log for public product reads returned provider_capacity and upstream HTTP 402. The database connection exists but live inventory, payments, sign-in, form persistence and fulfilment remain unverified. Restore existing provider capacity or recover from a verified export before enabling live sales. Opening checkout is insufficient evidence. Keep payment reconciliation active. No paid changes or test charges.
- **05–08.** Main 1e04997f includes PRs 183 and 184. Cloudflare private renderer b4c375ba-db36-4e6d-8522-932b97f449f6 and public Worker c206697e-1036-49c8-b733-27c5822f871d served 100% of traffic. Compared runtime and all four and 61 bindings respectively before rollout. A staging candidate missing the assets binding was rejected. Verified /_ugt/app-release, the static chunk, manifest, service worker, news and blog 410, Explore redirect, sitemap and robots. Authenticated workflows still require a working database.
- **06–09.** Production Chromium with GET only tested /, /events, /gallery, /shop, /about and /book at 320, 390 and 1440 CSS pixels. All 18 loads returned 200 without uncaught page errors or overflow. The isolated test blocked third-party media including a YouTube thumbnail. Mobile checks found old links in retained markup but no visible /news links on Shop, Gallery or Events. Physical installs, assistive technology and external media remain open.
- **20.** To reverse this release, in Cloudflare deployments restore public version ecd337e2-b1be-44c6-8f84-9a477822b935 then front version 3763061f-5bb4-4b6d-8919-0e67e4227483. Recheck all bindings, /my-tickets, /checkout, /book and a static chunk. This restores the previous news scheduler too. Verify job status before leaving it active. Never deploy the stock repository Worker over the retained customer build.

### Search and gallery checkpoint · 26 December 2026 UTC

- **04–06, 09.** Main 550314ff is live through public ac5f3801-9d91-4941-9518-2284fc7d8f73 and front 2bce4106-cd78-4c1d-af28-86b4f4eb2791. For rollback use c206697e-1036-49c8-b733-27c5822f871d followed by b4c375ba-db36-4e6d-8522-932b97f449f6. All bindings and runtime settings compared equal. Live /search?q=Lari+Boys returned the school-lari album with no links to the retired news index. Isolated search covers local albums, films, presenters and available live events and stock. It excludes database-only uploads until a bounded public media service is deployed.
- **09, source only.** Added keyset pagination using the published sort order and ID. Up to 40 photos per request. Two additional pages can load automatically, then a button allows access to later batches and the footer. Search uses literal text against captions, category and alt text. Kept the older read contract for other consumers. Index creation, gallery source rollout and production permission checks remain outstanding. The isolated PostgreSQL test traversed 250 pages of 10,000 synthetic rows, returning 9,997 distinct public photos. A draft, a removed photo and a video were excluded. This does not test uploading 10,000 binaries, quotas, approval or removal from already-open devices.
- **10–12.** 390 targeted unit tests passed. Docker exhausted local disk during concurrent database work, so repeated all five suites on isolated Unix sockets with PostgreSQL 17 from the cached image, using synthetic orders and mocked providers. All 87 commerce tests and two gallery SQL checks passed. No real charge or production settlement was tested. Keep live verification and database recovery open.

### School and album release · 26 December 2026

- **06–09 and 16.** Released main b3445acd via renderer 1bb8ac32-405f-4779-86bc-8d83434eabca and public b6865918-4d60-4ef0-a464-a8eb41d152e8. Both versions preserve the prior runtime and bindings. Rollback targets are the previous public ac5f3801-9d91-4941-9518-2284fc7d8f73 and private 2bce4106-cd78-4c1d-af28-86b4f4eb2791. Verified the live Photos finder, 19 albums and the eight-school filter at 320, 390 and 1440 pixels. No remote search request is needed. This covers the existing collections, separate from the pending large database gallery.
- On production, the school brief printed on one A4 page and the 2027 link selected School Booking at 360 pixels. Both confirmation boxes remained unchecked with a synthetic previously checked draft. The institutional brief supports the printed flagship price. No enquiry was sent. The source excludes school visits and booking from optional measurement and narrows Meta reporting. Check retained bundles separately.
- **17.** Added a private 2027 planning worksheet in Leads pipeline for staff with both pipeline and budget access. It holds no published dates, names or financial commitments. Local download and import are for restricted staff storage only. An isolated browser verified mobile layout, capacity, draft transfer and rejection of invalid files. The company must supply real responsible leads and approvals. No evidence of a signed venue, approved funding or completed safety review is assumed.

### Control Room and recovery rehearsal · 26 December 2026

- **03 and 04.** Main c027a90 includes the encrypted rehearsal and a read-only estimate and reference check. A disposable PostgreSQL 17 cluster with no network listener restored 200 synthetic orders, 100 tickets and 200 payment attempts. Aggregate order values, relationships, permission row and sequence matched. No live database export, account upgrade or restore occurred. Production catalogue endpoints continued to return 503.
- **14 and 17.** Released 8f4048fa to private renderer 5e820c74-65c3-4a2e-8151-18204a0abbac after 47 tests and the isolated browser exercise. Rollback renderer is 1bb8ac32-405f-4779-86bc-8d83434eabca. Public Worker remains b6865918-4d60-4ef0-a464-a8eb41d152e8. Verified anonymous Pipeline requests show sign-in, no worksheet, and the new client asset is served. Verify signed-in access separately for authorised and restricted roles once database access resumes.
- **08 and 16.** At 360 pixels the simulated 503 on Contact retained input, a retry reused the same request ID and a synthetic saved response displayed a reference. With explicit consent, simulated Meta loaded on About and queued one PageView for pixel 2460251651384909. It stayed absent on school and contact pages. The test intercepts all submissions and external analytics. It cannot establish real delivery, production persistence or Meta receipt.

### Basket recovery · 26 December 2026

- Main e0fba377 and private renderer 00882115-ff45-4c73-9f96-11439d9a05e3 delivered the form fixes. The prior renderer remains available for rollback.
- The retained checkout showed KES 0 when the catalogue returned 503. Both renderers now distinguish unverified prices from a free item. The public bridge uses only product names and available photo paths from 38 designs. The server remains responsible for stock, price and payment verification.
- TypeScript and 190 commerce tests passed. Chromium checked two saved variants on Cart and Checkout at 320, 390 and 1200 pixels across the three runs. A simulated 503 followed by a successful fixture response restored the KES 4,500 test total. No order, charge or external message was submitted. A successful production catalogue read and end-to-end provider verification remain outstanding.

### Retained public templates · 26 December 2026

- **13 and 20.** Main b73603da, public Worker 666865da-6971-494d-b0f1-894c52497688, release 20261226-2. Repeated the browser basket fixtures with the deployed scripts. Both variants decoded, no overflow or false totals. All 19 albums remained searchable at three widths. Actual products and events endpoints still returned 503.
- **05 and 06.** Four obsolete news anchors still appeared in initial Events HTML. Remove retired targets before the public templates reach browsers and crawlers. Test the Cloudflare HTML parser with GET, RSC, POST and staff fixtures. Preserve unrelated links and the React tree.

### Sitemap follow-up · 26 December 2026

- **05–07 and 19.** Main 95df625f on public Worker e0c82e8e-aecc-49a6-b42e-d5879551f207 removed old targets on the six main destinations. The catalogue outage persisted. All 101 sitemap entries returned 200, but 22 secondary pages still exposed retired links. Extend coverage and remove article lists from host page source. Hide the old list and disable its structured data on the retained renderer while preserving each portfolio.
- Recheck with `python scripts/check-tour-sitemap.py`. This is a public HTML check. It cannot verify every interaction, sales availability, search engine indexing or rights to media.

### Gallery withdrawal · 26 December 2026

- **05–07.** Main dd42753, public Worker d534aab8-c004-47f0-a8a1-8721ea640b3b. All 102 sitemap destinations passed checks for public HTML and retired links. The two biographies remained visible without story lists at 360 and 1440 pixels.
- **09 and 16.** Recheck publication and removal before each anonymous uploaded gallery read, including ranges, HEAD and conditional requests. Keep these responses private and uncached. This affects /media/gallery, not independent static portfolio files or copies already downloaded. A withdrawn static asset still needs a separate removal and cache review.
- With the deployment assets present, `node scripts/check-portfolio-metadata.cjs` checked 310 portfolio files including nested images. None of the three metadata fields checked were present. This does not establish consent or detect identifying content in the images themselves.
- The isolated suite passed 41 tests including PostgreSQL 17 and 10,000 synthetic rows. After the workspace restart, TypeScript and 39 tests passed again with two database tests skipped. Cloudflare retained staged version 0bc3598b-8304-4da5-8163-182e4f6d7f2c. Verified the staged authorization branch matches the recovered release script. No real customer data was used.

### Ticket and receipt recovery

- **09.** Main 15a6990, Worker 0bc3598b-8304-4da5-8163-182e4f6d7f2c. Verified anonymous GET, HEAD and range requests to a synthetic missing gallery URL returned 404 with private, no-store. The album checks passed at 320, 390 and 1440 pixels.
- **11–13.** On the live mobile site My Tickets accepts a reference. Order tracking has a form in the retained build. A synthetic ticket order previously led to a generic missing-page screen. Receipt and ticket lookups can fail without establishing whether the customer has paid. Give the same recovery instructions for inaccessible links, preserve the HTTP error status, allow manual retry and prevent referrer leakage. Never display the reference, grant access, start payment, or infer payment failure on this screen.
- Verified protected headers, guest ticket navigation and access in 41 tests. Run `node scripts/check-tour-recovery.mjs` for local document fixtures and `LIVE=1 node scripts/check-tour-recovery.mjs` after rollout. Neither checks real ticket issuance or any customer record.

### Private document response headers

- Main a5b43ee, Worker 2493fad4-2115-475b-bb07-f2cc3da626cc. The recovery screen arrived with the right error and privacy headers, but the live HTML included a Cloudflare Insights tag despite the restrictive script policy. Set no-transform for private ticket and receipt responses and retain the live assertion that requires zero scripts on the recovery screen. All 102 sitemap pages and the basket recovery checks passed. Product and event endpoints still returned 503.

### Consent verification

- **12 and 16.** Main 1447dc2, Worker 26b9d03f-5662-4704-83ae-65792285bec1. All three live recovery screens passed retry, no scripts and no-referrer checks. Probed ten additional pages and found the same automatic analytics insertion there. Extend the no-transform response directive across HTML and preserve existing caching settings. Use `python scripts/check-tour-consent.py` for the raw page check and `node scripts/check-school-contact.cjs` for the separate simulated SDK and contact checks.

### Gate event selection

- **16.** Main f6e258a, Worker f742fc66-6571-4565-b138-213c48375034. Confirmed no automatically injected analytics tag across 14 public and sensitive pages. Verified school consent, contact retries and simulated consented Meta pageview.
- **12 and 18.** Staff now pick one event before starting the camera. Every camera, manual and retry check in this scanner includes the event ID and kind. The existing admission endpoint decides whether the event is open and the ticket matches it. A typed ID is only a selection, never proof of authority. Contact lookup is available after a matching valid or already-used response. Abort stale lookup requests at event and ticket changes.
- **Release.** Retained renderer uses the same compiled GateApp through the private uncached gate shell. Run `node scripts/check-tour-gate.mjs` locally and `LIVE=1 node scripts/check-tour-gate.mjs` on the deployed client. The browser intercepts staff, event and verification endpoints. TypeScript and 35 gate tests passed. No real ticket was checked in.
- **Open.** Existing integrations can still call the legacy API without a selection. The new staff interface always includes one. Do not admit from disconnected phones. Route unresolved scans to supervised review. Shared LAN authority, offline reconciliation and real-device testing remain open.

### Supabase preparation on main baseline bdc5929

- Read-only access through Urban Gang confirmed a healthy PostgreSQL 17 project with no application tables or migrations. Both advisor warnings concern execute privileges on the built-in RLS event trigger function. No hosted changes.
- Local PostgreSQL 17 tests caught purchase orders referencing missing supplier tables. Corrected creation order and included operations tables in initial admin setup. Verified published school events, hidden drafts, active and inactive products, rollback and schema isolation. TypeScript and 60 focused tests passed. Full Supabase Docker stack unverified due to disk limits.
- See [migration gates and local setup](supabase.md). Production and customer data remain untouched.

### Private database recovery rehearsal

- PostgreSQL 17 encrypted restore matched 200 synthetic orders, 100 tickets, order values, permissions and sequence state. The inventory supports the private urban_gang namespace, rejects a missing schema or a row-filtered reader and identified one deliberately changed payment amount. No hosted queries, migration or customer records were involved in this rehearsal.

### Payment callbacks on private PostgreSQL

- **11 and 12.** Signed test payloads for Paystack mobile money and card entered the production webhook handler using the private schema on local PostgreSQL 17. Wrong signatures, amounts and currencies left the test order pending. Failure followed by six concurrent successes produced one receipt job, one inventory job, one reservation job and one ticket job. Later failure left the paid state intact. Success replay after a simulated refund kept the refunded state. Dispatch was disabled.
- The focused suite passed 266 cases. A separate native PostgreSQL run passed all 53 ticket and payment attempt integration cases including the nine opt-in tests skipped by the first command. TypeScript passed. These checks do not verify hosted pooler access, delivery to a real mailbox, production channel availability or the live Worker revision.
- Run the new test with the disposable database in [local setup](supabase.md) using `TOUR_LOCAL_DB_TEST=1 npx vitest run __tests__/supabase-paystack.integration.test.ts`.

### Owner spreadsheet exports

- Exclude credential, session, passkey, reset, integration and push subscription records from the operational ZIP. Mask known sensitive fields in SQL and nested JSON in the spreadsheet. Ticket rows retain attendance information without the admission code. Block partial downloads on table or audit errors and keep database error messages private. Downloads use no-store.
- The ZIP still contains personal data and free text. Restrict access and use the encrypted PostgreSQL archive for recovery. Local tests covered redaction, formula handling and failures during table discovery, column discovery, row loading and audit logging. TypeScript and 24 focused tests passed. Production deployment remains outstanding.

### School and contact handoff

- The booking form now sends the required privacy acknowledgement, which the API checks independently of adult authority. Booking responses containing status capabilities are private and uncached. Footer and floating contact links use /book. The operations summary counts new enquiries using the same status as the inbox.
- The isolated PostgreSQL test verified two saved requests after retries, a single queued contact notification, rejection of changed request content, a signed booking status lookup and restricted staff access with simulated roles. No email or owner notification was sent. TypeScript and 105 focused cases passed, including Chromium form and language checks.
- Deploy the form and API together. Older forms omit privacyAccepted and must refresh before submitting. Verify the bundled Worker uses the updated form before enforcing the new API contract in production. No hosted changes in this step.

### Follow-up beyond the latest inbox page

- The booking desk accepts both B- booking and C- contact references for history, reply drafts, replies and status updates. Staff can look up a full reference across dates or load older groups of 100 after the first 500. Text filters apply to loaded rows. Single-record refresh preserves older results after staff actions. Missing rows cannot return a successful status update. Private draft records are excluded from owner CSV exports.
- Verified 503 synthetic enquiries including 502 identical timestamps on local PostgreSQL. Tested history, private drafts, updates, denied access and mobile Chromium at 375 pixels with a closed contact. All 57 focused tests and TypeScript passed. No external messages or hosted changes. The page cursor assumes the last record still exists and has its original creation timestamp. Refresh the list after a database restore.

### Guest recovery and order tracking

- My Tickets and order tracking now offer a receipt copy using the order reference plus checkout email or Kenyan phone. Only paid or fulfilled orders with matching contact details qualify. Delivery goes to the saved email. The interface never confirms that a particular order exists or that an email reached the customer. Storage outages preserve the form for retry. Lost references still require support.
- Order tracking accepts manually entered references without changing browser history. Short historical references still require a signed-in owner for tracking. Both endpoints send no-store and no-referrer headers. Resend requests have a 4 KiB limit.
- TypeScript and 65 focused tests passed, including 320-pixel Chromium recovery and retry with simulated network responses. No customer email was sent. Hosted delivery and deployed bundles remain unverified.

### Bounded gallery browsing

- The managed photo grid renders up to three 40-photo batches. The next group replaces the earlier thumbnails on request. Previous groups are fetched again by cursor so removed photos do not reappear from a client-side archive. Failed navigation keeps the current grid available. First-load errors now offer retry, and stalled requests time out. The Videos view queries published films separately.
- Passed TypeScript and 49 focused checks. Isolated PostgreSQL 17 traversed 10,000 synthetic rows across 250 batches, verified publication and withdrawal, and restricted the video result to films. Chromium at 320 CSS pixels exercised initial and next-group failure, retry, previous navigation and withdrawal. No real school photos were used.
- These checks cover the managed photo stream and metadata. They do not establish storage capacity for 10,000 uploaded originals, public access to the new bundle, or recall of files already downloaded. Static portfolio assets still need a separate removal and cache purge.

### Local release checks and retired newsroom

- A clean production Next.js build passed with general news disabled. The development app now wraps the installed app and trivia with the shared public routing rules. The local environment example and all three Worker configuration files default to news off. The root README now covers Urban Gang Tour setup and release checks.
- All 23 credential-free smoke checks passed, including home, shop, events, contact, ticket recovery, order lookup, gallery redirect, search, access controls and retired public routes. The shared wrapper also blocks direct requests to the three retired editorial jobs. Separate routing and scheduler tests verified the operational jobs still pass through and run on simulated responses.
- The isolated Worker driver test bundles PostgreSQL with a dummy credential and checks the Worker socket, TLS configuration and session guard. It opens no connection. Hosted TLS and permissions, migration, the complete commerce Worker bundle and production traffic remain unverified. No hosted settings changed.

### Recovery comparison before cutover

- Added a read-only comparison of application records and sequence state across two isolated restore copies. The PostgreSQL 17 rehearsal verified an encrypted backup and restore with 200 synthetic orders, 100 tickets and 10,000 gallery metadata rows.
- The rehearsal caught reassigned tickets with unchanged counts, a changed checkout attempt reference, gallery visibility drift, a changed permission and a reset sequence. It rejected partial reads. Hosted data, schema, policies and payment settlements remain untouched and unverified.

### Paystack amount review and basket preservation

- The shared merchandise and owned-event checkout compares the returned total with the displayed amount before opening Paystack. An unknown or different saved purchase also requires an explicit choice. The review displays the order reference and amount in the active interface language. Invalid hosted links fall back to the internal order status page.
- After server-confirmed payment, the matching session can clear a merchandise cart saved in either supported format. Changed quantities, variants, printed names, extra items and separate ticket purchases retain the basket.
- TypeScript passed and six simulated checkout, recovery and cart suites passed 115 checks. No provider requests or charges. This verifies the source implementation locally. The active Worker bundle, device behaviour and payment provider still need release verification.

### Lost payment acknowledgements and organiser checkout

- New Paystack keys carry a guest session label. An expired cookie cannot be replaced by the recovery call, and a changed session blocks checkout before provider initiation. Only an explicit attempt-not-found response can retry a scoped, unacknowledged key. A known order with a missing attempt opens status. Legacy keys without a matching record require support review when session continuity cannot be established.
- Organiser checkout now asks before opening a recovered order or paying a changed ticket total. Confirm the reference against the provider and order ledger before advising a buyer to retry. Never ask buyers to clear browser storage to bypass an unresolved payment.
- TypeScript and 170 simulated tests across nine suites passed locally. The deployed clients and API must both receive the change. Device, provider and hosted database testing remain outstanding.

### Mobile school enquiry recovery

- The booking form retains the reference in the current history entry for restoration within 30 minutes. A new enquiry starts with a clean form. Updated clients request a short-lived HttpOnly status cookie. References alone cannot retrieve a booking. Historical signed links remain supported. The public Worker prevents shared caching and referrer disclosure on status responses.
- Seven local suites passed 52 checks. A 320-pixel Chromium fixture lost the first acknowledgement, retried with the same ID and fresh consent, reloaded the confirmation without a third submission and opened an empty form. Mocked route tests covered duplicate acknowledgement, a single staff notification call, expiry, missing credentials and the wrong reference. TypeScript and public routing checks passed. No real booking, message or hosted change was made.
- Release the form, status page, public Worker and API together. Verify the full installed app and cookie delivery on actual phones. Browser history restoration depends on the browser retaining the same entry. The reference confirms receipt of an enquiry and does not reserve an event.

### Shared-device contact privacy

- General enquiries now use one tab-scoped record per form. Restored drafts require fresh consent. A confirmed reference removes personal fields and the retry ID. Clear draft resets the form manually. Expiry runs after 30 minutes without edits or submission and on return to the form. Closing a suspended page can defer cleanup until the next visit.
- The new form ignores old persistent drafts. It does not erase earlier browser storage or protect against someone using the same open tab before expiry. Do not share a live browser session on a kiosk.
- Seven local suites passed 99 tests, including a 320-pixel Chromium fixture for two independent tabs, an invalid acknowledgement, a stable retry ID after reload, cleared consent, expiry and starting a new message. TypeScript passed. All messages were simulated. Installed phone and hosted checks remain outstanding.

### Multi-gate admission and loss of connectivity

- The event picker and server now use an explicit list of eligible tour statuses. The atomic write checks the event exists, including code-only requests. Organiser events must be published. Wrong-event and unavailable-event rejections omit holder details. Gate responses are uncached. New scan audit entries use hashes instead of raw ticket codes.
- The camera waits for a different QR or a full second without a decoded QR before checking the same code again. Staff can still retry explicitly. Offline staff can set aside an uncertain ticket and continue. Reconnecting does not replay a scan.
- A disposable PostgreSQL 17.12 database tested two groups of 12 competing checks on synthetic tour and marketplace tickets. Each group produced one admission, one simulated notification and 11 repeat denials. Run as a non-root user with PostgreSQL tools on PATH and `TOUR_GATE_LOCAL_PG=1` for the gate PostgreSQL suite. Authentication, ticket signatures and notifications are simulated in this concurrency test.
- Passed 42 gate checks including a Chromium canvas camera and offline landscape controls. The local retained scanner simulation passed at 320, 390 and 768 pixels. No live admission was made. Offline admission remains disabled. A shared venue coordinator, reconciliation and real device trials are outstanding. Before deployment reconcile older tickets that have no matching event record.

### Local admission journal rehearsal

- Added a separate [Node 24 venue journal](../../tools/venue/README.md). Two simultaneous synthetic scanner connections produced one admission. The five local tests cover signed roster validation, request conflicts, duplicate and void tickets, restart, response loss, clock rollback, expiry, truncated history, signed export and replay checks.
- The online scanner still requires an authoritative server response. The module cannot independently prevent another copy or the cloud admitting a ticket. No live manifest issuer, cloud admission fence, device pairing, network endpoint, authenticated importer or venue commissioning has been enabled. Never use the test keys for an event.

### Venue handoff rehearsal

A disposable socket-only PostgreSQL fixture fences online ticket use during the
transfer to one venue hub. The signed snapshot excludes attendee data and raw
ticket codes. The online handler returns 503 for a fenced admission. Racing
admissions, lost-response retry, signing-key mismatch, pending and void tickets,
closed events and competing hubs were exercised locally. All 43 gate tests
and 5 journal tests passed. No hosted schema changes or venue mode enabled.
Live use still requires trusted devices, operator authorisation, revocation
updates, online retry receipts, reconciliation and a staffed venue drill.

### Venue return and recovery rehearsal

Local PostgreSQL now receives a signed closure from a real SQLite journal,
checks the hub public key pinned at handoff, and keeps online admission fenced
until all uses and the final receipt commit. An injected failure on the last
write rolled all admissions back. Concurrent retries returned one result.
A post-handoff refund remained refunded and appeared in the exception list.
The next session stayed fenced on replay of an old acknowledgement.
All 44 gate tests and 5 journal tests passed locally. This is isolated
rehearsal code. Device pairing, authenticated transport, staff permissions,
online request recovery, live revocation updates and field testing remain open.

### Private batch image export

Control Room → Media → Image metadata cleaner processes up to 50 still JPEG,
PNG or WebP files on the device. It checks common metadata containers before
and after browser re-encoding. Current limits are 20 MB and 16 megapixels per
file, 8,192 pixels per side and 120 MB of output. It skips animated files.
Keep originals and required attribution. Copies may change colour or quality
and lose provenance. Visual signals, invisible watermarks and AI classification
remain outside the tool's checks. No detector score or removal guarantee.

A Chromium test at 320 px rejected a 51-file batch and exported 50 images,
checked ZIP entries, orientation, transparency and common tag removal, and
verified a mixed damaged/valid batch, individual download and clear. No
network requests were observed. Physical iOS and Android devices remain
untested. No new endpoint, gallery write, provider call or migration.

### Read-only recovery checkpoint and publication controls

- The full submitted reconstruction command is accessible again in the December attachments. Its six destinations, organizational roles, measurement, migration and release criteria remain in scope above. The separate A5 PDF and original 21-section conversation still need source verification.
- Supabase management returned ACTIVE_HEALTHY on PostgreSQL 17. The public schema had zero tables and urban_gang was absent. No database or credential changes. The 30 December check returned HTTP 200 for runtime configuration and HTTP 503 for both events and products. Preserve the original ledger and require a reconciled recovery before switching.
- Run the [catalogue check](recovery.md) independently of liveness. Recheck signed booking responses for private cache headers. Retired publishing jobs must return 410, with the payment, ticket and mail jobs still routed.

### Verification and approval privacy

- Cloudflare version 37ac81fa-bb51-4888-83b7-82aab882b436 with main 6fd2b19 returned 410 on GET for all three retired jobs and /news. Booking status HTML and API responses had private, no-store, no-transform, no-referrer and noindex. The unauthenticated status API returned 401. No real booking or scheduled operation was submitted. Independent production reads still returned 503 for events and products.
- The consent regression found no automatic beacon on /admin but the standalone approval page omitted no-transform. Include both login modes and booking status in the consent regression. The staged Worker passed the local mobile and concurrent approval checks. For an approval-header regression, the previous version above preserves the booking and retirement fixes.

### Admission camera and production privacy checks

- All 16 public HTML checks passed on Worker eba7b94b-ebdf-4a4b-bad9-32ccb234860a, main 72a55e3, including direct and repeated admin login. The 102 URLs in the live sitemap passed GET checks. These checks cover the served HTML only.
- Scanner staging candidate d5430d97-7b97-4c20-a25e-da6f2bd666c7 changes the client only. Seven browser checks and simulations at 320, 390 and 768 pixels passed with mocked admission decisions. Keep offline admission disabled. Roll back to the previous version above if camera behaviour regresses.

### Integrated source and retained Worker

- Verified e809112 on Cloudflare d5430d97-7b97-4c20-a25e-da6f2bd666c7. The live scanner matched the built script byte for byte. Live HTML and JavaScript passed simulations at 320, 390 and 768 pixels. Only simulated verification responses were used. Gate API changes and database enforcement require a separate coordinated release.
- Combined the previously isolated database and checkout work with the live approval and public routing changes. Fixed stale fixtures for two VIP tickets, a saved prepared order and a booking reference. Updated tests preserve the price review and private reference checks. Across the changed Vitest files and reruns, 384 passed and 13 database-dependent cases skipped. The separate discovery language suite passed 42 checks. The full repository run was interrupted under resource contention. The isolated driver construction and five journal tests passed.
- The 30 December production release still uses the retained application and the original database. The integrated source must be validated with the production renderer bindings, installed-app assets and recoverable ledger before replacing that application. Do not point existing sessions at an empty schema.
- The production Next.js build completed with general news disabled. TypeScript and all 162 static page builds passed. ESLint found no remaining errors in the changed files after targeted reruns. Existing warnings remain. This build does not establish live database access.

### Private exports in the retained Media workspace

- The retained Worker staging script bundles the same ImageCleaner component on a separate page under /admin/photo-tools. The Media panel links there when the embedded cleaner is absent. Access requires approval plus a currently valid owner or gallery staff session. A missing directory response fails closed.
- The document disables network connections, framing, external scripts and form submissions. Files stay in browser memory. Staff must keep their originals and any required permission or credit records. Re-encoding may alter quality and does not guarantee removal of invisible labels or detection signals.
- Local Worker and Chromium checks tested an anonymous redirect, a rejected POST, a simulated owner session, 50 JPEGs at 320 pixels, ZIP contents and EXIF removal with no outbound requests in the photo page. Separate tests covered staff permission failures. Authenticated production use and physical phones remain unverified. Prior Worker d5430d97-7b97-4c20-a25e-da6f2bd666c7 is the rollback point.

## Control Room mail

[Mail studio](../mail-studio.md) covers owner access, provider authorization, branded signatures, alias setup and group delivery checks.

### 31 December · resumed goal / mobile and retirement checkpoint

- **01. A5 reference recovered and inspected.** The supplied original is a two-sided A5 print artwork. Front: official magenta/purple, orange/white lettering, two hosts Eugine Micah and Lucy Ogunde, "From Potential to Purpose", 12 talent categories and schools/partner calls to action. Back: flagship from KES 250,000, quote by size/location/scope; mentoring, talent, school-approved tree planting, live entertainment, staging, production/security, coverage, awards and Color Blast. Contact shown: official site and company email/booking phone. These are the reference, not proof of every future booking, endorsement or logo permission. Do not publish speculative school dates or replace the approved artwork with an invented design. The full 21-row register remains open pending evidence on each gate.
- **02, 04.** Baseline GitHub main e2134557; active public Worker 2c1219dc-14b2-449d-bbaf-0fc602450daa, 23 retained modules and 62 bindings. The baseline retained production differs from the full repository build. GET-only live sitemap check: all 102 listed pages returned 200 and no old news target matched the pre-existing check. Events and products JSON returned 503, whereas liveness still responds. Existing recovery evidence points to provider capacity: keep orders, tickets, pending settlements and credentials intact. No switch to the empty candidate database.
- **05.** News, blog, editorial policy and three retired cron endpoints already returned 410; old jobs/careers/newsroom returned 404, and the old Corrections page remained available. New route guards explicitly return 410 for retired jobs/careers/newsroom URLs and route Corrections to the live general contact desk. Protected records remain untouched. Keep first-party tour media and Urban News host portfolio separate from general editorial publishing. No destructive cleanup.
- **04, 15.** Scheduled Search Console work was formerly called 96 times a day even though its handler only runs four times; selector now preserves four attempts, and the four essential jobs still run 96 times each, saving 92 self-requests/day with ordinary 5/15-minute triggers. No existing payment or email retry jobs removed. Test both schedules and manual invocation.
- **08, 16.** Public data deletion instructions add a direct contact path for requests, not an automated callback. Do not claim data was deleted without review or collect secrets. Facebook and Instagram authorization remains a separate owner-only task.
- **18.** Mobile investigation found duplicate standalone viewport normalization, unbounded-by-bytes service-worker caching of media/range responses, and construction of the whole feed's media DOM before displaying four posts. New runtime limits offline cache to 48 known-size entries (2 MiB per resource, three concurrent queued writes), skips media, ranges, RSC and private routes, avoids competing viewport normalization, builds four feed cards per requested batch, and disables feed autoplay for coarse-touch, low memory, reduced motion and data saving. Tested with a 100-post fixture at 320/360/390/768 CSS px and mocked service worker/viewport scenarios. Real-device install and actual iOS Safari/Android wrapper checks are still open. This release does not prove all native app crashes resolved. Also prepared a source-only hero component that defers video download and playback on touch/low-memory/data-saving/reduced-motion devices, preserving desktop animation. Mocked React/Chromium passed phone, desktop and reduced-motion playback; the retained hero chunk is not yet deployed, pending a coherent renderer build.
- **20.** Production release must preserve the retained app, current mail/social owner-only modules and all bindings. Do not replace the database with new empty schema. Verify deployed asset bytes and release marker, routes, current auth guards, recovery headers and readiness; record deployed version and rollback target separately.

### 31 December · verified release

- Source PRs [209](https://github.com/eugineous/urban-gang-tour-/pull/209) and [210](https://github.com/eugineous/urban-gang-tour-/pull/210) merged to main. Live content release a6619dbb-46b6-4ee4-b73b-1db9d66f1a06; settings-only release b21da052-e041-4ddd-a247-e84186a9e8a1 at 100%. All 62 previous bindings and 23 modules preserved. Rollback content target 2c1219dc-14b2-449d-bbaf-0fc602450daa; settings-only rollback a6619dbb-46b6-4ee4-b73b-1db9d66f1a06. Source and retained public runtime assets matched byte-for-byte; installed release marker ugt-installed-app-20261231-1. No real order, external message, ad, subscription or payment dispatched.
- **05, 06, 18, 19.** Post-release sitemap: all 101 current canonical entries passed anonymous GET and retired-link checks. Actual production with verified HTTPS, isolated Chromium at 320/360/390/430/768/1280 CSS px: 12 routes each (Home, Events, Gallery, Shop, About, Book, App, Cart, Checkout, My Tickets, Privacy, Data Deletion), 72/72 HTTP 200, no root overflow or uncaught JS errors. Separate WebKit engine with an iPhone 13 390px device profile: 10/10 Home, Events, Gallery, Shop, About, Book, App, Cart, Checkout, My Tickets returned 200 with no overflow or uncaught errors. Media and third-party requests were blocked and service workers disabled for these deterministic layout tests; standalone upgrades, actual playback, physical Android/iOS, accessibility/Lighthouse and write flows remain open. Static content response does not establish actual catalogue availability.
- **04, 11, 13.** Live events and products still return 503; a new recovery watch is scheduled privately. Existing provider's transfer limit is the blocker; do not move or re-seed production records. Cloudflare aggregated metrics attribute earlier account-wide KV write overages to a separate job-agent namespace; UGT media namespace had reads only in the sampled period. The old job service has been paused. UGT's recent successful fetch CPU P95 exceeds the free-plan 10 ms per-invocation nominal limit. Free-tier readiness is not verified; prioritize profiling heavy public renderer routes and routing immutable assets efficiently without removing signed/authorized access. Do not downgrade solely on request count. Billing access was not granted, so actual plan/cost was not verified. No paid service enabled.
- **16.** Query-string redaction now enabled in Cloudflare observability to reduce exposure of OAuth and transaction parameters; invocation logs remain enabled at full sampling, traces at 10%. All binding types/names were unchanged. The data deletion page is 200, no-store/no-transform, no-referrer and restrictive CSP, with no automatic deletion or tracking code. Old Corrections redirects to the contact desk; archive records preserved.
- **14, 15.** Facebook Page Social Operator now supports owner-authorized inbox, reviewed public comment replies and text/link posting, using a separately configured encrypted Page token. Existing Instagram DMs preserved. Mocked provider and gateway-browser tests passed 320/390/768/1280. Anonymous Mail/Social/callback requests redirect to approval, no provider session tested. Meta app configuration still needs the Page messaging/content permissions and owner authorization; no claim of live Facebook or Instagram connectivity. This is not an autonomous public publishing permission.

### AI Operations continuation after Dot checkpoint 672f527

Reviewed 16 non-merge changes since 8afa7ee. Retained owner session approvals, Mail Studio revisions, school prospects, newsletters, Instagram and Facebook tools, mobile reliability work and redacted query logging. Extended the existing AI Operations runtime only. See [AI Operations](../ai-operations.md) for activation and limitations. Rechecked both public catalogue APIs and observed HTTP 503. No database migration or live messaging performed.

### 31 December · shop discovery and data access

- **01, 03, 04.** The A5 findings are in the 31 December reference checkpoint. Supabase management reported a healthy project with no tables in public or urban_gang. The primary products and events APIs still returned 503. No cutover, new stock, payment tests or hosted database writes.
- **13, 18, 19.** Mobile shop header condensed. View designs opens the lookbook on a catalogue failure and normal shop navigation returns after the error clears. The local browser regression covers 320, 360, 390, 768 and 1280 pixels. Checked the lookbook, cart and saved-design destinations via anonymous GET. Prices and purchase controls remain subject to inventory verification.
- **20.** Rebased the release on Dot's WhatsApp and Instagram integration at bc7f77d. Candidate 9a6fbd24-c730-4768-ba0e-78dc86a7cf55 replaces installed-app assets and bridge only. Rollback version cdd88de4-2870-4538-80a4-a5f7f0f70874. No live social actions.

### 31 December · direct contact and school enquiries

- Contact opens with phone, WhatsApp, email and separate paths for general messages and event planning. Programme links retain the booking form. Switching paths preserves input in the current page. Failed general enquiries offer an explicit clipboard action for manual email.
- Chromium checked the school link and unchecked consent fields, preserved message, simulated 503, copy action, retry with the same request ID and simulated Meta consent behaviour. No messages sent. Browser coverage uses anonymous GETs with writes intercepted in scripts/check-school-contact.cjs. Live delivery still needs a functioning backend.
- Cloudflare candidate f817a777-c0f7-4195-8127-5d164e74be29 changes only the installed-app bridge and assets. Previous version 9a6fbd24-c730-4768-ba0e-78dc86a7cf55.

### 31 December · recovery integrity checks

- **03, 04, 11, 18.** PostgreSQL 17.12 disposable encrypted restore passed with 200 synthetic orders, 100 tickets and 10,000 gallery rows. With identical customer rows, the comparison rejected a missing partial unique payment index, missing and unvalidated ticket relationships, nullable order totals, disabled gallery row security and a policy allowing unpublished photos. Restoring each protection returned the comparison to a match.
- Production readiness still returned 200 for the runtime and 503 for both catalogues. No production database was changed. Real recovery still needs readable primary records or a verified backup, followed by an isolated comparison and reconciliation.

### 31 December · catalogue alerts in AI Operations

- **04, 15, 20.** Scheduled website checks now validate the public catalogue response and distinguish empty listings, invalid payloads and HTTP failures. Only counts and fixed status text enter the watch. Opt-in and department pauses still apply. Tested 320px rendering, Worker OAuth and mocked mail delivery, nine watch and readiness checks and the Facebook OAuth fixture. No real messages.
- No recognisable database archive in the project files or names of 297 keys in the two tour KV namespaces. No key values read. R2 inventory unavailable. Both live catalogue reads returned HTTP 503.
- Reviewed Dot PR 213 and rebuilt the candidate from its live version 7b3b64bc-25a5-4d22-aef2-62b88dd5cf0e. Only the AI Operations bundle changes in 4367c302-625f-468d-864e-8708858d0261.

### 31 December · ticket availability during outages

- **10, 11, 13.** Reproduced the closed-sales heading following an unsuccessful event read. Added a localised availability warning for the retained checkout shell and corrected the source component for future builds. Retry still uses the original event selection. Existing payment references and support links are preserved.
- Browser regression on anonymous checkout with all writes blocked simulated 503 and then a confirmed closed event. Checked 320, 390, 768 and 1280 pixels. Saved basket regression verified two matching photos and variants and a KES 4,500 total after fixture recovery. Six commerce copy tests passed. No charge, sale or live event created.
- Reviewed Dot PR 214 and ran the Facebook fixture. Candidate 1375e95a-267a-4009-b638-5c8e1425f0d8 retains the live Worker modules from 14f9311c-e266-49d9-af99-d6d82e5747f8 except the installed bridge and assets. The full framework build remains separate. Catalogue records still require recovery.

### 31 December · parallel Control Room workspace improvements

- Finance navigation takes priority; the owner summary reads the existing private ledger and keeps confirmed cash separate from proposed costs, unresolved evidence and profit. No new database binding, storage write, or fabricated figure.
- Ticketing and commerce summaries classify the bounded existing order views by source and category. Unknown, mixed and incomplete records are not silently counted as zero. Paystack merchant-level evidence is separate from company revenue.
- Communications, Social and AI Operations display recent retained work and activity with source limitations, timestamps, permissions and provider acceptance distinct from delivery. WhatsApp operations remain paused.
- Document vault register, search, pagination, duplicate retry and partial-data safeguards preserve the original records. Legacy navigation resets stale warnings and does not mask hidden panels.
- The workspace status endpoint reads only sources relevant to the selected workspace; background refresh is visible-tab provider-only. Ticketing/Commerce avoid duplicate daily ledger calls. Existing owner checks, no-store and CSP retained.
- Ten local regression scripts passed, using synthetic data, source rendering, DOM fixtures and mock provider/storage calls. Physical mobile rendering, complete live database data and full production transaction reconciliation remain separate verification gates.
- Provider quota recovery is still required for database-backed metrics. No source database cleanup, migration, binding cutover or real payment occurred in this patch.

### 31 December — conversation desks
- Owner-only Social Operator now separates four authorized Meta accounts and loads live, account-scoped provider conversations on demand. Cursor and thread references are sealed and session/account bound. Instagram detail is limited to the provider's latest 20. Loaded counts are not lifetime totals; no conversations returned does not prove a native inbox is empty.
- New exact operator attempts are encrypted in the existing 30-day dispatch record and shown only inside their matching conversation. Historical outbound messages are not attributed to Dot without evidence. Provider acceptance remains distinct from delivery. Original reply approval, latest inbound/24-hour check, 50-per-day combined cap and unknown outcome safeguards remain.
- Mail Studio Conversations view adds provider-supplied sender/recipient/time, exact Gmail thread (latest 40), Zoho exact correspondent history, latest sent message, verified school contacts and retained job metrics.
- No messages sent as part of coding/testing. Batch New Year greetings may only be prepared for eligible live inbound conversations; old contacts outside standard 24-hour window are not automatically contacted. No WhatsApp, payments, billing, DB migration, or unverified totals.
- Independent source review; mocked social/owner safeguards, Facebook publishing/reply, Instagram reply, schedule/webhook and mail provider/history/presentation/navigation tests. Physical/mobile browser and actual API validation remain separate verification.


### 31 December – 1 January (EAT) · audited Control Room reliability releases

- [PR 241](https://github.com/eugineous/urban-gang-tour-/pull/241): separately consented finance MCP read/preview/apply tools with one-use digest/revision checks. Fourteen synthetic integration checks passed; private connector installation/owner grant and live import were not verified. No financial movement.
- [PR 242](https://github.com/eugineous/urban-gang-tour-/pull/242): decoded mail preview entities once; literal MIME plain text retained. Five actual service fixtures passed. No real mail accessed or sent.
- [PR 243](https://github.com/eugineous/urban-gang-tour-/pull/243): encrypted comment attempt metadata, exact attempted reply, actor and provider result; duplicate attempt guard preserved. Six Facebook/Instagram synthetic service tests passed. Provider acceptance is not public visibility or delivery.
- [PR 244](https://github.com/eugineous/urban-gang-tour-/pull/244): failed ticket-count source stays unavailable; dashboard does not fabricate complimentary zeros. Owner v2 session management fails closed instead of claiming legacy database rows revoke other devices. 21 unit tests, six Node checks, and 14 compiled UI fixtures passed; no actual session revoked. Full cross-device registry remains a separately tested, nonactivated candidate.
- [PR 245](https://github.com/eugineous/urban-gang-tour-/pull/245): document preview hides stale HTML/totals, preserves input, shows retry and distinguishes verified zero. Actual preview-failure/retry synthetic fixture and 15 compiled UI checks passed. No real document generated.
- [PR 246](https://github.com/eugineous/urban-gang-tour-/pull/246): redundant outer logo/title suppressed only when native brand exists; intrinsic icon/logo dimensions, navigation and logout preserved. Three synthetic navigation/brand/access checks passed; physical-device layout not established.
- [PR 247](https://github.com/eugineous/urban-gang-tour-/pull/247) and [PR 248](https://github.com/eugineous/urban-gang-tour-/pull/248): Magazine is a visible publishing tool; legacy newsroom remains an archive. Client and exact compiled backend fail closed on missing/malformed buyer counts; backend preserves authorization and guarded deletion SQL. 32 unit/API tests, 16 compiled UI fixtures and three compiled-route checks passed. No live sale, issue publication or deletion tested.
- [PR 249](https://github.com/eugineous/urban-gang-tour-/pull/249): while existing scheduled checks are enabled, one explicitly reply-authorized social account is reviewed per 30 minutes, bounded to up to two recent threads and two recent comments on the latest owned post. Pending review only; scope, pause, revoke and duplicate safeguards retained; no personal message text copied. 23 combined Node tests, compiled alarm fixture, mocked Worker and exact synthetic UI checks passed. Three browser suites could not launch in this environment. No actual provider reply sent or production queue count verified.
- Release evidence: all above deployed individually with hash/byte-verified module overlays, active 100% Cloudflare releases, existing assets/62 bindings preserved (one narrowly scoped compatibility module added in PR 244). Last verified at 00:44 EAT: release cdfdc6f8-6bd7-4f33-8b52-983d86be0195; homepage and health 200, protected routes redirect or reject anonymous access. Physical phone, real authenticated writes/publishes, payments and complete database-backed results are not certified.
- Remaining critical gates: recover and verify original database, encrypted consistent export/restore including roles/grants and payment reconciliation, verified provider migration, actual connector installation and selected-account consent; safe production staging for atomic Budgeter and complete owner-session registry. Database-backed public catalogue remained HTTP 503 in the 00:26 EAT bounded read. Do not mark any full plan requirement complete on UI deployment or these fixtures alone.

### 1 January · retiring the legacy Control Room and gallery; bounded photo library

- [PR 250](https://github.com/eugineous/urban-gang-tour-/pull/250): Budget Sheet document layout reflows at 320, 360, 390 and 768 pixels, with labeled fields and a 44px remove control. Sixteen compiled UI fixtures and TypeScript passed. Physical-device testing remains outstanding.
- [PR 251](https://github.com/eugineous/urban-gang-tour-/pull/251): gallery API and native SSR paginate at 40+1 with a stable cursor and exclude removed, blank and draft records. Failed reads show unavailable rather than empty. Actual SQL exercised on 10,000 synthetic PostgreSQL records; 14 unit tests, retained SSR fixtures and TypeScript passed. Live photo/video gallery rendered an honest outage notice; invalid cursor returned 400 and valid cursor returned 503. This is not evidence that historic images have been restored.
- [PR 252](https://github.com/eugineous/urban-gang-tour-/pull/252): native image sitemap scans bounded 250-row keyset batches until 1,000 eligible unique canonical URLs, with all-or-nothing failure. Five source tests, four retained closure checks, TypeScript and PostgreSQL fixture passed (9,997 eligible rows; 1,000 selected in four batches). No real transfer savings measured yet.
- [PR 253](https://github.com/eugineous/urban-gang-tour-/pull/253): exact retained sitemap runtime parity removes retired news archive requests and references to the removed static news collection and exactly 24 retired historical product IDs; three compiled/source checks, live XML verified. No underlying financial or gallery record deleted.
- [PR 254](https://github.com/eugineous/urban-gang-tour-/pull/254): new Control Room navigation and search no longer link to retired dashboard, newsroom, duplicate inbox or paused WhatsApp setup. Magazine, announcements and essential workspaces remain available. Exact workspace runtime and navigation/owner gating checks passed.
- [PR 255](https://github.com/eugineous/urban-gang-tour-/pull/255) and [PR 256](https://github.com/eugineous/urban-gang-tour-/pull/256): authenticated former Dashboard, legacy/renderer overrides, unknown or conflicting view parameters canonicalize to the new owner console or an allowed operational destination; retired editorial routes map to Social and former Inbox maps to Mail Studio. Native owner Home, browser navigation and staff permission separation preserved. Five owner-gate route checks, 20 unit tests, 22 actual compiled UI fixtures and TypeScript passed. Anonymous live route responses expose login only; unauthenticated /api/admin/me returns 401. No real owner-login production test and no claim that all legacy implementation files are removed.
- [PR 257](https://github.com/eugineous/urban-gang-tour-/pull/257): public /gallery/urban-news and child routes return 410; the four gallery listings no longer link to the retired collection. Routing regression, unit test and exact compiled closure fixture passed; live GET/HEAD/child and four listings verified, health 200. Historic underlying assets retained privately, no irreversible deletion. Magazine and remaining galleries unaffected.
- Latest verified production: main bf9627f72ec0bb945f81f470b2863f8e615f2b22, active 100% Cloudflare version 102a949e-223d-4d96-9e82-c354bdd346f7, 50 modules and 62 inherited bindings preserved. Anonymous health and release 200 at 02:26 EAT, event/product/photo catalogue reads 503. No live database restore, owner authenticated mutation or social send verified.
- Outstanding: 19 protected direct-entry operational tabs still use the retained framework fallback (Bookings, Orders, Website, Comms, Admins, Security, System, Events, Products, Gallery, Payments, Contacts, Suppliers, Payouts, Expenses, Pipeline, Promos, Campaigns, Checklists). Replace individually only after native UI success/failure, scope, navigation, accessibility and synthetic write checks; do not remove protected operating pages or records. The staff-scoped interface remains separate. Budgeter atomic-write and V3 session registry candidates require fresh exact staging, backup/recovery and authenticated release gates before activation. 
- Owner directed continued autonomous sequential completion, verified updates after each meaningful finished fix, and monthly reports. Monthly reporting scheduled for first day of each month. Next database recovery checkpoint is after the expected 03:00 EAT quota reset. No empty secondary-db switch, unauthorised messages or paid plan.

### 1 January · recovered reads, native operating pages and payment integrity

- [PR 258](https://github.com/eugineous/urban-gang-tour-/pull/258) recorded the preceding evidence. [PR 259](https://github.com/eugineous/urban-gang-tour-/pull/259) fails closed before decryption/restoration if the explicit expected database name is wrong, source/destination preflight is unavailable, or the destination already contains application objects. Five command fixtures and actual isolated PostgreSQL WASM schema/identity cases passed. No production backup or restore was made.
- [PR 260](https://github.com/eugineous/urban-gang-tour-/pull/260) direct owner Bookings, Orders and Website: independent verified loading states distinguish failure from real empty; stale reply/comp-ticket actions guarded; draft/publish confirmations tested through actual compiled UI with simulated responses. Events and Products failure/loading guards are present in native internal navigation. Source 39 focused tests, TypeScript, 22 existing compiled UI fixtures, six Bookings/Orders, three Events/Products and Website permission/read/save fixtures passed. Live direct assets byte matched and anonymous page routes displayed login only; API denied unauthorized access.
- Jan 1 after capacity cycle reset: all five bounded public runtime/catalogue checks returned HTTP 200. Events and Shop rendered without outage copy. Actual authorized Neon primary console verified permanent Dec 31 snapshot still exists; metadata inventory and bounded exact selected-table counts succeeded without reading customer rows or changing data. Public photo count remains zero, not evidence of deletion or complete photo recovery. Encrypted consistent source export, independent restore/compare, provider target compatibility, roles/grants and Paystack reconciliation still outstanding. Project usage dashboard displayed zero after reset; considered counter reset/lag, not a measurement of actual disk or transfer. No cutover.
- [PR 261](https://github.com/eugineous/urban-gang-tour-/pull/261) exact compiled gate/entitlement update preserves allocated partial-refund admission and atomic one-time scan while rejecting refund-review orders. Surplus or malformed historical ticket positions are review, never blindly ready or re-minted; no deletion/rewriting existing tickets. 22 source cases, independent retained gate/readiness/replay/new-mint closures, reversible eight-anchor overlay passed. Actual protected gate shell and 405 wrong method, health 200. Old browser gate reason wording remains generic invalid pending asset parity, not real scan validation.
- [PR 262](https://github.com/eugineous/urban-gang-tour-/pull/262) durable volume fixture rerun against corrected source for 5,000 and 10,000 simulated one-ticket buyers. Unique codes, exactly one accepted scan each, duplicate scans denied, no oversell in fake DB model. Partial refund/cancelled/forged/unauthenticated and refund-review/surplus tests passed. Exact simulated statement totals 340,048 / 680,028 include replays. This is not production latency, concurrency or free-tier approval.
- [PR 263](https://github.com/eugineous/urban-gang-tour-/pull/263) direct owner Communications and Events: removed legacy WhatsApp broadcaster/link, retained appropriate Mail/Social/announcements/subscriber controls. Owner settings fail closed, read/recheck/save/readback with draft retained; not atomic multi-user compare-and-swap. Event category projection distinguishes old missing column from assigned or explicit null, no schema write. Actual PGlite SQL fixture, integrated compiled Comms/Events synthetic reads/writes and scope/history checks, existing 39 unit and 22 compiled regressions, TypeScript and 19 exact compiled route checks passed. Products direct fallback remains until safer restore change. Live Comms/Events anonymous login only; assets exact and health 200.
- [PR 264](https://github.com/eugineous/urban-gang-tour-/pull/264) documents secure source profile, encrypted temporary storage, independently consistent recovery point, PG17-to-18 compatibility and target guard. No secrets or customer records placed in Git. [PR 265](https://github.com/eugineous/urban-gang-tour-/pull/265) documents stale public renderer/asset generation gap: raw Events/Shop HTML retains legacy newsroom links; source current navigation and installed compatibility nav are correct. Independent Shop Worker uses a different old static layout. Strict SSR/hydration parity test staged; full compatible server/assets rebuild required, not concealment-only shim. Historic data and Magazine preserved.
- [PR 266](https://github.com/eugineous/urban-gang-tour-/pull/266) one authorized payment-status SELECT includes attempt and paid-only delivery evidence in a single snapshot. Existing strong receipt/admin/ownership scope retained; only known obsolete schema/access errors fall back to historical diagnostic reads. Actual isolated PgSQL source/compiled fixture five pending plus one confirmed = six statements instead of 15. 30 focused tests and TypeScript passed. Exact retained overlay preserves prior gate/category repairs. Live missing reference rejected 400, health 200. 10,000 six-poll model 60,000 statements versus 150,000, not measured real traffic. Slow mobile money, checkout, gate and terminal-state workload remain over budget and require further work; never cache unverified payment status.
- Latest verified production active 100% version d1f70db4-59dc-4b54-86b1-4d3f1abaf196, deployed code main 7c9cdca81626f7b3064ad8bc274a7d0f6dae6309. Worker hash 16a96a4b3b4dcd0dffb094f42ce18a32ef8c9ef050b0cde7a3cc25f67e705831; direct owner runtime d1e74d4d29bb5b097a09c6fa6e5d4da6e230821b3c6bf489079e144677c9952c; asset generation fb14caf187cab114b098, JS/CSS actual GET matches. 50 modules, 62 inherited bindings, existing assets preserved. Prior safe rollback 6d02a8a4-596e-4878-8212-5a453451d82d. No actual email, social send, payment, refund, scan, accounting write or owner-session revocation in these releases.
- Outstanding 14 protected direct-entry routes: Admins, Security, System, Products, Gallery, Payments, Contacts, Suppliers, Payouts, Expenses, Pipeline, Promos, Campaigns, Checklists. Full sparse-suite run before these releases: 4,128 passed, 170 failed, 353 skipped; environmental missing browser and omitted public assets/workflows plus stale legacy expectations and other defects. Public assets/workflows now included on next suite; browser install blocked with HTTP 403, no physical device certification. Continue separating real defects, obsolete expectations and environment failures rather than claiming full test pass. Actual source connection/export and private social MCP activation remain blocked, no claim of live reply or full migration.
