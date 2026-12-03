# Reader, media and discovery integration

Urban Gang Tour remains the company; Urban News is its reporting lane. This
release restores owned media around the news-first homepage without publishing
legacy manuscripts or inventing local coverage. Original event films are labelled
as archive material, separate from reviewed reporting.

## Public entrances

- `/blog`: current approved public reporting and explicit archive filters.
- `/for-you`: Kenya-first edition; explicit device choices personalize the browser.
- `/news-preferences`: guest reading choices and optional authenticated account sync.
- `/watch`: existing non-adult films plus the reviewed public Instagram archive;
  website-published MP4/YouTube uploads also appear. Native playback remains manual
  where browser permission, reduced motion, focus mode or Data Saver disallows
  autoplay. YouTube still requires an explicit click.
- `/search`: bounded grouped search over public reporting, discoverable events,
  active products, original films, published website films and genuine profiles.
  Results are limited to8per group and5000source rows per group. Search does not
  invoke a model or fetch third-party articles. Search pages are noindex and quiet
  for optional reporting/campaigns with a no-referrer response so queries are not forwarded to result landing pages.
- Existing Events, central Home, Shop and Contact dock entrances remain; Watch,
  personal edition and reading preferences are available in the full menu. The
  mobile search control now opens shared search. Tickets remain in account/help
  navigation and the existing guest-first `/my-tickets` entrance.

## Preferences and privacy

Home market, followed markets, topics and interface language are explicit choices.
No IP-derived residence or identity merging is performed. The initial market
registry is a controlled pilot registry, not a claim of staffed country desks.
The six existing interface languages do not translate article text.

Guest choices use `ugt-news-preferences-v1`; unavailable storage is labelled
temporary until reload. Reader links preserve memory choices across preference,
edition and home client navigation. Reset clears reading selections while preserving the selected
interface language. Neither action changes cookie, marketing or email consent.

Account sync is deliberate. Load account choices before saving them; loading does
not silently apply them to the device. The private API uses the existing validated
buyer identity, an additive foreign-keyed table, versioned compare-and-swap and
an account/version-bound ETag. `If-Match` prevents a form loaded for one account
being saved into another after a session change.409retains local edits and asks
for deliberate reload; expired sessions still permit guest use.

Missing coverage falls back to literal newest-first reporting; explicit Global
is a selectable market and absent country metadata is never labelled Global.

The Control Room market preview starts in Kenya, reads public summaries only and
never saves browser/account preferences. It resolves unavailable/timed-out reads
with a retry action. Publication permission is unchanged.

## Development and rollback

Run `npm run dev:doctor` to inspect prerequisites without printing credentials.
`npm run dev:news` starts the actual Next webpack development server in news mode.
`npm run dev:smoke` uses copied source and a temporary credential-free environment
and verifies real public routes and private API rejection. It creates no accounts,
messages, provider requests or paid resources. Database/session/cron configuration
is required for their respective authenticated/SQL/scheduled features; missing
credentials are not replaced with demo authority.

Use the normal reviewed PR and `wrangler deploy --keep-vars` process. Preserve all
existing bindings, provider flags and cron. The news cutover remains reversible
through its existing flag; a code rollback must retain account preference rows
rather than deleting customer choices. Old media/gallery URLs remain valid.

## Remaining strategy work

These are separate deliverables; this foundation does not claim them operational:

| Area | Existing foundation | Next proof/dependency |
| --- | --- | --- |
| Return visits | Country/topic choices and personal edition | Saved stories/follows with explicit persistence and a useful return path |
| Notifications | Existing consented email/event preferences | A notification center; real opt-in push requires actual owner VAPID/platform credentials and delivery receipts |
| Discovery | Existing GDELT/manual source review and bounded drafting | Curated regional source registry, source provenance and editorial quality measurements; no automatic approval |
| Acquisition | Existing campaigns, placements and referral helpers | Honest promotional kits and consent-aware attribution; no unsolicited messages or fabricated communities |
| Distribution | Current source links, RSS and public article metadata | Approved social variants and bounded queues; actual platform scopes/terms before dispatch |
| Commerce | Existing Paystack-only guest commerce and readiness gates | Merchant/feed configuration and independently verified settlement readiness; no fabricated inventory or gate bypass |
| Native | Browser-installed PWA and shared mobile/private flows | A separately built Android binary, owned signing/store configuration and real device validation |
| Measurement | Consent-aware existing reporting | Defined baseline/conversion experiments; no invented traffic, search ranking or revenue claims |

