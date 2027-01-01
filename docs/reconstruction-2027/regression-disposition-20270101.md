# January 1, 2027 full-source regression disposition

Baseline exact source `dd6205e6376b66d9c1396f39fd80a2494c111a6d` (root and public assets checked out, before prebuild synchronization). `npm test -- --maxWorkers=2 --minWorkers=1`: **4268 passed, 74 failed, 353 skipped**; 443 test files passed, 63 failed, 28 skipped (534 total). Vitest printed 100 failure blocks because some failures were suite-level and setup errors; the number of blocks is not a number of failed test cases. This register categorizes the actual failure blocks rather than treating all failures as bugs or all as obsolete. No protected production data or provider transactions were used.

- Browser execution blocked: an executable wrapper existed but the actual `/usr/lib/chromium/chromium` binary was missing. A browser launch failure is not evidence that the interface passed or failed its assertion. Physical devices not certified.
- Retired newsroom expectations: user directed removal of the general newsroom, job portal and old public news schedule. Do not restore them to turn tests green. Keep active privacy, event, ticket, booking, accessibility, financial and data retention requirements.
- Active-contract review: confirm exact current intended behavior, fix real defects, and update fixture expectations only when an explicit new requirement supersedes the old one. Do not weaken tests.
- Source repairs PR287 (342 JSX files, zero static findings, 8 target assertions, TypeScript) and PR291 (22 target assertions, TypeScript) tested in source only, not public live assets. PR289 corrected two fixture contracts with existing semantic and stronger bound assertions. Manifest icon fixture passed after asset sync. The original full suite has not been rerun after these changes; do not subtract from 74 or claim a new total.

## Browser execution blocked (43 failure blocks)

- `__tests__/account-guidance-language.test.ts` [ __tests__/account-guidance-language.test.ts ]
- `__tests__/account-security-browser.test.ts` [ __tests__/account-security-browser.test.ts ]
- `__tests__/customer-passkeys-browser.test.ts` > passkey controls in an intercepted canonical-origin browser
- `__tests__/gate-outcomes-browser.test.ts` [ __tests__/gate-outcomes-browser.test.ts ]
- `__tests__/guest-order-claim-browser.test.ts` [ __tests__/guest-order-claim-browser.test.ts ]
- `__tests__/guest-ticket-browser.test.ts` [ __tests__/guest-ticket-browser.test.ts ]
- `__tests__/guided-checkout-browser.test.ts` [ __tests__/guided-checkout-browser.test.ts ]
- `__tests__/instagram-reels-browser.test.ts` [ __tests__/instagram-reels-browser.test.ts ]
- `__tests__/interface-craft-browser.test.ts` [ __tests__/interface-craft-browser.test.ts ]
- `__tests__/marketplace-checkout-browser.test.ts` [ __tests__/marketplace-checkout-browser.test.ts ]
- `__tests__/menu-invitation-browser.test.ts` [ __tests__/menu-invitation-browser.test.ts ]
- `__tests__/mobile-app-android-layout.test.ts` [ __tests__/mobile-app-android-layout.test.ts ]
- `__tests__/news-preferences-browser.test.ts` [ __tests__/news-preferences-browser.test.ts ]
- `__tests__/payment-confidence-browser.test.ts` [ __tests__/payment-confidence-browser.test.ts ]
- `__tests__/payment-staff-browser.test.ts` [ __tests__/payment-staff-browser.test.ts ]
- `__tests__/private-consent-browser.test.ts` [ __tests__/private-consent-browser.test.ts ]
- `__tests__/product-direct-buy.test.ts` [ __tests__/product-direct-buy.test.ts ]
- `__tests__/pwa-floating-notice.test.ts` [ __tests__/pwa-floating-notice.test.ts ]
- `__tests__/shop-discovery-flow.test.ts` [ __tests__/shop-discovery-flow.test.ts ]
- `__tests__/site-search-browser.test.ts` [ __tests__/site-search-browser.test.ts ]
- `__tests__/storefront-shell.test.ts` [ __tests__/storefront-shell.test.ts ]
- `__tests__/ticket-panel.test.ts` > ticket panel in a browser
- `__tests__/urban-media-browser.test.ts` [ __tests__/urban-media-browser.test.ts ]
- `__tests__/urban-news-admin-r5-browser.test.ts` [ __tests__/urban-news-admin-r5-browser.test.ts ]
- `__tests__/urban-news-browser.test.ts` [ __tests__/urban-news-browser.test.ts ]
- `__tests__/urban-news-desk-browser.test.ts` [ __tests__/urban-news-desk-browser.test.ts ]
- `__tests__/brand-palette-browser.test.ts` > keeps primary hero actions magenta and secondary accent violet with readable white text
- `__tests__/gallery-stream-browser.test.ts` > bounds the phone photo grid, retries outages and rechecks earlier photos
- `__tests__/image-cleaner-browser.test.ts` > checks and exports 50 local images without uploading them
- `__tests__/interface-language-commerce.test.ts` > switches generated photo labels and authored captions without resetting the selected open image, focus, zoom or requests
- `__tests__/interface-language-commerce.test.ts` > retains filled forms, live errors, approved quote and stored attempt through six languages without transaction or effect replay
- `__tests__/interface-language-customer-forms.test.ts` > retains filled booking and login forms, consent, active errors and request identity through all native choices without resubmission
- `__tests__/interface-language-customer-forms.test.ts` > renders a fictional signed-in ticket wallet and actual tracking codes through six languages without crashes, data changes or extra requests
- `__tests__/interface-language-customer-forms.test.ts` > recovers an interrupted mobile booking and restores the confirmation without reposting or storing the brief
- `__tests__/interface-language-customer-forms.test.ts` > isolates contact drafts by tab and clears personal details on confirmation or expiry
- `__tests__/interface-language-discovery.test.ts` > changes language in mounted photo/film/gallery/reels/transcript/share surfaces without resetting media or focus
- `__tests__/interface-language-discovery.test.ts` > hydrates parsed directory/calendar SSR with text-only options and preserves real or unknown canonical filters through six locale switches
- `__tests__/opportunity-browser.test.ts` > routes public briefs to a reviewed, private opportunity without an automatic lead write
- `__tests__/pwa-operations.test.ts` > standalone offline document > keeps English native links usable with JavaScript enabled or disabled and every external asset unavailable
- `__tests__/pwa-operations.test.ts` > standalone offline document > uses only an explicit supported saved language and survives denied preference storage
- `__tests__/service-continuity.test.ts` > keeps completed visits searchable without presenting them as live inventory
- `__tests__/simple-footer.test.ts` > premium public footer > keeps the rendered contact action, native choices and preferences usable across phone, tablet and desktop
- `__tests__/tour-recovery.test.ts` > recovers the correct public photo, fixes fan links and restores the cart after an addition

