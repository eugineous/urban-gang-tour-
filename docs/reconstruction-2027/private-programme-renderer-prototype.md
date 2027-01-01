# Private programme renderer prototype (source only, not deployed)

Base `dd6205e6376b66d9c1396f39fd80a2494c111a6d`. Only the exact two paths `/experiences` and `/experiences/schools` are candidates. Source inspection: `app/experiences/page.tsx` uses `Hub`; `app/experiences/[slug]/page.tsx` gets static entries and metadata from `lib/programmes.ts` and `Detail`; `app/_components/Programmes.tsx` uses static programme data and SchoolActions (share/print client-only). Do not expand to /about (RenderedPage reads event/website records), /events (readPublicEvents, sponsor inventory, JSON-LD), /gallery (DB media windows / Instagram archive), /shop (LIVE_CATALOGUE fallback only covers products), /checkout, crew, authenticated pages, APIs or webhooks. Homepage, parent layout, scripts, forms and links still need local runtime and browser review.

## Files and activation

- `programme-renderer-routing.mjs`: pure independent main helper `withProgrammeRenderer(live)` and private candidate `createProgrammeRenderer(app)`. Main helper NOT wired in this branch. Activation is strictly disabled unless actual main runtime string `UGT_PROGRAMME_RENDERER_ENABLED='true'` **and** valid 20-lowercase-hex `UGT_PROGRAMME_RENDERER_RELEASE` and `PROGRAMME_RENDERER` service binding are configured. Candidate accepts only canonical HTTPS GET/HEAD, exact pages and its own release namespace, no other APIs or routes. New HTML and static subrequests strip query, cookies, authorization, request body, RSC and other headers except explicit asset conditional/range fields. HTML response must be status 200, text/html, expected release marker, no Location/Set-Cookie; invalid result falls back to main. App-to-app asset responses require status 200/206/304/416, no Location and no HTML/RSC MIME for 200/206; Set-Cookie and Clear-Site-Data stripped. Known candidate asset failure returns 404/503, never an old HTML document disguised as JS. No operations or scheduled handler, no provider/session secrets.
- `programme-renderer.mjs` wraps the exact candidate `.open-next/worker.js`.
- `next.config.mjs` optionally derives release-specific `assetPrefix='/__ugt_r_'+NEXT_PUBLIC_UGT_PROGRAMME_RENDERER_RELEASE`. Invalid or conflicting Shop/Front renderer mode fails build; ordinary main build unchanged.
- `Programmes.tsx` candidate build uses ordinary anchor document navigation rather than Next Link; normal build unchanged. Main gateway strips incoming Flight headers/query and sends document-only candidate requests. On candidate failure while active, old-main fallback strips Flight headers/_rsc and preserves original main cookie/origin/query (credentials NEVER go to candidate). Candidate response is no-store. This layout expects normal browser fallback from an RSC request returning document HTML; physical/real browser tests required.
- `wrangler.programme-renderer.toml` intentionally non-deployable template, no config release var, no workers.dev, preview, route/domain, cron, queues, secrets, or DB bindings. Do NOT deploy it. If later authorized, choose unique immutable release Worker name and supply validated release var at runtime matching build. Separate asset set, no old main manifest replacement or provider changes.
- `scripts/check-programme-renderer-routing.mjs`: run with `node --test scripts/check-programme-renderer-routing.mjs`. Synthetic fixtures staged, not executed by read-only agent.

## Local and release gates (no production work authorized in this review)