Native, social distribution, memberships and marketplace readiness require their
own scoped implementation and validation. This list records unfinished work; it
is not a substitute for implementing those later phases.

## QwenCloud provider setup

Control Room → Urban News → Provider access and automation now includes
QwenCloud · Singapore. Enter the full Singapore application API key in the private
password field and save it. The field clears; readiness returns configuration
status only. Existing Gemini/OpenAI ciphertext and configuration survive the
additive provider-check upgrade. Keys are encrypted separately by provider; saving
or deleting a managed key pauses automatic drafting, as before.

Select QwenCloud as Writing provider and choose the supported `qwen3.8-flash`
model. Changing provider/model leaves automatic drafting paused. Confirm that your
QwenCloud workspace permits editorial application use, set a daily request limit
and enable work deliberately. Application API usage may be billed by QwenCloud;
installing a key never activates spending. Coding-plan keys are not the application
API. This integration uses the owner-confirmed fixed Singapore endpoint only:
`https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1/chat/completions`.

Drafting remains text-only with thinking disabled,4500maximum output tokens,
strict JSON schema, checked evidence, one deadline/no automatic retries, durable
request budgets and manual editorial approval. A model reply cannot authorize
publication or execute tools. No live Qwen call was made as verification; actual
workspace/model availability and billing must be checked by the owner on activation.