## Retired newsroom expectation; no restoration (23 failure blocks)

- `__tests__/news-desk-read-side.test.ts` > stories without a photo are listed with the first-party story card > shows chart and engine posts that have no image
- `__tests__/news-desk-read-side.test.ts` > stories without a photo are listed with the first-party story card > keeps a real photo and never lists a superseded story
- `__tests__/news-desk-read-side.test.ts` > chart guard (until the chart lane publishes only on a change) > collapses chart stories by artist within a week and caps them per page
- `__tests__/news-desk-read-side.test.ts` > one story per event on the fronts > collapses a brief and a chart story about the same Apple track, keeping the newest
- `__tests__/news-desk-read-side.test.ts` > one story per event on the fronts > collapses the two Sawe briefs that cite each other
- `__tests__/news-desk-read-side.test.ts` > one story per event on the fronts > does not merge two chart songs that only share a listing page
- `__tests__/pwa-operations.test.ts` > PWA privacy and deliberate updates > offers Breaking, Events and My Tickets shortcuts
- `__tests__/r2-notifications-service-worker.test.ts` > service worker Breaking alerts > bumps the release so installed browsers pick up push handling
- `__tests__/r2-notifications-service-worker.test.ts` > service worker Breaking alerts > falls back safely for empty, malformed or off-site payloads
- `__tests__/r2-notifications-service-worker.test.ts` > service worker Breaking alerts > reuses a tab already reading Urban News, or opens a new window when none exists
- `__tests__/r23-breaking-bar-header.test.ts` > BREAKING bar placement > renders inside the fixed/sticky site header, after the header content
- `__tests__/r6-news-sitemap.test.ts` > is listed in robots.txt
- `__tests__/r6-news-story-seo.test.ts` > Release 6.1: imageless chart stories > names the same card in the image sitemap and RSS, and a photo story keeps its photo
- `__tests__/r6-push-prompt.test.ts` > header bell > sits in the header actions of the site header
- `__tests__/r6-pwa-manifest.test.ts` > web app manifest > has a stable id, a dual newsroom and events description and standalone display
- `__tests__/r6-pwa-manifest.test.ts` > web app manifest > offers Breaking, Events and My Tickets shortcuts to real routes
- `__tests__/r6-trust-pages-seo.test.ts` > defaults to a title that names both the newsroom and the events business
- `__tests__/r61-navigation-alerts-entry.test.ts` > phone path to Breaking News alerts > puts the alerts entry with the reader's account rows in the drawer, before About & help, and closes the drawer when it opens the panel
- `__tests__/r61-navigation-alerts-entry.test.ts` > phone path to Breaking News alerts > server HTML carries no alerts entry, so nothing promises alerts before /api/push/config answers
- `__tests__/review-newsroom-seo.test.ts` > #14/#32 the sitemap lists /news once, the two other editions, and no redirecting ?country URLs
- `__tests__/urban-news-public.test.ts` > new public news journeys > leads the dock with news, then events, Home, shop and tickets
- `__tests__/urban-news-publisher-cron.test.ts` > scheduled workflows > keeps the publisher as a manual fallback with the required guard rails (the Worker is the clock)
- `__tests__/urban-news-publisher-cron.test.ts` > scheduled workflows > leaves only the throttled source-refresh fallback on a GitHub schedule and never double-schedules urban-news

