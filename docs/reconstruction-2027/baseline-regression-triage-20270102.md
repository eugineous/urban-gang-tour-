# Baseline regression triage — 2 January 2027, 02:32 EAT

Evidence: exact pre-approved-batch baseline GitHub Actions [run 53198919249, job 164741304229](https://github.com/eugineous/urban-gang-tour-/actions/runs/53198919249/job/164741304229), source 48362b75. 4,585 passed, 44 failed, 359 skipped; the utility-navigation candidate reproduced the same 44 hierarchical failures. The approved 55 production browser views passed separately. These are **historical baseline failure observations**, not a new run on current main and not proof of live failure or resolution. Classification covers all 44 recorded assertions, no tests disabled or source changes.

## Retirement-linked assertions (24)

Expectations refer to retired newsroom feeds, routes, notification chrome or publishing schedules. This is a triage category, not proof every underlying failure is harmless; replace only obsolete expectations with negative-retirement and retained-route assertions, preserving archive and security controls.

- `__tests__/urban-news-browser.test.ts` — keeps news controls within Android’s real wide-layout phone viewport
- `__tests__/news-desk-read-side.test.ts` — stories without a photo are listed with the first-party story card / shows chart and engine posts that have no image
- `__tests__/news-desk-read-side.test.ts` — stories without a photo are listed with the first-party story card / keeps a real photo and never lists a superseded story
- `__tests__/news-desk-read-side.test.ts` — chart guard (until the chart lane publishes only on a change) / collapses chart stories by artist within a week and caps them per page
- `__tests__/news-desk-read-side.test.ts` — one story per event on the fronts / collapses a brief and a chart story about the same Apple track, keeping the newest
- `__tests__/news-desk-read-side.test.ts` — one story per event on the fronts / collapses the two Sawe briefs that cite each other
- `__tests__/news-desk-read-side.test.ts` — one story per event on the fronts / does not merge two chart songs that only share a listing page
- `__tests__/r23-breaking-bar-header.test.ts` — BREAKING bar placement / renders inside the fixed/sticky site header, after the header content
- `__tests__/r6-news-sitemap.test.ts` — is listed in robots.txt
- `__tests__/r6-news-story-seo.test.ts` — Release 6.1: imageless chart stories / names the same card in the image sitemap and RSS, and a photo story keeps its photo
- `__tests__/r6-push-prompt.test.ts` — header bell / sits in the header actions of the site header
- `__tests__/r6-pwa-manifest.test.ts` — web app manifest / has a stable id, a dual newsroom and events description and standalone display
- `__tests__/r6-pwa-manifest.test.ts` — web app manifest / offers Breaking, Events and My Tickets shortcuts to real routes
- `__tests__/r61-navigation-alerts-entry.test.ts` — phone path to Breaking News alerts / puts the alerts entry with the reader's account rows in the drawer, before About & help, and closes the drawer when it opens the panel
- `__tests__/r61-navigation-alerts-entry.test.ts` — phone path to Breaking News alerts / server HTML carries no alerts entry, so nothing promises alerts before /api/push/config answers
- `__tests__/review-newsroom-seo.test.ts` — #14/#32 the sitemap lists /news once, the two other editions, and no redirecting ?country URLs
- `__tests__/urban-news-browser.test.ts` — keeps public news states, filters and five real destinations usable at 320px
- `__tests__/urban-news-browser.test.ts` — keeps public news states, filters and five real destinations usable at 360px
- `__tests__/urban-news-browser.test.ts` — keeps public news states, filters and five real destinations usable at 390px
- `__tests__/urban-news-browser.test.ts` — keeps public news states, filters and five real destinations usable at 430px
- `__tests__/urban-news-browser.test.ts` — keeps the actual header and dock usable in all six languages on a320px phone
- `__tests__/urban-news-public.test.ts` — new public news journeys / leads the dock with news, then events, Home, shop and tickets
- `__tests__/urban-news-publisher-cron.test.ts` — scheduled workflows / keeps the publisher as a manual fallback with the required guard rails (the Worker is the clock)
- `__tests__/urban-news-publisher-cron.test.ts` — scheduled workflows / leaves only the throttled source-refresh fallback on a GitHub schedule and never double-schedules urban-news

## Active business and accessibility contracts (8)

Highest priority. Personalization returns 400 rather than 200; catalogue schema-repair tests return 503 rather than 200 (do not auto-create schema or weaken fail-closed behavior just to pass); booking and opportunity browser fixtures time out; cart Back fails to restore within test; JSX control audit exits nonzero; 200px source storefront header has a measured 39.875px brand target against its 44px contract. Reproduce isolated on current source and confirm actual live behavior where read-only. Do not perform real bookings, stock, payments or privileged writes.

- `__tests__/admin-personalization-contract.test.ts` — administrator product printing opt-in / commits the recorded fulfillment state, history and completion decision together
- `__tests__/catalog-availability.test.ts` — initialises and retries a missing catalogue schema (42P01) once
- `__tests__/catalog-availability.test.ts` — initialises and retries a missing catalogue schema (42703) once
- `__tests__/interface-language-customer-forms.test.ts` — recovers an interrupted mobile booking and restores the confirmation without reposting or storing the brief
- `__tests__/opportunity-browser.test.ts` — routes public briefs to a reviewed, private opportunity without an automatic lead write
- `__tests__/product-direct-buy.test.ts` — restores usable purchase controls after browser Back without replaying the saved cart
- `__tests__/shared-controls.test.ts` — checks all JSX surfaces for empty targets, ambiguous native submits and unsafe new windows
- `__tests__/storefront-shell.test.ts` — keeps phone, tablet and zoomed-phone navigation light with one usable menu

## Current shell and renderer contract mismatches (8)

Historical tests refer to previous routing wrappers, removed Trivia, 14 navigation entries, dock markup/current route states and front-service selection. Compare to the new verified six-destination contract and actual Workerd boundaries before adjusting. Never remove security or checkout-routing assertions.

- `__tests__/events-private-renderer.test.ts` — keeps source routing integration inside the existing outer Trivia and security boundary
- `__tests__/international-readiness.test.ts` — actual translated welcome pages / keeps new routes discoverable, distinct and task-led
- `__tests__/mobile-app-interface.test.ts` — centres Home in the dock and keeps tickets and shop reachable
- `__tests__/mobile-app-interface.test.ts` — keeps ticket access active for guest and account journeys (/my-tickets)
- `__tests__/mobile-app-interface.test.ts` — keeps ticket access active for guest and account journeys (/account)
- `__tests__/mobile-app-interface.test.ts` — keeps ticket access active for guest and account journeys (/account/preferences)
- `__tests__/mobile-app-interface.test.ts` — keeps contact out of the dock and leaves no unrelated selection
- `__tests__/programme-routing.test.ts` — isolates public programme pages and keeps checkout and admin on the active service

## Sparse checkout asset mismatch (1)

Sparse baseline reports local /assets/pwa-192.png missing. Actual post-release manifest-linked five PNGs were separately fetched and decoded at declared sizes; keep full-asset CI checks, classify this as test-environment evidence rather than production missing image.

- `__tests__/r6-pwa-manifest.test.ts` — web app manifest / lists a separate maskable 512 icon and monochrome icons, all present at their declared sizes

## Motion/video behavior requiring fresh browser verification (3)

Timeout in autoplay and reduced-motion controls, initial delivery retry timeout. Re-test against current installed/mobile renderer and actual approved clips, including play/pause, reduced motion and network failure; no claim of physical Android or iOS verification.

- `__tests__/mobile-app-android-layout.test.ts` — autoplays muted visible clips in a gapless moving rail and pauses both motion and playback
- `__tests__/mobile-app-android-layout.test.ts` — lets a reduced-motion visitor manually play, pause and resume with the shared controls
- `__tests__/mobile-app-android-layout.test.ts` — recovers from an initial video delivery failure with one retry click

## Execution priority

1. Reproduce active business failures on current main using synthetic fixtures and preserve fail-closed payment, catalogue and role safeguards. Secure booking and later changes may have superseded older assertions; confirm instead of assuming.
2. Verify current 200px/small-screen interactive targets, motion controls and Back navigation; browser widths already passing visual smoke do not prove interaction or accessibility.
3. Update retirement-linked and route-contract tests only where explicit retired behavior is verified, replacing them with meaningful negative checks and retained functionality. Keep every active assertion and document why each changed.
4. Run full media-inclusive test suite without production credentials or writes; separately test physical handsets when available. Never call the project complete from baseline parity alone.