References: [QwenCloud API keys](https://docs.qwencloud.com/api-reference/preparation/api-key),
[regions](https://docs.qwencloud.com/developer-guides/getting-started/regions),
[chat API](https://docs.qwencloud.com/api-reference/chat/openai-chat),
[structured output](https://docs.qwencloud.com/developer-guides/text-generation/structured-output).

Provider settings are versioned. Saving a key pauses drafting and advances that
version; an older tab cannot silently restore its previous enabled settings. A
conflict keeps local edits and requires the explicit Reload provider settings
action. Manual generation stays unavailable until the displayed provider/model
and settings are saved. Each request binds that saved version and recipient.

Scheduled work checks that same consent at durable dispatch under the budget lock;
it cannot switch to a new paused provider. A pause fences work not yet dispatched,
while a previously dispatched external request may still finish. Known-unsent
prepared work can resume with fresh consent on the same budget day. An uncertain
or already-dispatched request is never reclaimed or automatically replaced.
Changing the credential destination clears the password field.

## Web push (Release 6)

Opt-in Breaking News and event-drop alerts use the Web Push protocol directly
(VAPID JWT plus aes128gcm payload encryption, WebCrypto only, no dependency) in
`lib/server/push.ts`. Push is dormant until the owner installs keys:
`GET /api/push/config` answers `{ enabled: false, reason: 'push_not_configured' }`,
the opt-in prompt never renders, `/api/push/subscribe` answers
`503 { error: 'push_unavailable', reason: 'push_not_configured' }` and every send
returns `push_unavailable` without a network call. Nothing crashes.

### Who can send

- No public route sends. `/api/push/subscribe` and `/api/push/unsubscribe` only
  store or delete a browser subscription (public, rate-limited per device with a
  network backstop, strict schema that rejects unknown fields, same-origin).
- A breaking alert goes out only when a host taps Approve on the Urban News desk
  (`app/api/admin/urban-news/route.ts`, action `breaking.approve`). The approver is
  resolved from the signed-in session email through `URBAN_NEWS_HOST_EMAILS`
  (`lib/server/news-hosts.ts`), never from a request body, and must be Eugine
  Micah or Lucy Ogunde (`isPushApprover`). The urban-news cron only resumes a send
  a host already approved (`lib/server/news-engine/push-resume.ts`).
- An event drop uses `sendEventDropPush` with the same host rule and goes only to
  readers who chose the Events topic. No admin action calls it yet; until one is
  wired, no event-drop alert can go out.
- The content-announcements cron (`/api/internal/cron/content-announcements`)
  posts social announcements only and never sends a push.

### Limits and records

- Topics: `ke`, `ea`, `global` (editions) and `events`.
- At most 3 breaking alerts per topic per Nairobi day (`daily_cap`), and at most
  3 event drops per day on `events`. A repeat of the same item returns
  `already_sent`. Gambling, betting and adult terms are refused (`blocked_content`).
- Subscription endpoints must be https on a real push service (FCM, Mozilla
  autopush, Apple web push, Windows WNS), so the sender cannot be pointed at any
  other host.
- `push_subscriptions`: endpoint (stored with a SHA-256 key), p256dh/auth keys,
  topics, `created_at`, `last_success_at`, `last_status`, `failures`. A 404 or 410
  from the push service deletes the subscription at once; five consecutive other
  failures retire it.
- `push_sends`: one row per (item, topic) with kind (`breaking` or `event`), the
  approving host, cursor, per-status totals and `finished_at`.
- `push_receipts`: one row per delivery attempt with the push service's HTTP
  status (201 means accepted; 0 means a network error). Kept for 30 days.

To check a test delivery in Neon:

```sql
SELECT r.status, r.created_at, s.kind, s.approved_by
FROM push_receipts r JOIN push_sends s ON s.id = r.send_id
ORDER BY r.created_at DESC LIMIT 20;
```

### Owner setup

0. The privacy policy (`/privacy-policy`, "Breaking News alerts (web push)")
   now describes what push stores, the browser push services that deliver it,
   the 30-day receipts and how to turn alerts off. Review and approve that
   wording before installing the keys below.
1. Generate a VAPID key pair once, on your own machine (Node 18 or later):

   ```sh
   node -e "const c=require('crypto');const k=c.generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({format:'jwk'});const b=s=>Buffer.from(s,'base64url');console.log('UGT_VAPID_PUBLIC_KEY='+Buffer.concat([Buffer.from([4]),b(k.x),b(k.y)]).toString('base64url'));console.log('UGT_VAPID_PRIVATE_KEY='+k.d)"
   ```

2. Store both as Worker secrets (`wrangler secret put UGT_VAPID_PUBLIC_KEY`, then
   `UGT_VAPID_PRIVATE_KEY`). Optionally set `UGT_VAPID_SUBJECT` to a `mailto:` or
   `https://` contact the push services can use; otherwise the site URL is sent.
   Never commit the private key. Rotating the pair invalidates every existing
   subscription, so readers must opt in again.
3. Set `URBAN_NEWS_HOST_EMAILS` (for example
   `eugine-micah=<email>,lucy-ogunde=<email>`) so each host's admin sign-in can approve.
4. Verify: open the site in Chrome, turn on alerts, then in DevTools >
   Application > Service Workers use Push with
   `{"title":"Test","body":"Hello","url":"/news","tag":"story-test"}`. A
   notification appears; clicking it focuses an open `/news` tab or opens one.

### Service worker and manifest

- `public/sw.js` shows the title, body, the 192px icon, the monochrome badge
  `/icon-badge-96.png`, tag = story or event id (a correction replaces the older
  alert) and a same-origin `data.url`. A click focuses a tab already on that URL,
  reuses a tab already reading `/news`, and otherwise opens a new window. It never
  navigates a checkout, payment, cart or account tab away.
- The cache name (`CACHE`) is the release identity the page reads; bump it with
  every service worker change.
- `public/manifest.json` has an `id`, shortcuts (Breaking news to `/news`, Events
  to `/events`, My Tickets to `/my-tickets`), a separate maskable 512 icon and
  monochrome icons generated from the existing brand icon. Screenshots are not
  included yet: they need real app captures (wide 1280x720 and narrow 750x1334).
- `/sw.js`, `/manifest.json` and `/release-client.js` are served `no-store` by
  `worker-runtime.mjs` and `next.config.mjs`.

## Advertising (Release 6)

- Paid or not: in Control Room > Campaigns, tick "Paid campaign" only when an
  advertiser paid. Paid campaigns are labelled "Sponsored" on the banner, the
  pop-up, ad slots and the Sponsor tile on `/news` and `/events`. Unticked
  campaigns are the team's own: "From Urban Gang Tour" in ad slots, no label on
  the banner or pop-up, never in the Sponsor tile. Every campaign saved before
  Release 6 starts unticked.
- AdSense (once `NEXT_PUBLIC_ADSENSE_CLIENT` is set): in AdSense > Ads > Auto ads
  > Excluded pages, exclude `/checkout*`, `/pay*`, `/tickets*`, `/my-tickets*`,
  `/organizer*` and `/admin*`. The site already keeps its own slots off those
  routes and removes auto-placed units when a reader moves onto them in the app,
  but the exclusion stops Google placing them in the first place.
- `/news-sitemap.xml` is edge-cached for 5 minutes by the Worker. A new story can
  take up to 5 minutes to appear there; IndexNow is pinged at publish time.