## Security behavior needs exact retest (2 failure blocks)

- `__tests__/control-approval.test.ts` > blocks legacy credentials and requires a single browser-bound code for the owner
- `__tests__/control-approval.test.ts` > pairs only after owner email verification and refuses reused authenticator codes

## Source repair verified, public release pending (1 failure blocks)

- `__tests__/shared-controls.test.ts` > checks all JSX surfaces for empty targets, ambiguous native submits and unsafe new windows

## Fixture correction verified (2 failure blocks)

- `__tests__/pwa-operations.test.ts` > PWA privacy and deliberate updates > only stores public assets and keeps its runtime cache bounded
- `__tests__/search-discovery.test.ts` > public search discovery > advertises current gallery collections and valid absolute, escaped image URLs

## Build preparation verified (1 failure blocks)

- `__tests__/r6-pwa-manifest.test.ts` > web app manifest > lists a separate maskable 512 icon and monochrome icons, all present at their declared sizes

## Needs active-contract review (28 failure blocks)

- `__tests__/international-readiness.test.ts` > actual translated welcome pages > keeps new routes discoverable, distinct and task-led
- `__tests__/mobile-app-interface.test.ts` > centres Home in the dock and keeps tickets and shop reachable
- `__tests__/mobile-app-interface.test.ts` > keeps ticket access active for guest and account journeys (/my-tickets)
- `__tests__/mobile-app-interface.test.ts` > keeps ticket access active for guest and account journeys (/account)
- `__tests__/mobile-app-interface.test.ts` > keeps ticket access active for guest and account journeys (/account/preferences)
- `__tests__/mobile-app-interface.test.ts` > keeps contact out of the dock and leaves no unrelated selection
- `__tests__/page-audit-r3.test.ts` > lists /editorial-policy and /corrections exactly once and never a retired alias
- `__tests__/page-audit-r3.test.ts` > gives each trust page its own title, description and absolute canonical
- `__tests__/page-audit-r3.test.ts` > server-renders the policy rules and real links
- `__tests__/r6-trust-pages-seo.test.ts` > cross-links the trust pages
- `__tests__/programme-routing.test.ts` > isolates public programme pages and keeps checkout and admin on the active service
- `__tests__/public-copy-clarity.test.ts` > plain-language public copy > keeps contact consent and browser drafts with direct submission
- `__tests__/public-copy-clarity.test.ts` > plain-language public copy > keeps direct contact access without a repeated footer invitation
- `__tests__/public-copy-clarity.test.ts` > plain-language public copy > keeps booking safeguards and does not describe an enquiry as a reserved date
- `__tests__/r2-home-nav-front.test.ts` > home sections > renders both hosts and the headline event in the hero (Release 3 moves recent events to the rail)
- `__tests__/r3-header-onboarding.test.ts` > desktop header > renders the Get Tickets pill, cart and My tickets as real links with the breaking slot after the header content
- `__tests__/r3-home-front.test.ts` > page order > server-renders hero, upcoming, gallery and shop in that order
- `__tests__/r6-trust-pages-seo.test.ts` > links About, Contact, Editorial policy, Corrections and Ownership from the footer
- `__tests__/r6-trust-pages-seo.test.ts` > gives /ownership its own title, description and canonical
- `__tests__/r6-trust-pages-seo.test.ts` > lists /ownership exactly once in the sitemap
- `__tests__/review-newsroom-edge.test.ts` > #9/#22 scheduled snapshot mirror reports why it failed > logs the actual error message
- `__tests__/scheduled-job-observation.test.ts` > reports failed scheduled HTTP responses without exposing their bodies or replaying jobs
- `__tests__/scheduled-job-observation.test.ts` > keeps all other natural dispatches when one transport throws, without raw errors
- `__tests__/scheduled-job-observation.test.ts` > bounds concurrent self-requests, registers each job with waitUntil and waits for all of them
- `__tests__/scheduled-job-observation.test.ts` > sends urban-news the publisher body on an off-slot tick and skips the 15-minute jobs and KV copy
- `__tests__/scheduled-job-observation.test.ts` > can hand HTTP job ownership to Node without turning off the public snapshot
- `__tests__/simple-footer.test.ts` > premium public footer > offers one booking invitation before the genuine discovery and help destinations
- `__tests__/tour-outreach.test.ts` > presents tour, hosts, brand and programme choices before the adult school enquiry