1. Full source checkout; local fresh candidate build with unique 20-hex release id in `NEXT_PUBLIC_UGT_PROGRAMME_RENDERER_RELEASE`. New candidate's exact Next static URL namespace is `/__ugt_r_<release>/_next/static/...`; candidate strips prefix before ASSETS fetch, existing main routes untouched. Build main separately without candidate env flag. Verify build output, explicit manifest and immutable file fingerprints (preserve bytes and exact paths; avoid conflicting unversioned public assets). Test candidate locally with synthetic app and no secrets; verify SSR/hydration, 360/390/768/1365, navigation from old main to candidate and vice versa, hard refresh, browser back/forward/reloads, no RSC mismatch, no missing scripts/styles/fonts/media, no stale nav or private account data. Compare unprefixed media/font/icon/manifest/script paths against actual current main; candidate changes to those require distinct versioned URLs or are a blocker.
2. Only after authorized and proven, integrate main helper below existing main rate-limit/retirement/admin wrappers: `createWorker(withProgrammeRenderer(app))` (import helper in main worker.js). Do not install any private renderer bindings yet. A later authorized main release must preserve all current modules and bindings; add only one private service binding while retaining all old ASSETS and Shop/Front bridges. This prototype makes no changes to current worker.js, routing, DNS, bindings, secrets or data.
3. Candidate service-bound Worker can be separate with no public URL; see [service bindings](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/) and [pricing](https://developers.cloudflare.com/workers/platform/pricing/#service-bindings). Current [limits](https://developers.cloudflare.com/workers/platform/limits/) Free: 100 Workers/account, daily shared 100k requests, 10ms CPU, 128 MB memory, 1s startup, 64 MiB uncompressed Worker, 20k assets/version and 25 MiB/file (the Sept 2026 [size change](https://developers.cloudflare.com/changelog/post/2026-09-04-increased-worker-size-limit/) removed compressed cap). No extra service-binding request fee is not unlimited invocation budget. Main and candidate compute/subrequests still budgeted; do not enable paid services. Check actual candidate bundle, file sizes/count, CPU/subrequest fixture, account limits; fail on quota or risk and do not purchase.
4. Rollback continuity requires candidate asset forwarding available **before** HTML promotion, kept available after HTML activation switched off. No overwriting candidate namespace or existing main asset manifest, no deletion of old private candidate while pages may reference it; future generation needs independent namespace/binding and explicit retention plan. Rollback HTML by disabling candidate flag while retaining release ID and service binding; if fail safe, main unchanged handles normal pages, and already-open candidate pages can still load exact assets. Main historical asset closure remains unknown; official [direct upload documentation](https://developers.cloudflare.com/workers/static-assets/direct-upload/) explicitly lacks old version asset inventory/list/download API, and replacement manifest never implicitly retains paths. No full primary asset replacement is proposed.
5. Dynamic public routes require validated read-only main adapters before use. Existing public feeds: /api/site-data/events exact allowed kind and ok:true/events DTO; /api/site-data/gallery bounded cursor+view and verified:true for published data (archive fallback must NOT be treated as current DB), /api/site-data/products ok:true/products. Candidate must not perform direct SQL or use user cookies; avoid shared synthetic-IP rate limit saturation and duplicate SSR fetches, preserve main rate guard/session/transaction quotas, surface unavailable data, validate DTO and size, and no generic proxy. Website content, SEO, ad inventory and Instagram dependency coverage remains open. Crew alternative: role-aware authorization before a dedicated compiled shell; no loosening owner-only gate, no raw credentials/secrets duplication or accessing real staff sessions in testing. Payments, accounts, receipt/check-in, all mutations, webhooks and scheduled handlers remain main forever until separately verified release.

No production changes, resource creation, asset uploads, provider/billing changes, private records, new keys or real transactions.


## Latest-main navigation rebase

Source-only prototype rebase onto `a77388423a1e335af7d955c684253c1d96a743c3`.
Programme cards, CTA, related links and links between the two programme
pages select the repository's existing native `DocumentLink` in the
release-prefixed build; ordinary main retains its existing Next Link.
This is a server-component branch controlled by the validated build-time
release ID. Native anchors do not prefetch or mount a Next Link client
navigation handler.

The actual latest-main shared header, cart, search, menus, notification
actions, cookie policy links, campaign/ad links, footer, recent-event
placements and mobile dock already use native anchors or native
`DocumentLink`. The shell's Next navigation hooks are read-only pathname
hooks; dynamic campaign and event links remain real anchors. Language,
share, print, install, cookie and scroll controls retain their original
behavior. Candidate-only exact programme paths now render the existing
five-destination mobile dock (Events, Gallery, Home, Shop, Contact),
with no falsely current entry. Normal main's eligibility is unchanged;
the existing mobile safe-area and keyboard rules apply.

Checks: `node scripts/check-programme-renderer-navigation.mjs`;
`npx vitest run __tests__/programme-renderer-native-navigation.test.ts`;
`node --test scripts/check-programme-renderer-routing.mjs`. Source/SSR
checks are not hydrated browser proof. On a newly generated candidate,
browser network inspection must show a new document navigation and no
RSC/prefetch for shared links to another build (including keyboard,
touch, modified clicks, menu, mobile dock, footer, search, campaign and
event links). Keep old main and candidate static assets available.
No actual new worker, route, credentials, binding or production deploy
is authorized by this source prototype. Do not globally replace Next
router internals or intercept all clicks: existing native control and
modified-click semantics must remain intact.

### Verified rollout checkpoint, January 1 2027

Exact candidate source `0c7a33ff732acb677f6ca3464947105dd3d04c7e` and release `0c7a33ff732acb677f6c`: original 320px literal URL overflow corrected by natural wrapping, actual Chromium 320/360/390/768/1366 native programme/school navigation, no overflow or cross-build RSC. Actual public old homepage HTML and 38 old-generation resources replayed at 320/390/1366, old→school→old native document transitions passed. Deliberate local media blocking and synthetic unavailable unrelated public APIs make this a navigation test, not full old media or live API verification. Actual full build and Wrangler dry-run succeeded; 400 full Next static assets (5,884,282 bytes) form the reduced exact asset manifest. Candidate private Worker `urban-gang-tour-programme-0c7a33ff732acb677f6c` is deployed at `8f2a82d3-381f-4a5f-b84e-fe4e35652fc8`, exact module SHA256 `190ea25b85508e61921622593e4bf02b2e6a49aba2a05ae918cbc25dbe0108f9` (25,070,228 bytes). Workers.dev and preview URLs disabled; only ASSETS and release variable bound, no database, account credentials or external service bindings. All 206 missing asset hashes uploaded through the approved existing Cloudflare connection; existing matching hashes retained. No public routing, billing configuration changes or customer operations in private deployment.

The main `tourPublic` wrapper now delegates internally via `withProgrammeRenderer`, default-disabled; existing consent `no-transform`, retired route, sitemap, private/auth, checkout, and all other routes remain outermost. No request cookies, Authorization, or flight headers reach the candidate. Release assets remain available after HTML rollback, and old assets remain intact. Actual exact retained main + actual candidate Workerd integration passed default-off, active scoped route, cookie/flight stripping and consent header, exact asset bytes, unrelated path pass-through, fallback, and activation flag rollback. Test fixture expects an exact retained production module in `.retained-fixture/tour-public-programme-bound.mjs` and the independently built candidate static directory/worker. The candidate Chromium fixtures require `UGT_CHROMIUM_PATH` to be a functioning browser executable and `UGT_PROGRAMME_RENDERER_RELEASE` matching the built version. Old-home fixture also requires public HTML, exact public resource manifest and local bytes; do not substitute a fake old page as actual old frontend evidence.

Rollout is staged: first add only service binding, exact release variable and `UGT_PROGRAMME_RENDERER_ENABLED=false`; verify prior public documents and versioned candidate assets. Activate only two exact public programme document paths after safety checks. If any live activation failure, disable only HTML flag while retaining release assets; rollback to previous Worker version only if required. Main assets and all existing data/bindings are preserved. No generic full Worker replacement or paid plan.
