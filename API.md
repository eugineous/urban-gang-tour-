# API Contracts — Urban Gang Tour

## Urban News archive

Public `GET /api/site-data/news-desk` supports the same country, category, search and page parameters as `/blog`. It returns `pageCount` for page validation. With `include=cards`, it also returns that page’s public headlines, excerpts, display metadata and image URLs. An edition or search page holds 12 cards and a topic page holds 10. Unknown card pages return 404 when the feed is current or 503 when it is unavailable. Reads use the public device and network rate limits.

## Story cards in public feeds (Release 6.1, 3 December 2026)

- `/feed.xml`: every item now carries one `<media:content medium="image">`: the
  story's own image, else its Urban News card's 16:9 crop
  (`/news-cards/<kind>-v1-16x9.jpg`, 1600x900), the same file its NewsArticle
  JSON-LD names first. The event poster and placeholders are never emitted.
- `/image-sitemap.xml`: each `/news/<slug>` entry lists the story's own image and
  stored og image when they are real (poster and placeholders dropped), else
  the same 16:9 card URL.
- `/news-cards/*` static files are cached `public, max-age=31536000, immutable`
  (`public/_headers`); the card version is in the filename. The
  `<kind>-v1-16x9-800.jpg` variants are on-page srcset candidates only.

## Public feed and language handoff (19 October 2026)

- `/feed.xml`: RSS dates preserve precise ISO instants when available. Legacy
  date-only posts use Nairobi midnight as a documented day-precision fallback,
  not a fabricated 06:00 UTC time. Absolute image URLs are resolved safely.
- `/news-sitemap.xml`: freshness uses those same instants, excluding future items.
  This does not enable Issue #81's timestamp-aware publication engine.
- The header language chooser creates no API endpoint or background translation
  requests. Google opens only on an explicit visitor click, with a validated
  canonical public information URL and catalogue language code. No private,
  staff, booking, shopping, receipt, ticket, payment, query or hash URL is sent.
  Six local welcome translations remain distinct from external machine translation.

All endpoints: JSON in/out. Public POSTs are IP rate-limited (never user-ID for
anonymous traffic). Strict schemas — unknown fields are rejected with
`unexpected_field:<name>`. Production secrets live in Cloudflare Worker secrets only.

Static database schema bootstrap runs as one atomic Neon HTTP transaction,
serialized with a transaction-scoped advisory lock. It does not execute one
external request per DDL statement. Failures roll back and log only a validated
SQLSTATE; existing endpoint error contracts and customer-data rules are unchanged.

Cross-site protection (`lib/server/origin.ts`): public POSTs answer 403
`bad_origin` when a supplied Origin does not exactly match an approved HTTPS
origin. Production permits `https://urbangangtour.co.ke`,
`https://www.urbangangtour.co.ke`, and the explicitly configured HTTPS
`SITE_URL` origin. Request Host/forwarded headers never expand the allowlist;
localhost is permitted only outside production. Missing Origin remains tolerated
for public beacons/native clients. Admin mutations (POST/PUT/PATCH/DELETE),
caption imports and organizer logout REQUIRE a matching Origin outright. Exempt:
`/api/mpesa/callback` and `/api/whatsapp/webhook` (server-to-server; the
WhatsApp webhook is HMAC signature-verified) and `/api/client-error`
(sendBeacon may omit headers; it keeps its own flood guard).

Session envelopes require a bounded base64url HMAC token containing an object
and a safe-integer, future millisecond `exp`. Malformed signatures fail closed
without throwing. Buyer cookies accept email or Kenyan phone identities, never
administrator/booking/organizer claims; organizer tokens retain their separate
HMAC context. Google admin requests resolve current directory permissions and
revocations. Unexpected persisted admin roles never default to owner access;
configured-directory errors during Google admin login return 503 rather than
falling back to elevated environment-owner permissions. The emergency owner
password login remains available. New admin sessions are registered, expire in
one day and can be revoked by the owner at `/api/admin/sessions` (GET/POST).
Mutations require a trusted Origin; only super-admin can list/revoke sessions.
Password changes revoke other password sessions. Registry outages permit only
a verified environment-backup-code recovery session lasting fourteen minutes.
Legacy sessions can be disabled through the owner session controls.

Admin password login, Google admin login and password changes accept at most
8192 streamed body bytes within five seconds and require a JSON object.
400 `invalid_request` · 413 `body_too_large` · 408 `request_timeout`.
Field-specific validation and credential rate limits still apply.

Sensitive admin/account/auth/organizer/order/booking/transaction API responses
carry no-store headers. The Worker independently enforces no-store for private
routes, authenticated requests, mutations and responses setting cookies, even
if a route accidentally supplies public cache headers. Shared Worker counters
now supplement application-local limits using persistent SQLite Durable Objects.
Credential budgets use only trusted CF-Connecting-IP, never device cookies or
forwarded headers. A limiter outage blocks credentials/purchases/writes with
503; public reads retain local guards. Venue traffic has wider aggregate budgets.

### Marketing campaigns

`GET /api/admin/campaigns` and `POST /api/admin/campaigns` require a current admin
with `ops_promos` permission (or owner). POST additionally requires trusted Origin,
bounded 16 KiB JSON and the campaign schema. Updates require id/version; stale
versions return 409. Saves and audit entries are atomic. Draft, live, scheduled
and paused states, owned image URLs, internal CTAs, Nairobi schedules, page
targets, priority, cooldown and popup delay are supported. A published deal
requires an active checkout promotion; campaign copy never changes prices.
Release 6 adds the optional boolean `sponsored` (paid campaign) and the 400
`invalid_campaign` gambling rule; see "Release 6" at the end of this file.

`GET /api/campaigns` returns public campaigns only, serverTime and a publication
lease of at most 15 seconds. No internal name/promo ID is exposed. Responses are
no-store; database reads coalesce for five seconds. Failures return 503 with an
empty lease. Browser polls every ten seconds and expires unavailable campaigns;
sensitive payment/account/booking pages do not display or fetch campaigns.
There are no automatically published example campaigns.

Checkout quotes and payment creation read current merchandise and ticket prices
from the database, independently of display caches. Removed items fail closed.

Critical alerts (`lib/server/alert.ts`): M-Pesa reconciliation failures, order
ledger write failures and WhatsApp signature-failure bursts email the owner via
Resend (settings key `alert_email`, or the explicitly configured `notify_email`) and always log with
an `[ALERT]` prefix.

Routine notifications (`lib/server/notify.ts`): separate, opt-in owner emails so
routine traffic never floods the critical-alerts inbox above. Settings key
`notify_email` (falls back to the same owner address) plus one boolean toggle
per event, all default OFF, all enabled from the admin Comms tab ("Owner
Notifications" card): `notify_on_new_order`, `notify_on_new_booking`,
`notify_on_new_signup`, `notify_on_admin_login`, `notify_on_failed_admin_login`,
`notify_on_post_published` (fires when a post — including a scheduled one —
actually goes live, not on save/schedule), `notify_on_new_submission`,
`notify_on_payment_success` / `notify_on_payment_failure` (M-Pesa, Paystack and
Stripe all route through these two), `notify_on_ticket_scan` (gate check-in
only, not invalid/already-used scans), `notify_on_whatsapp_message`.
Fire-and-forget via `after()`, never throws, always logs a `[notify]` line.
No "comments" or "likes" notifications exist because neither feature exists on
the site.

## Public

### POST /api/contact

Public create-only endpoint. Body: `{name,email,subject,message,requestId,privacyAccepted:true,website:''}`.
Any supplied Origin must match a trusted origin; missing Origin follows the
public native-client policy above. Streamed JSON is limited to 16 KiB, with exact fields,
bounded text, valid reply email, no header controls and an empty honeypot.
The route allows five submissions per device and 20 per network in ten minutes,
plus the Worker's existing shared public-write backstop. No public read/list.

A single SQL statement inserts a Contact enquiry in the existing Bookings desk
and an immutable private `contact_email_outbox` job. The client retains its
random attempt ID across uncertain retries. Identical retries deduplicate and
changed content under that ID returns 409. A 202 response confirms storage.
Delivery may still be pending. The response includes `ok`, the contact reference
and the delivery state (`queued`, `accepted` or `attention`).

The public contact form keeps one tab-scoped draft per form, including its
retry ID after submission. Drafts expire after 30 minutes without edits or
submission. The form checks expiry on return and never restores consent.
Closing the form by collapsing its panel keeps the draft. Clear draft removes
it immediately. Successful submission removes the draft and shows the reference.
Other outcomes:400 invalid,403 untrusted Origin,413 oversized,429 limited,
503 persistence unavailable. All responses are private/no-store.

Delivery uses Resend asynchronously with a frozen payload, stable provider
idempotency key, leased claims, bounded attempts and a20-hour retry window.
The recipient is the owner-saved `notify_email`, otherwise connected Gmail
metadata. CC uses the configured Urban Gang Tour `BOOKINGS_TO` address or the
existing public domain-admin mailbox. No personal inbox is compiled in, and
the submitter is Reply-To, never the verified From address. Authentication and
recipient configuration remain required; no credentials are created by this
endpoint. Blocked/failed jobs remain visible to the existing super-admin Email
delivery panel. Authenticated email cron retries contacts separately from receipts.

### POST /api/auth
Body: `{action:'signup'|'login'|'logout', email?, phone?, password?, name?}`
— email **or** Kenyan phone accepted. Passwords scrypt-hashed. Sets `ugt_user`
signed cookie (30d). 200 `{ok,user}` · 400 invalid · 401 bad credentials ·
409 exists · 429 rate-limited (5/min/IP).
GET → `{user}` for the current session (own data only — no other users').

### POST /api/bookings
Send `name`, `email`, an accepted `type`, `privacyAccepted: true` and a
random UUID `requestId`. Reuse the same UUID when retrying the same brief.
Optional fields include `phone`, `preferredDate`, `expectedAttendance` and
`eventBrief`. School bookings require `org`, a meaningful `message` of at
least 10 characters and `schoolContactConfirmed: true` from an authorised adult.
Leave out student records.

After persistence, the response contains `{ok,id}`. An identical retry returns
the original reference with `duplicate: true` and skips owner notification.
Changed details under the same reference return 409. An unavailable database
returns 503. A receipt confirms delivery of the brief only.

The public form sends `X-Booking-Receipt: private`. When signing is configured,
the response includes `privateStatus: true` and a 30-minute HttpOnly cookie
scoped to `/book/status`. Use `/book/status?ref=B-…` in the same browser.
The reference alone grants no access. Older clients receive a signed status
token instead. Keep the form, API and status renderer on compatible releases.

### POST /api/orders
Legacy direct M-Pesa initiation is disabled by the owner's Paystack-only policy.
After same-origin and device/network rate checks, returns 503
`{error:'paystack_only'}` with `Cache-Control: no-store`, before purchase,
ledger, reservation or provider work, even when Daraja credentials are stored.
New merchandise and separately gated owned-event ticket payments use
`/api/paystack/checkout`. Owned-event launch remains CLOSED unless the optional
server-only `PAYSTACK_TICKETS_ENABLED=true` and normal Paystack/database readiness
are present. Direct M-Pesa is not offered as a fallback.
Existing orders, callback verification, reconciliation and owner-scoped
`/api/checkout/recovery` remain supported. Reading/recovering a saved reference
does not initiate another STK push.

### GET /api/orders/status?id=ORD-...
For orders with a Paystack reference, `method` is `paystack`: the legacy stored
`pay_method='card'` is a hosted-gateway tag, not evidence of the customer's rail.
No unconfirmed provider receipt number is returned.
Public poll for the checkout STK-waiting panel. Id format-validated
(`^ORD-[A-Z0-9-]{4,40}$`); the unguessable id is the bearer. Returns
`{status, total, receipt, method, created_at}` - `receipt` (M-Pesa receipt /
Paystack ref / Stripe payment intent) only once paid or fulfilled. NEVER returns
name/email/phone. 200 - 400 - 404 unknown - 429 (30/min/IP) - 503 no DB.
An owned-ticket payment received without safe capacity/event fulfillment remains
`status:'paid'`, with `ticketFulfillment:'refund_review'` and `delivery.tickets:'review'`.
This is a manual review request, not admission or evidence of a completed refund.

### GET /receipt/[id]
Server-rendered printable receipt page (force-dynamic, robots noindex).
PAID / PENDING / NOT COMPLETED banner, itemized lines, business identity
block. No PII beyond buyer name + masked phone. 404 for unknown ids.

### GET /tickets/[orderId]
Server-rendered list of an order's e-tickets (force-dynamic, robots noindex).
The unguessable ORD- id is the bearer, same model as /receipt/[id]. Lazy-mints
tickets for a paid ticket order that missed webhook minting
(`lib/server/tickets.ts ensureTickets`, advisory-locked + idempotent).
404 unknown ids. Shows pending notice while unpaid.

### GET /t/[code]
The digital ticket page - one QR ticket per admission (force-dynamic, robots
noindex). Code format `TKT-<10 chars>-<4-char HMAC tag>` (unambiguous
alphabet, tag keyed with SESSION_SECRET) is verified BEFORE any DB read, so
forged codes 404 offline-cheap. Card states: valid, ADMITTED stamp
(`used_at`), pending-payment blur while the order is unpaid. QR encodes
`https://urbangangtour.co.ke/t/<code>`. Shows holder name + event data only -
no contact info.

### GET /api/tickets/[code]/pdf
Downloadable PDF twin of `/t/[code]`. Same bearer model: the TKT- code's
HMAC tag is format-checked BEFORE any DB read, so a garbage/forged code never
touches the database. 200 PDF attachment `UGT-Ticket-<code>.pdf` · 404
invalid/unknown code · 429 (20/min/IP) · 503 no DB. Embeds the real signed QR
plus a second small QR carrying an HMAC-SHA256-signed data blob (code, order
id, event, tier, issued-at - same `SESSION_SECRET`, `lib/server/tickets.ts`
`signedTicketBlob`/`verifyTicketBlob`) for server-side integrity checks on
printed facts. Never distribute SESSION_SECRET to gate devices. This is a
redundant hardening layer, not a replacement for the live gate scan
(`/api/tickets/verify`), which is what actually catches reuse/refunds - it
checks the code against the current database state, something no signature
embedded in a PDF can ever do offline.

### GET /api/receipts/[id]/pdf
Downloadable PDF twin of `/receipt/[id]`. Same bearer model as the web page
(unguessable ORD- id). Status banner (PAID green / PENDING amber / NOT
COMPLETED red; PAID - COMPLIMENTARY for comp orders), itemized lines, payment
reference, business identity block, per-ticket list when the order has
tickets. 200 PDF attachment `UGT-Receipt-<id>.pdf` · 404 unknown id · 429
(20/min/IP) · 503 no DB.

### POST /api/mpesa/callback
Daraja result hook: acknowledges immediately, then queries Daraja for a known
recoverable checkout reference before marking it `paid`, `declined` or `timed_out`.
The unsigned callback body cannot confirm or decline a payment by itself.
Successful transitions also require the expected order amount and a valid receipt;
unavailable or inconsistent results stay `reconciling` for the scheduled sweep.
Unknown/settled references do not trigger a provider query. Always 200-acks.
On paid, mints e-tickets (`ensureTickets`) then fires the branded Resend
receipt email (fire-and-forget via `after()`) when the order row has an email
- same on the Paystack and Stripe webhooks (`lib/server/receipt-email.ts`
includes per-ticket links for paid ticket orders).

### POST /api/stripe/checkout
Legacy Stripe initiation is disabled by the owner's Paystack-only policy.
After same-origin and device/network rate checks, returns 503
`{error:'paystack_only'}` with `Cache-Control: no-store` before any ledger or
provider work, even when Stripe credentials are stored. A disabled or failed
Paystack checkout never falls back to Stripe. Historical signed Stripe
webhooks, saved order status, receipts and reconciliation retain their guards.

### POST /api/stripe/webhook
Stripe server-to-server hook (Origin-exempt; verified via
`stripe-signature` + `STRIPE_WEBHOOK_SECRET`, 400 on bad signature, 503 when
unconfigured). Dashboard-registered events: `checkout.session.completed`
(marks the `metadata.order_id` row `paid`, stores `stripe_payment_intent`,
audit-logs; alerts owner when reconciliation fails),
`payment_intent.payment_failed` (marks a still-`pending` order `failed`),
`payment_intent.succeeded` (acknowledged; session completion is the source of
truth). Always 200-acks handled/ignored events.

### POST /api/subscribe
Body: `{email}`. Newsletter list. 200 · 400 · 429 (5/min/IP) · 503 no DB.

### POST /api/submissions
Body: `{name, school, title, pitch}` + logged-in session → Newsroom queue.
Anonymous requests return 401. Contact email comes only from the signed user
session; a client-provided email never establishes identity or receives replies.

### GET /api/site-info
Public config only (business WhatsApp number). Never user data. Cached 5 min.

### GET /api/social-wall
`{urls}` — the admin-curated Instagram post URLs for the /blog "From the Gram"
wall (settings key `ig_wall`, max 12, validated post/reel URLs only). No PII.
429 (30/min/IP). Cached `s-maxage=300`. Returns `{urls: []}` when DB is unset.

### GET /api/health
Service status: mpesa/email/database configured or awaiting env vars.
429 (30/min/IP).

### POST /api/track
Page-view counter (path only, no PII, no third-party trackers). 429 (60/min/IP).

## Admin (require `ugt_admin` signed cookie; 401 otherwise)

- `POST /api/admin/login` `{password}` → session. Checks the owner-selected
  scrypt hash first, then `ADMIN_ACCESS_CODE` as an emergency fallback.
  `DELETE` → logout. Rate-limited.
- `POST /api/admin/google` `{credential}` → verifies the Google ID token and
  requires the email in `ADMIN_GOOGLE_EMAILS` or `admin_google_emails`.
- `GET /api/admin/security` → password/Google/Gmail readiness (super admin).
  `POST` `{password}` sets the owner-selected Control Room password as a salted
  scrypt hash; plaintext is never stored.
- `GET /api/admin/gmail` → Gmail connection status. `DELETE` disconnects
  (super admin). Refresh tokens are AES-256-GCM encrypted with a key derived
  from `SESSION_SECRET` before storage.
- `POST /api/admin/gmail/connect` `{code}` → exchanges a Google Identity
  Services popup authorisation code server-side and stores the encrypted
  refresh token. Requires same Origin + `X-Requested-With: XmlHttpRequest`.
- `GET /api/admin/gmail/messages?q=` → recent Gmail inbox messages. `POST`
  sends an RFC 2822 reply through Gmail and keeps the original thread id,
  `In-Reply-To`, and `References` headers.
- `GET /api/admin/bookings/reply?id=B-...` → booking reply trail. `POST`
  `{id,subject,body}` sends from the connected Gmail account, records the
  reply, audit-logs it, and advances a new/review booking to `replied`.
- `GET /api/admin/data?view=bookings|orders|posts|users|submissions|subscribers|traffic|settings|audit|stats|tickets|today` (see Release 5 for `today`, rate limits and error bodies)
- `POST /api/tickets/verify` `{code,eventId,eventKind}` — gate check-in (admin session +
  gate_scanner permission + strict Origin; 120/min/signed scanner session,
  4,800/min/network). Actual streamed JSON is limited to 1 KiB/5 seconds
  (413 oversized, 408 stalled, 400 malformed). Validates the code's HMAC tag,
  then atomically flips `used_at` once while unused, unvoided and the order
  is paid (or explicitly eligible after allocated partial refund). Returns
  `{result: valid|used|invalid, ticket?, usedAt?, reason?}`; every scan is
  recorded on a best-effort basis using ticket and scanner hashes. The
  current scanner requires an event. Legacy code-only submissions still
  require an existing event with an eligible status. Tour admission allows
  published, ongoing, sold_out, sales_paused and rescheduled events.
  Marketplace admission requires published status. A wrong or unavailable
  event response excludes holder details. The UI runs at `/admin/gate` (on-device jsQR camera scanner + manual
  entry; same `ugt_admin` session as the Control Room).
  Voided historical tickets return `invalid`/`ticket_voided` before `used`.
  The client bounds headers/body at 12 seconds/32 KiB and treats network,
  timeout, malformed or throttled responses as unverified, never invalid or
  permission to admit. Unknown checks stay paused until an explicit retry or
  exception-lane action; they do not increment the verified-check counter.
  A retry may return `used` if the original server write committed. Admission
  still requires online authority; local/offline multi-gate support is not shipped.
- `POST /api/admin/save` `{kind, ...}` — post/status/setting mutations (audited).
- `POST /api/admin/tickets/comp` `{eventId, tier, qty, holderName, holderEmail?,
  holderPhone?, reason}` — admin-only complimentary tickets. Validates
  eventId/tier/qty against `TICKET_TIERS` exactly like `/api/orders`; `reason`
  required (min 4 chars, audit-logged with actor + qty). Creates a synthetic
  order (`total=0`, `status='paid'`, `pay_method='comp'`) with the same item
  shape as a real purchase, then mints real signed tickets via `ensureTickets`
  - indistinguishable from a paid ticket at the gate. Sends the branded
  receipt email (visibly "COMPLIMENTARY - KES 0", never a fake price) when
  `holderEmail` is given. 200 `{ok,id,receiptUrl,ticketsUrl,tickets}` · 400 ·
  401 · 403 bad origin · 409 finite capacity exhausted or tier changed ·
  429 (20/min/IP) · 503 no DB. An event lock serializes the paid comp-order
  insertion with hosted ticket holds and settlement; pending payable holds also
  occupy capacity. Authorized complimentary issuance of a null/untracked capacity
  tier retains its existing semantics and never enables online paid sales.
  `GET /api/admin/data?view=eventTiers` returns the event/tier list for the
  Control Room's "Issue Free Ticket" form (Orders tab); the comp route
  re-validates independently and is the actual source of truth.
- `GET /api/admin/export?kind=…` — unified CSV export. `kind` one of
  `orders|bookings|subscribers|tickets|invoices|payments|contacts|expenses|payouts`.
  Every kind stays within what its equivalent admin list already shows (no
  extra fields). Control Room Dashboard tab has one "Export" panel linking
  every kind so nothing requires hunting through individual ops tabs.
- `GET /api/admin/backup` — full-database disaster-recovery backup, distinct
  from the per-kind export above. Introspects `information_schema.tables`
  (never a hardcoded table list, so new tables are covered automatically),
  dumps every table with `SELECT *` into one CSV per table, and returns a
  single ZIP (`ugt-backup-<date>.zip`, hand-rolled ZIP writer, no new
  dependency). Password-hash columns (`pass_hash`, `password_hash`, any
  `*_hash`/`*_salt` match) are replaced with `[REDACTED]` before the CSV is
  written. Rate limited to 2/min/IP (heavy query, meant for a deliberate
  manual click, not routine use). Every download is written to `audit_log`
  (actor, table count, approximate row count). Exposed as "Download Full
  Backup" in the Control Room Dashboard's Export panel, visually distinct
  from the per-kind buttons.
- `POST /api/admin/setup` — idempotent schema create/repair.
- `POST /api/admin/broadcast` `{subject, body}` — email all subscribers (Resend).
- `GET/POST /api/admin/social` — channel status + curated `ig_wall` list.
  POST `{text, imageUrl?}` posts the composer text to the Facebook Page
  (`META_FB_PAGE_ID`+`META_FB_PAGE_TOKEN`), WhatsApp self-draft (`META_WA_*`),
  and Instagram when `imageUrl` given (`META_IG_TOKEN`+`META_IG_USER_ID`).
  POST `{kind:'wall.save', urls}` saves the /blog Instagram wall (max 12,
  instagram.com/p|reel URLs only; audited).
- Publishing an article via `/api/admin/save` `{kind:'post'}` auto-posts it
  ONCE to connected Facebook/Instagram (first publish only, tracked by
  `posts.social_posted_at`; fire-and-forget via `after()`, logged `[social]`).

## Public gallery feed

`GET /api/site-data/gallery` is a public, rate-limited, no-store read. It returns
at most 40 published records, in stable `(sort_order,id)` keyset order. Default
`view=all` retains the legacy mixed-media item DTO (`id`, `url`, `caption`,
`category`, `altText`, `sortOrder`, optional `mediaType` for video/YouTube).
Use `view=films` for managed films only; use `view=photos` for photographs
only (the existing string IDs and exact photo DTO are unchanged). Each page
includes `next` (opaque `sort:id` string or null on completion). Pass
`after=next` with the SAME view/query in the next request. Optional `q`
searches caption, category and alt text case-insensitively. A new search or
view must reset the cursor. For mixed media, `source:'published'` and
`verified:true` mean a successful bounded read. Only an unfiltered first
default view with no configured database returns the neutral archive,
`source:'archive', next:null`. A successful configured empty page is
verified; configured read failure returns HTTP 503 and no claimed photos.
Invalid view/cursor returns 400 before SQL. Removed and unpublished media
never appear as a fallback. Compatibility consumers must follow `next`;
do not assume the first page is the entire catalogue.


## Uploaded media

Uploads use the native `UGT_MEDIA` Workers KV binding, without S3 keys or a
public bucket URL. Existing upload endpoints keep their request formats,
limits, permission checks and `{url}` responses. Returned URLs are immutable
same-origin `/media/<scope>/<content-hash>/<filename>` paths. Bundled media
continues through `public/assets`, `public/uploads` and the ASSETS binding.

`GET/HEAD /media/[...path]`: published gallery and organizer event images
are public. Gallery drafts require gallery-admin permission; organizer drafts
require their owning approved organizer or marketplace-admin permission.
Documents require documents-admin permission and return `private, no-store`.
Story/website uploads in `admin-stories` require content or website-admin
permission until referenced by a published, due story or a published website
snapshot. Anonymous delivery fails closed on database errors. These responses
remain no-store; publication lookup is coalesced for one second per isolate.
Promotion artwork is public. Invalid paths return 404; missing storage returns
503. ETags and MIME headers are enforced without exposing executable uploads.

`GET /api/health/media`: rate-limited, coalesced operational aggregate counts
and binding readiness. Never returns saved URLs, customer data, document
payloads or credentials. Unavailable inventory returns 503, never a false zero.

## Env vars (server-side only — never client-exposed)
`DATABASE_URL, SESSION_SECRET, ADMIN_ACCESS_CODE, RESEND_API_KEY, BOOKINGS_FROM,
BOOKINGS_TO, MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET, MPESA_SHORTCODE,
MPESA_PASSKEY, MPESA_ENV, MPESA_CALLBACK_URL, STRIPE_SECRET_KEY,
STRIPE_WEBHOOK_SECRET, META_WA_TOKEN, META_WA_PHONE_ID,
META_WA_SELF, META_IG_TOKEN, META_IG_USER_ID, META_FB_PAGE_ID, META_FB_PAGE_TOKEN`
(`NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` is the one intentionally client-safe key.)

## Scale notes
In-memory rate limits are per-instance; swap to Upstash Redis
(`UPSTASH_REDIS_REST_URL/TOKEN`) before heavy campaigns. Email sends batch in
50s; move to a queue (for example Cloudflare Queues) beyond ~2k subscribers.
Load-test checkout before big drops.

### New public account eligibility
`POST /api/auth` with `action: "signup"` requires `adultConfirmed: true` and `termsAccepted: true`. Missing/false confirmation returns 400 (`age_confirmation_required` or `terms_required`) before any account write. New self-managed accounts are 18+; no date of birth or identity document is collected. Existing login and guest checkout remain unchanged. This is an attestation, not verified age identity.

Public organizer applications (`POST /api/organizer/signup`) also require boolean `adultConfirmed: true` and `termsAccepted: true`; these attest adult business authority and policy acceptance before an application is written.

## Compact document suite (9 October 2026)
- `GET /verify/ticket/:code`: public, noindex current admission status; no holder contacts and no check-in mutation.
- `GET /verify/order/:id`: public, noindex order status only; no customer contacts or purchased items.
- `GET /api/admin/tickets/:code/holder`: verified admin plus `gate_scanner` permission; 30 requests/minute/IP, audited contact lookup, `private, no-store`. Anonymous 401, unauthorized role 403.
- `PUT /api/organizer/events/:id/design`: approved organizer, same-origin, rate-limited; ownership enforced in UPDATE. Allowed `design`, `name`, `accent`, optional PNG/JPEG data URI `logo`, `photo`. Unexpected fields rejected, request bounded to 750 KB; missing/foreign event 404. Cannot modify price/status. Static templates live in `/organizer/dashboard/designs`; admin sample studio `/admin/docs/designs` requires `documents` permission.
- Personalized PDF endpoints use private no-store headers. New download retains issued ID. Payment receipt delivery accepts only paid/fulfilled orders and uses provider idempotency; manual resend is separately keyed.

## Approved transaction interface (9 October 2026)

`/shop`, `/cart`, `/checkout` and `/book` use native Next/React components and the existing authenticated/server-validated APIs. No captured template or separate React runtime is loaded. Product and ticket prices are display hints only; order creation resolves prices and inventory server-side. Payment confirmation polls the recorded order status. The browser migrates older `ugt_cart` entries to `ugt-live-cart-v1` and removes a paid merchandise cart only when it matches the saved checkout snapshot. Booking and order retries preserve the request ID while the submitted details are unchanged.

### Checkout fulfillment and customer progress

- `GET /api/checkout/fulfillment`: public, device/IP rate limited; returns configured pickup location, zero pickup fee, and delivery fee only when `MERCH_DELIVERY_FEE_KES` is a valid non-negative integer. Delivery is disabled otherwise. `MERCH_PICKUP_LOCATION` supplies the real collection instruction. No provider is invented.
  The additive `payments: {mpesa: boolean, card: boolean, paystackMobileMoney: boolean}` reports permitted new-payment configuration only: `mpesa` (direct Daraja) is always false under the owner's Paystack-only policy; `card` and `paystackMobileMoney` require explicitly enabled Paystack plus its server secret. The owner confirmed merchant M-Pesa enablement on10November. Stored Daraja/Stripe keys never advertise payment availability or enable fallback. No credentials, provider requests, customer data or independent merchant-approval claims are returned. Responses are `no-store`; missing, malformed or failed options disable new payment submission. Owned-event tickets remain unavailable pending Paystack hosted-checkout finality. Saved payment references remain available independently of these flags.
  Staff order CSVs retain the raw `pay_method` compatibility field and append
  `paystack_ref`. A nonempty Paystack reference identifies its hosted gateway;
  `pay_method='card'` on those rows does not prove the final payment rail. The
  provider's signed channel is recorded in the existing private payment audit.
- Order creation accepts `fulfillment: {method: "pickup" | "delivery", address?: {line1, city, postalCode?}}` for merchandise. Server validation determines the fee. Delivery addresses remain private in `order_delivery_preferences`.
- `GET /api/orders/tracking?id=ORD-…`: public bearer capability limited to order references containing 24 random hexadecimal characters. Returns recorded payment and fulfillment state, handover method and reference; excludes names, contacts, addresses and internal notes. `no-store` response. `/orders/track?ref=…` presents the same record without implying an unrecorded delivery.
- `POST /api/bookings` supports private browser receipts and legacy signed links as documented above. Successful submission clears the tab-scoped booking draft.
- `GET /api/bookings/status?token=…`: signed, expiring 30-day capability; returns only enquiry reference, category, recorded status, preferred date and creation date. Predictable booking IDs and invalid/expired tokens are rejected. `/book/status?token=…` displays the enquiry progress. Both progress pages exclude indexing and send a no-referrer policy.

### Engagement additions
- `GET/POST /api/affiliates`: validated buyer's own application, configured programme terms and refund-adjusted earnings. New applications remain pending review. Attribution activates only for approved applicants who accept the configured current terms.
- `GET/PATCH /api/admin/affiliates`: verified admin with `people` permission; review applications. Optional `?id=24hex` returns the selected affiliate ledger. `/admin/affiliates` applies the same server permission guard.
- `GET/PUT /api/admin/affiliates/program`: `people` permission; configure explicit commission basis points, versioned terms and eligible published owned ticket events. Enabled incomplete programmes are rejected; changed conditions require a new terms version.
- `POST /api/affiliates/terms`: validated buyer accepts the current version for their own approved application. Stale versions return 409.
- `GET /api/affiliates/referral?code=24hex`: anonymous, rate-limited, coalesced read; returns only active-code validity and terms version, no affiliate contact or earnings. The browser captures only validated codes in tab-scoped session storage for up to 24 hours with a visible remove control.
- `POST /api/admin/affiliates/payouts`: `ops_payouts` permission; records an already-made external payment by unique reference. A transaction locks the affiliate ledger, validates payout against refund-adjusted earned balance and logs the actor. This endpoint never transfers money.
- `GET/PUT /api/account/preferences`: authenticated buyer's own optional marketing email consent and supported event interests. Defaults are opt-out. Saving consent synchronizes the account newsletter subscription; opt-outs override newsletter rows. Owner newsletter broadcasts select only consented recipients and optionally filter by a supported `interest`. Transactional email is unaffected. No SMS/push delivery is implied.
- `POST /api/captions`: verified admin with `gallery` permission imports reviewed WebVTT/transcript text. `GET /api/captions?asset=ID` returns only public caption text.

## Customer, commerce and operations additions (10 October 2026)

These contracts describe implemented routes. Provider configuration and recorded
business data determine availability; a ready UI does not establish successful
payment settlement, inbox delivery or third-party account connection.

### GET /api/account and GET /api/account?download=1

Buyer session required. The signed account ID is checked against the current
persisted user and session version before any customer records are returned.
Missing/revoked sessions return 401; unavailable account storage returns 503.
Rate limit: 30 requests/minute/device with a shared-network backstop.

Response: `{profile, orders, tickets, requests, pagination}`. Profile contains the buyer's
own `id`, `name`, `email`, `phone` and `created_at`. Orders are scoped by
`orders.user_id`; each page returns up to 30 orders, 200 tickets and 20 requests.
Tickets are limited to the buyer's paid/fulfilled orders. Privacy requests expose
only the buyer's request reference, kind, status and creation time.

Each stream accepts its own canonical base64url keyset (`orderCursor`,
`ticketCursor`, `requestCursor`). Invalid, repeated or unknown query parameters
return 400. Cursors preserve timestamp microseconds; all queries retain buyer
ownership filters. `pagination` supplies current, first and next links per
stream and an export link. `download=1` exports only the selected bounded page
as `urban-gang-account.json`, with `exportScope: "page"` and continuation links.
Both modes send
`Cache-Control: private, no-store`. Guest purchases are not claimed by matching
an email address alone; ownership is established when purchasing signed in or
through the verified private-capability claim endpoint below. Existing receipt/ticket download capabilities remain separate from
this authenticated account export.

### POST /api/account/recovery

Public credential endpoint with a required trusted Origin, bounded 2 KiB JSON,
120 requests/minute/network and 5 requests/minute/normalized email or opaque
reset token. Shared edge budgets also apply across runtime instances.
Unexpected fields are rejected.

- `{action: "forgot", email}`: valid email required (maximum 254 characters).
  Database, `RESEND_API_KEY` and `SESSION_SECRET` must be configured; unavailable delivery returns
  503 before checking account existence. Known and unknown accounts receive the
  same `{ok: true, message}`. An eligible reset is committed to an encrypted
  durable outbox before acknowledgement; only provider dispatch runs after the
  response. Unknown or ambiguous legacy addresses create no job. A persisted
  one-minute cooldown applies. Acknowledgement does not prove email delivery.
- `{action: "reset", token, password}`: the reset token must be a 43-character
  base64url value; password length is 8–100 characters. Links expire after one
  hour. Only the SHA-256 token hash is stored, with one active link per account.
  Token consumption and password replacement are atomic; invalid, expired or
  previously used links return 400. Success increments the stored buyer session
  version, revokes passkeys, removes pending registration challenges and clears
  `ugt_user` in the same transaction. The permanent passkey account handle is
  retained. APIs validating the current buyer reject older session versions.

Reset messages use Resend and `BOOKINGS_FROM`; this route does not connect Gmail
or add a Gmail inbox integration.

### GET/POST /api/account/verification

Active buyer required; private, no-store responses. GET returns only the buyer's
email, proof status, pending destination, recorded delivery state and whether
delivery is configured. POST requires trusted Origin and bounded 2 KiB JSON.
`{action:"send", email, password}` requires the current password. It verifies
the existing email or adds a phone-only account's first recovery email; it cannot
replace an existing email. An eight-digit, HMAC-protected code expires in 15
minutes, allows five guesses and has a persisted one-minute resend cooldown.
`{action:"confirm", code}` atomically consumes the proof and records email
ownership, bound to buyer, destination and current session version. Codes are
never returned by the API. Encrypted outbox jobs use stable provider idempotency
keys and are retried by the existing email-delivery cron; queued is not delivered.

### GET/POST /api/account/passkeys

GET requires an active buyer and returns only their active key IDs and creation/
last-use times. POST accepts `register-options` (password), `register-finish`
(challenge, credential), `login-options`, `login-finish` (challenge, credential),
or `revoke` (id, password). Unknown fields and bodies over 64 KiB are rejected.
Registration requires a verified email and current password; revocation requires
the current password. Discoverable login requires no email or Google account.
Only HTTPS root/www urbangangtour.co.ke origins and the root RP are accepted.
Resident credentials and user verification are required. Five-minute one-use
challenges are bound to a hashed secure HttpOnly owner cookie; registration is
also bound to buyer/session version. Server signature, origin, RP, challenge,
user-handle and counter checks precede session creation. At most ten active
credentials per account. No authenticator biometric data is stored.

### POST /api/account/orders/claim

Active buyer, trusted Origin and bounded 2 KiB JSON required. Body: `{ref}` with
a strong private ORD reference. The buyer must have a verified email matching
the order's normalized email. One atomic update attaches only an unclaimed order
or confirms existing ownership; another buyer's order cannot be reassigned.
Wrong, missing and ineligible capabilities all return 404. Payment, fulfillment
and ticket entitlement are unchanged. Responses are private/no-store/no-referrer.

### POST /api/account/privacy

Authenticated current buyer, trusted Origin and 3 requests/minute/device.
Body: `{confirmation: "DELETE MY ACCOUNT"}` only. Creates a deletion request
for the signed buyer; an existing `received`/`reviewing` request is returned
rather than duplicated. Response: `{ok: true, request: {id, status, created_at}}`,
with no-store caching. This is a review request, not immediate account deletion,
anonymization or destruction of required financial records. The authenticated
account screen shows the request's recorded status.

### GET/PATCH /api/admin/privacy

Verified super-admin only, never a general buyer or unscoped staff member.
GET returns up to 200 privacy requests with the buyer name/email, recorded
status and resolution to the private Control Room. It sends
`Cache-Control: private, no-store`; limit is 30 reads/minute/device.

PATCH requires a trusted Origin and strict 20 writes/minute/IP. Body:
`{id, status: "reviewing" | "closed", resolution}`. Unknown fields are rejected;
resolution is at most 2,000 characters and requires at least 10 non-whitespace
characters when closing. Missing requests return 404. Updates are audited as
`privacy.request.review`. Closing records the administrator's review outcome;
it does not perform an automatic deletion of accounts or financial ledgers.

### POST /api/checkout/quote

Public same-origin preview, 20 requests/minute/device with the purchase network
backstop. Body: `{items: [{id, qty, variant?, printableName?}], promoCode?, fulfillment?}`.
Limits: 1–30 lines, integer quantities 1–20, product ID up to 80 characters,
variant up to 100, promo code up to 60. Unexpected fields are rejected.

Prices, variant adjustments, promo eligibility, stock and configured delivery
fees are resolved server-side. Success returns
`{total, promoApplied, savings, deliveryFee}` in integer KES with no-store
caching. `savings` reflects the validated base-price reductions. Invalid or
unavailable quotes return 400; a disallowed Origin returns 403.
A quote creates no order, reserves no stock and redeems no promo use. The
subsequent checkout independently validates price and availability again.
Fulfillment rules are the same as `/api/checkout/fulfillment` and order creation;
no carrier integration or delivery fee is inferred from client input.

### GET/POST /api/reviews and moderation

GET `?product=ID` is public and limited to a real catalogue product. Returns
`{ok, reviews, aggregate}` from approved reviews only (up to 50 newest reviews).
The aggregate is calculated from those returned approved records; no fabricated
ratings are inserted into product pages or structured data.

POST requires a validated current buyer and trusted Origin. Body:
`{product_id, author, rating, body}` only. Author length: 2–60; integer rating:
1–5; review text: 5–1,000 characters. Rate limit: 5/minute/device.
The server requires a paid/fulfilled order linked to that buyer's account that
contains the product. Matching email, a browser-supplied order or a self-declared
purchase does not authorize a review. A non-purchaser receives 403
`verified_purchase_required`; anonymous visitors receive 401. Accepted reviews
return `{ok: true, pending: true}` and remain unpublished until moderation.

`GET/POST /api/admin/reviews` retains verified admin and `reviews` permission
checks. POST additionally requires a trusted Origin; `{id, action}` supports
`approve`, `reject` (unpublish without deleting) or `delete`. Public reviews and
product rating schema follow recorded approval, never pending submissions.

### Product photographs, size guides and availability

`POST /api/admin/ops` with `{kind: "product.save", data: {...}}` uses the existing `products`
admin permission and audit trail. Its `data` fields additionally accept
`photos: string[]` and `sizeGuide: string` alongside the established product
fields. Photos are deduplicated and limited to 12 same-origin image paths or
HTTPS URLs without embedded credentials. Size guidance is limited to 4,000
characters. Main product images follow the same URL validation. Unknown product
fields return 400. `GET /api/admin/ops?view=products` returns these persisted
fields to the authorized product editor.

The server-rendered `/shop/:id` detail page reads actual saved photographs and
size guidance. It does not synthesize measurements or product photographs.
`GET /api/site-data/products` remains a public coalesced catalogue read of active
products. It reads the existing schema first, without unrelated admin migrations
on the public request path. Only SQLSTATE `42P01`/`42703` triggers the existing
schema initialisation and one retry; other failures return 503 `catalog_unavailable`
with `no-store`. Internal diagnostics log only a validated SQLSTATE, a fixed
failure category and optional400–599 provider HTTP status; never driver messages,
connection strings, SQL or customer data.
The response contract remains unchanged for active
products: `{ok, products}` includes total stock and per-variant stock, where
`null` means inventory is not tracked and zero means unavailable. A catalogue
outage returns 503 `catalog_unavailable` with no-store caching, rather than a
successful empty shop. Historical orders continue to resolve retired products.

### Public story card reads

Public `/api/site-data/posts` and homepage/presenter cards use a body-free summary
projection with the same approval/hash/revision/time predicate as full articles.
Summary reads keep the one-second in-isolate freshness and fail closed rather
than serving stale publication approvals. Successful story save/delete, editorial
updates and editorial cron invalidate both full and summary read caches.

### Free merchandise name printing

Product administrators can explicitly enable `nameOnBackEnabled: boolean` in
`POST /api/admin/ops` `product.save`. The existing products permission and audit
trail apply. The additive `products.name_on_back_enabled` column defaults to
false for all products; product names and categories never imply eligibility.
Omitting the setting preserves it on edits and leaves new products disabled.
`GET /api/site-data/products` exposes `name_on_back_enabled: boolean` publicly.

Cart, quote, M-Pesa orders, Paystack checkout and Stripe checkout items accept
optional `printableName`. Names are trimmed, normalized to NFC and repeated
spaces are collapsed; the result must be 1–24 Unicode characters, begin with a
letter or number, and contain only letters, combining marks, numbers, spaces,
apostrophes, dots or hyphens. Controls, newlines and unsupported characters
return `invalid_printable_name`. Checkout verifies the product is currently
active and explicitly eligible in the database; ineligible products return
`personalization_not_available`. Catalog failure fails closed.

Printing adds no fee and changes no promo, variant, delivery or stock pricing.
Distinct names remain distinct cart/order lines for production, while the
inventory ledger combines quantities for the same physical product/variant.
The normalized name is stored as `printableName` in the order's existing items
JSONB and appears in merchandise production details in the admin orders view
and on customer receipts. No live product is automatically opted in.

### Reviewed captions and transcripts

`GET /api/captions?asset=ID&format=json` is a public, coalesced read for an owned,
non-adult video from the approved media library. Unknown IDs, photographs and
adult commercial video IDs return 400 before querying storage. Rate limit:
120/minute/device. A video without an imported track returns
`{available: false, asset}` with HTTP 200. Available records return
`{available: true, asset, language, transcript, track}`. `track` is a same-origin
VTT endpoint with an update revision; no personal customer data is exposed.

`GET /api/captions?asset=ID` returns `text/vtt; charset=utf-8` for the stored
reviewed WebVTT. Missing tracks return 404; missing/unavailable storage returns
503. Both successful public modes cache for 30 seconds and send nosniff headers.
Gallery film modals and Reels request metadata for the selected/playing video
and add a caption track and expandable transcript only when one actually exists.
They do not request broken VTT files for every hidden gallery item.

POST requires a verified admin with `gallery` permission and trusted Origin.
Body: `{asset_id, vtt, transcript, language}` only. The asset must be an existing
owned video; WebVTT must begin `WEBVTT` and contain a timed cue. VTT and transcript
are each limited to 100,000 characters; transcript must be non-empty. Language
is a two-letter code with optional uppercase region, for example `en` or `en-KE`.
Success returns `{ok, track}`, audits the import and invalidates the caption
cache. Captions are reviewed imports from recordings; the service does not
invent dialogue or automatically transcribe recordings.

### Durable receipt email and operator recovery

Paid/fulfilled orders with a valid email create a database-backed receipt job.
The job ID is deterministic for the order and delivery purpose; the exact
Resend payload and provider idempotency key are retained across retries.
Claims use expiring leases to prevent concurrent sends. Temporary provider
failures retry with bounded backoff, up to eight attempts. Uncertain sends older
than 20 hours require manual review, before the provider idempotency window
expires. No new ticket ID is minted merely by downloading or retrying an email.

`GET /api/admin/email-delivery`: verified super-admin, 60 reads/minute/device,
private no-store. Returns `{configured, jobs}` with up to 100 job summaries:
order reference, state, attempts, provider reference, bounded error and timing.
Recipient addresses, receipt payloads and credentials are not returned.
States include `queued`, `processing`, `blocked`, `accepted` and `failed`.
`accepted` means the email provider accepted the request; it does not establish
inbox delivery, opening or reading. Unconfigured/unavailable delivery returns 503.

`GET /api/admin/scheduled-jobs` is restricted to verified super-admins, at 60 reads per minute per device. It returns `{ok, jobs}` with a label, status and short detail for each configured job, using the latest run record. Its response is private and uncached. A missing run ledger returns 503.

`POST /api/admin/email-delivery`: same super-admin role, trusted Origin,
10 attempts/minute/device. Body: `{id: "receipt-<40 lowercase hexadecimal>"}`
only. Retains the original payload and safe idempotency window. A job requiring
manual review returns 409 `manual_review_required`; missing provider config
returns 503. This is a receipt recovery tool, not an arbitrary email composer.

`POST /api/internal/cron/email-delivery`: internal scheduler only, protected by
constant-time comparison of `x-ugt-cron` against server-only `UGT_CRON_SECRET`.
Missing secret: 503; incorrect secret: 401; strict rate limit: 20/minute/IP.
Processes up to five due jobs and returns `{ok, outcomes}` privately. The Worker
scheduled handler calls this endpoint through its existing self-reference
binding. It uses the existing configured cron; deployment does not create a new
schedule. Automation requires the self-reference binding, secret, database and
Resend configuration. This does not enable Gmail, SMS or push delivery.

Receipt `accepted` additionally requires a provider ID matching
`^[a-zA-Z0-9_-]{1,100}$` and a successful lease-owned processing-state database
acknowledgement. Missing/invalid acknowledgement remains uncertain under the
original job, payload and provider key; a lost lease cannot mark it accepted.
The eight-attempt/20-hour limits remain unchanged. There is no historical replay.

`POST /api/internal/cron/payment-reconcile` and
`POST /api/internal/cron/ticket-sweeper` retain the same constant-time internal
secret authorization. Every response is private/no-store. Missing or failing
database work returns 503 `{error:"database_unavailable"}` rather than an empty
successful run; other execution failures return 503 `{error:"job_failed"}`.
Missing automation secret returns 503; incorrect secret returns 401. Driver details
are never returned. Genuine empty successful runs preserve their existing shape.
The existing five scheduled dispatches report finite HTTP/transport failures to
Worker logs and reject their background task without logging response bodies or
retrying jobs. No monitoring dashboard, alerting promise or new schedule is added.

### POST/GET /api/performance

POST accepts anonymous bounded Web Vitals samples on the same origin, limited
to 30/minute/device. Body: `{name, value, path}` only; `name` is
`CLS | INP | LCP | FCP | TTFB`. Values must be finite and non-negative;
CLS is bounded to 10, other metrics to 120,000 milliseconds. Path is a public
pathname of at most 250 characters, without query parameters or fragments.
Account, checkout, orders, receipt/ticket, verification, organizer, admin, API
and booking-status paths are rejected. Success: 204; invalid samples: 400;
unavailable monitoring storage: 503.

The browser collector sends only after recorded optional analytics consent.
The sample table stores metric, value, public path and timestamp; it does not
store visitor identity, email, IP, location or a device fingerprint. GET requires
a verified super-admin and returns `{rows}` containing sample counts and p75
values grouped by metric for the last 28 days, with private no-store caching.
This is a reporting window, not a promise that older stored rows are deleted.

### Event tier availability and staff editing

`POST /api/admin/media/upload?purpose=events|stories|campaigns` requires a current
admin with the matching `events`, `content` or `ops_promos` permission and a
trusted Origin. Accepts raw JPG/PNG/WebP, maximum 8 MiB of actual streamed bytes,
with a thirty-second read deadline and MIME/signature checks. Twenty uploads
per minute/IP. Server generates the storage key under its purpose prefix; client
filenames/pathnames cannot select arbitrary storage. Success returns `{url}`
with no-store; 401/403 access, 400 invalid media, 413 size, 408 timeout, 503 storage
failure. Uploads alone do not publish an event/story/campaign. Raw media URLs
are publicly retrievable; this endpoint is not for private customer documents.

`POST /api/admin/ops`, kind `tourEvent.status`, requires Events permission and
trusted Origin. Data is exactly `{id,status,expectedStatus,updatedAt}`. Version
is the exact server-provided timestamp (preserve microseconds). A stale state
or timestamp returns 409 `event_conflict`. Status and audit are atomic and do
not replace schedule, artwork, ticket prices or inventory. Public transitions
require relevant event details; recovered records need explicit editor review.
The canonical lifecycle includes `ongoing`: visible as Happening now, but not
sellable. Schema bootstrap expands the existing CHECK constraint accordingly.
Status changes invalidate event, home and school-tour caches. They do not send
messages, issue refunds or cancel already-issued tickets.

The public event feed coalesces database reads for five seconds and returns
no-store. Cached fallbacks expire fifteen seconds after a successful read;
unavailable/expired snapshots return 503 `{ok:false,events:[],error}`. Discovery
refreshes owned events every twenty seconds while visible, independently of
external-listing refreshes. Its first successful load establishes the change
notification baseline; stale cards are removed on an unavailable response.

Public `/api/site-data/events` includes authoritative per-tier availability,
remaining capacity and per-order minimum/maximum where available. Unknown
capacity is not treated as unlimited. A tier must satisfy its minimum order
size before it is advertised as sellable; overall event availability follows
the actual sellable tiers. Checkout reservations still validate server-side.
The additive `onlineCheckoutAvailable` boolean is a separate public capability,
not stored inventory or lifecycle state. It is false while the Paystack-only
owned-ticket finality gate is closed, even when `sellable` and tier availability
are true. Missing capability data defaults to unavailable. Cards retain real
prices and stock facts but direct visitors to details/contact; owned-event
purchase CTAs and Offer schema are omitted until checkout is supported. Partner
listings retain their verified external organiser ticket destinations.

The existing events-permission-gated `/api/admin/ops` event save validates and
preserves tier `capacity`, `per_order_min` and `per_order_max` instead of dropping
them. Capacity is a non-negative integer; blank capacity leaves sales closed.
Order limits default to 1–20. Until immutable tier identities are implemented,
staff must not rename or reorder tiers after purchases; this is an operating
restriction, not a server-enforced guarantee.

### Contracted / partner event listings (15 October 2026)

Admin Events also accepts ChatGPT briefs through **Paste from ChatGPT**. Parsing
is local to the browser (no AI service or new endpoint): labelled plain text,
Markdown/code blocks and JSON objects/arrays, up to 60,000 characters / 20 events.
Choose one event, review the preview, then use it as a new private draft. Import
never saves, publishes, overwrites records, imports image URLs or ticket prices.
Normal Save event uses the existing authenticated route and permission checks.
Unknown placeholders become blanks; invalid dates/URLs are flagged, not invented.
Optional `partnerDetails.posterCaption` (300 characters) persists accessible
primary-poster text and remains backward-compatible with existing metadata.

### Admin workflow reliability batch (16 October 2026)

`/api/admin/media/upload?purpose=products` uses Products permission and server-owned
admin-products storage keys, with the existing image-size/signature/Origin and
timeout checks. Product editing can create a category by saving a new category
name; the live shop already derives its category filters from published products.

Gallery multi-file selection uses the existing individual authenticated upload
and metadata routes. Client batches are serial and bounded to twenty photos;
errors remain retryable, and successful items are not resent. Metadata INSERT
uses the existing unique URL index for idempotent retries without overwriting
caption/category/publication state. It does not create folders or publish photos.
The public page and public API now share `publishedGallery()`, which reads only
published rows, whitelists fields, coalesces for five seconds and expires stale
fallback snapshots after fifteen seconds. Admin mutations invalidate it. Public
gallery API is no-store; gallery HTML is excluded from the Worker page cache.

Gmail uses bounded requests, per-mailbox/message in-memory reply drafts and
finally-unlocked loading/sending states. Delivery uncertainty never claims sent.
Contacts offer validated WhatsApp links and mail-app/Gmail compose choices, not
automatic sends. No new public contact-data endpoint is introduced. Open editors
are retained across admin module navigation and cleared on logout; this is not
server autosave or refresh-proof draft recovery.

`tourEvent.save` accepts `kind: "partner"` with `partnerDetails` containing
`{organizer,client,role,admission,ticketUrl,institutions,posters,newsSlug}` plus
optional `posterCaption`.
Admission is `external`, `free`, `invitation` or `unconfirmed`. Partner details
are validated with field-addressable errors. Validation failures return
`{error,fields:[{field,label,message,targetId?}]}` without echoing entered values.
`targetId` identifies the specific poster image/caption control. Draft and
pending-review records may retain empty poster captions or an unfinished empty
image URL privately; unsafe supplied URLs and oversized metadata remain rejected.
Publishing, including a quick status change, requires each retained poster row
to have a safe URL and a nonempty caption. Existing complete records keep their
schema. Same-site HTTPS artwork URLs normalize to relative paths; copied
`/blog/slug` or same-site story links normalize to a slug. Seller links retain
the separate external-HTTPS validation and never become local UGT checkout.
Institutions are at most 12 names; posters are at most eight additional `{url,caption}`
objects. HTTPS external seller links reject credentials, local/private IP
hosts and Urban Gang checkout. Links are never fetched server-side.

Drafts can be incomplete. The reconstruction review branch adds `announced`:
a public announcement that never activates Urban Gang checkout. A valid title,
authenticated Events permission and Origin are sufficient to save a basic
announcement. Partner artwork, attribution, date, venue and seller link are
optional; supplied metadata and links are still strictly validated. Missing
values stay unknown, not invented. Ticketed transitions to published/ongoing
require a confirmed date and venue; the commercial resolver also refuses past
or incomplete schedules. Inventory and sale-window checks remain mandatory.
Existing event kinds cannot be changed, preserving ticket ownership.
Partner validation failures from both operations include `fields`, an array of
`{field,label,message}` describing corrections to supplied invalid values.
Entered values are never echoed in these errors. Private drafts remain allowed.
`tourEvent.save` accepts optional `updatedAt` (the exact loaded `updated_at`
timestamp, preserving microseconds). An outdated version returns 409
`event_conflict` without overwriting the event. Omission preserves the legacy
client contract; the current Events editor sends it for existing records.
Successful saves/status changes return `{ok:true,row}`. The editor requires
the confirmed row before clearing entries, retains errors until corrected,
and disables editing while a save is pending. Network timeouts leave the
outcome unconfirmed, not labelled as definitely failed or successful.
Partner tiers are always empty and `sellable` is always false: listing another
company’s event never enables local payment collection or marketplace splits.

Public `GET /api/site-data/events?kind=partner` returns `partnerDetails`
(with the private `client` field omitted across public listings) and
canonical `/events/[slug]` links. Event pages show the original poster gallery,
organiser and team credits, admission and an external availability link for
dated announcements and active listings with a supplied HTTPS seller URL.
These links do not certify inventory or activate local checkout.
Past, paused, postponed and sold-out records never show a buy link. Completed
partner pages remain indexable portfolio work (CreativeWork), not live offers.
Upcoming Event schema credits the actual organiser and does not invent seller
stock. Published matching news slugs provide bidirectional event/story links.
Portfolio and sitemap include public partner records; drafts remain private.

In the reconstruction review branch, `readPublicEvents()` is shared by SSR,
the no-store public API and the dynamic event portfolio. Public school/past
records have canonical `/events/[slug]` pages, and completed records of all
kinds stay discoverable. `/tour-stops` permanently redirects to
`/events?kind=school&period=all`; owned photo archives are not deleted.
Events supports URL-backed `period=upcoming|past|all`, `kind` and text search.
Homepage/portfolio HTML bypasses intermediary page caching. Public snapshots
coalesce for five seconds and cannot survive more than fifteen seconds stale.

### Event categories (reconstruction review branch)

`GET /api/admin/event-categories` requires an authenticated admin with `events`
permission and returns `{ok:true,rows:[{id,name,active,version}]}`. Read/write
limits are 120/30 requests per IP per minute; every reply is private/no-store.
`POST` also requires the approved Origin and accepts at most 4 KiB of JSON:

- Create: `{action:"create",name}`.
- Rename/pause/restore: `{action:"update",id,name,active,version}`.

Names normalize surrounding/repeated whitespace, must be 1–80 characters and
cannot contain control characters. Unknown fields/actions, malformed IDs and
invalid versions are rejected. Names are case-insensitively unique. IDs are
server-generated and stable across renames. Successful writes return
`{ok:true,row}` and atomically audit that category change. Duplicate names and
stale versions return 409 `category_exists` / `category_conflict`; unavailable
storage returns a sanitized 503. There is no delete endpoint or alternate auth.

The additive schema creates `event_categories` and nullable, indexed
`tour_events.category_id` with a restrictive foreign key; no existing event,
order, price or ticket row is rewritten. `tourEvent.save` accepts optional
`categoryId`: a valid ID assigns, `null`/empty clears, omission preserves the
existing assignment. Paused categories cannot be newly assigned; events already
using one can retain it. The assignment predicate is checked in the actual
write as well as preflight. Category editing never changes commercial kind,
status, prices or ticket inventory. The editor waits for explicit category
and event-row acknowledgements, retains unconfirmed entries and asks users to
finish a typed category edit before saving the event.

Public event records expose only category `{id,name}` or `null`, never admin
versions/audit details. The public read does not initialize schema. Public
filter choices derive only from visible events; `eventCategory=<stable-id>`
persists in the Events URL and survives initial loading. Pausing a category
does not hide existing events or remove their public labels.

Admin Events and Content include five owner-supplied editable brief templates.
Starting a template does not persist or publish it. Saving uses the existing
authenticated, module-permission-gated admin routes. Missing original artwork,
Freshers Bash’s year, and unconfirmed new-event roles are not fabricated.

### Additional server configuration

The batch uses existing `DATABASE_URL`, `SESSION_SECRET`, `RESEND_API_KEY` and
`BOOKINGS_FROM`, plus server-owned `UGT_CRON_SECRET` for receipt automation.
`MERCH_PICKUP_LOCATION` provides actual collection instructions;
`MERCH_DELIVERY_FEE_KES` enables delivery only when it contains a non-negative
integer fee. No new R2 binding, public storage credential, browser fingerprint
or unconfigured email/carrier integration is required or implied.
## Story copies and recovery (16 October 2026, review branch)

`GET/POST /api/admin/story-workspace` is content-permission scoped, verifies the
current session, requires strict Origin on writes, and returns `private, no-store`.
GET lists the current actor's copies and permitted removed stories. `?id=<UUID>`
reads an owned copy plus revision metadata; `&revision=<integer>` reads an older
snapshot. POST `saveDraft` accepts `{action,id,revision,content}` and uses an
atomic compare-and-swap plus immutable revision; identical interrupted retries
reconcile, other stale writes return 409. POST `restoreStory` accepts `{action,slug}`
and restores only as unpublished, never overwriting a reused slug. Unexpected
fields/invalid dates/IDs/revisions are rejected; request body limit is 170,000 bytes.
Editable content: slug, headline, section, image, dek, body, date, published,
submitForReview, expectedVersion. Private copies do not mutate public stories.

Story writes through `/api/admin/save` require `expectedVersion`: null for a new
record, exact list `version` for edits/removal. Unversioned writes fail 400; stale
writes fail 409. `deletePost` now means recoverable removal, not a permanent delete.
Restore never republishes or restarts article announcements. See
`docs/admin-story-recovery-20261016.md` for retention, role and verification limits.

## Website content and photo library (18 October 2026, review branch)

`GET/POST /api/admin/website` requires a current session and `site_seo`
permission. Writes require trusted Origin; all responses are private/no-store.
GET accepts `?path=` for exactly `/`, `/about`, `/faq`,
`/author/eugine-micah`, `/author/lucy-ogunde`, returning `{ok,page,versions,canPublish}`.
`page` contains `path,draft,published,version`; an untouched page has version 0,
existing approved default copy and no published override. Last 30 revision
summaries are returned. Public readers never create tables and read only the
published snapshot, with existing content as the unavailable/untouched fallback.
Editable-page HTML is excluded from the Worker public-page cache; published
content is coalesced for five seconds per isolate, with a 15-second stale ceiling.

POST accepts `{action:'save'|'publish',path,version,content}` or
`{action:'restore',path,version,sourceVersion}`. Content is strictly typed:
`title` (120), `summary` (500), `image` (1000, local/HTTPS), `body` (30 paragraphs,
3000 each), `faqs` (30 complete question/answer pairs, 300/3000 characters).
Unknown fields and oversized bodies (150,000 bytes) are rejected. Only owners
publish. Restore changes the private draft only. Snapshot, immutable revision
and audit are one atomic statement; stale versions return 409. The client
confirms path, next version and normalized content, not JSON key order.
This edits page copy/images, not layouts, navigation, legal text or SEO metadata.

`GET/POST /api/admin/media-library` requires a current session and `gallery`
permission, trusted Origin for writes, private/no-store replies and a 4096-byte
write limit. GET returns explicit photo fields, folders and owner capabilities.
Legacy null metadata is normalized for display without rewriting originals.
POST actions:

- `folder.create` with `name`; `folder.rename` with UUID `id`, `version`, `name`.
- `photo.save` with integer `id`, `version`, `caption`, `category`, `altText`.
- `photo.move` with `id`, `version`, `folderId` (UUID or null).
- `photo.publish`, `photo.unpublish`, `photo.trash`, `photo.restore` with `id`, `version`.

Folder names are case-insensitively unique (80 characters). Photo mutations
compare the loaded version and commit an audit atomically. Only owners change
publication, remove/restore or edit already-public photos. Publication requires
nonblank caption/category/description. Trash preserves row, metadata and original
bytes; restore is private. Bulk operations are per-photo commits, not one
transaction: successful items remain saved, failed items remain selected.
Upload batches retain stored URLs for registration retries, so successful byte
uploads do not repeat. Refresh/reopen changed records before retrying stale edits.

Legacy `/api/admin/gallery` still supports idempotent upload registration.
Metadata/publication/removal writes now require a loaded version and delegate to
the same versioned writer. Unversioned writes and legacy reorder return 409
`refresh_media_library`; public ordering is unchanged. No unversioned alternate
writer or destructive file deletion remains in this compatibility endpoint.
Story private-copy confirmations additionally require matching draft ID and next
revision before enabling the explicit story save.
# Operations release — 18 October 2026

## External return accounting — 19 October 2026

`POST /api/admin/save`, kind `orderStatus`, with refund status now requires typed
integer `refundAmount`, `refundReason`, opaque `requestId` (32–128 characters),
`externalReference`, `externalConfirmed:true` and `ticketCodes:[]`. Existing
signed session, orders permission and same-origin gates remain; writes are
rate-limited. This records operator-attested money ALREADY returned outside this
website. It does not call or independently verify a provider refund API.

The order is locked before checking the cumulative budget. Ledger insertion,
ticket revocation, derived full/partial status and audit commit together. Exact
retries return the same refund ID, including after a lost acknowledgement; a
changed request or conflicting external reference returns 409. References are
case-normalized and unique per order. Legacy ledger rows are preserved.

Partial ticket refunds must select exact unused, unvoided tickets at the original
saved unit values. The original position/allocation must be complete and
verifiable. Mixed ticket/merch allocations and historical unallocated partial
refunds require review rather than guessing. A cumulative full return revokes
all remaining tickets. Recording a merchandise return does not automatically
restock an item or promise physical return/exchange handling.

Only new explicitly allocated partial refunds preserve unvoided remaining
tickets in gate checks, PDFs, buyer wallet and ticket pages. Legacy partial
refunds stay blocked. Ticket minting rechecks the locked live order so stale
paid callbacks cannot mint after a refund. No new tickets mint for partials.

`GET /api/admin/refunds?orderId=ORD-...` is orders-permission-only and private,
no-store. It exposes the authorized order's recorded amounts, references and
reasons, not request fingerprints. Receipt PDFs remain limited to paid/fulfilled
orders; a post-refund web record is not a new receipt or provider refund proof.

## Private reply drafts — 19 October 2026

`GET /api/admin/reply-drafts?channel=booking|gmail&context=...` reads only the
current signed-in staff member's draft. Booking drafts require `bookings` module
permission; Gmail drafts require super-admin. Every response is private/no-store.
`PUT` accepts channel, context, subject (200), body (10,000) and expectedVersion
(null for first save, otherwise the server's version). It rejects unexpected
fields, cross-origin writes and bodies over 50,000 bytes. Compare-and-swap
prevents stale tabs overwriting newer edits (409). Identical lost-ack retries
return the existing acknowledgement rather than manufacturing a new revision.

`DELETE` accepts channel, context, expectedVersion only. It clears the text and
keeps a content-free version tombstone so delayed requests cannot restore it.
Private drafts persist until cleared; they do not send, publish or take payments.
Text is stored in the database, not browser localStorage. Logout removes mounted
editor memory, not another staff member's server drafts or permissions.

Each draft has a stable opaque `sendKey` independent of autosave revisions. Gmail
send requests reuse it across refresh, edits and new tabs. An uncertain send is
never automatically resent under a fresh key; changed content under that key
still conflicts. A new key follows explicit draft clearing and new writing.
For migration, a first PUT may include a validated `legacySendKey` from the old
tab's opaque recovery record; subsequent writes cannot change it. Provider
acceptance is distinct from delivery. Draft clearing is distinct from cancellation.

- `POST /api/checkout/session`: public same-origin. An empty body creates a
  signed HttpOnly guest-checkout cookie. Not an account or admin login. No-store.
  Empty-body recovery calls send `X-Checkout-Recovery: 1`. They receive 428
  when the original cookie is missing. They never mint a replacement cookie.
  Successful empty-body responses include a non-authorizing `X-Checkout-Scope`
  label. New Paystack keys include this label so server checkout can reject
  a session switch between verification and submission. A key alone never
  proves ownership. Keep labels and keys out of logs. Legacy keys without a
  recoverable order may require support to verify the earlier transaction.
  Release 4 adds a ticket-hold body and a `GET`; see "Release 4: ticketing" →
  "POST/GET /api/checkout/session (ticket holds)" at the end of this file.
- `POST /api/checkout/recovery`: same-origin signed guest scope; `{key,provider?}` is an
  opaque 32–128 character attempt key. Returns only order ID, total, attempt state
  and payment state. Provider defaults to `mpesa`; `paystack` uses a distinct
  owner/key namespace and may additionally return the original trusted hosted
  authorization URL only while its exact bound card order remains recoverable.
  No contact, address, provider secret or claim nonce is returned. A copied key without the original signed cookie cannot
  recover the order. Missing = 404, missing scope = 428, unavailable = 503.
  Release 4 adds `action:'resend'` (Paystack only); see "Release 4: ticketing" →
  "POST /api/checkout/recovery, action resend".
- `POST /api/paystack/checkout`: same-origin signed guest scope
  Hosted merchandise checkout requests `channels: ['card','mobile_money']` in
  KES. The owner confirmed M-Pesa enabled in the merchant dashboard on10November.
  Paystack collects the payer's number/authorization; UGT never requests their
  PIN. `/api/checkout/fulfillment` exposes `payments.paystackMobileMoney` alongside
  the compatibility card flag; `payments.mpesa` still means direct Daraja and
  remainsfalse. Both hosted rails share the same durable reference/recovery and
  signed exact-amount settlement. The owned-ticket launch gate is separate.
  Initialization/redirect is never proof of payment.
  and opaque `idempotencyKey` required. Existing server pricing, variant, delivery
  and stock checks remain authoritative. Atomic preparation saves the order and
  its delivery snapshot before a single durable initiation claim. An unchanged
  retry recovers its original total/reference/URL rather than starting a second
  payable transaction; changed input conflicts409. An ambiguous provider or URL
  persistence outcome returns202 with the retained order reference and is not
  automatically initialized again. Responses are no-store.
  Owned-ticket input is `{ticket:{eventId,tier,qty},name?,phone?,email?,idempotencyKey}`;
  extra fields, mixed merchandise, delivery and promo/referral values are rejected.
  A separate server-only ticket flag is CLOSED by default. Ticket pricing comes
  from the owned event; finite capacity, lifecycle, schedule, venue, sale window
  and tier identity are rechecked under the event lock. The seat hold and unique
  provider-send claim commit atomically before hosted card/mobile_money initialization.
  Initialization uncertainty, failed charges and abandonment never release a
  potentially payable seat on a local timer. Verified late success reacquires
  actually free capacity or durably records paid/manual-refund-review without
  minting. Existing externally attested full refunds remain the money-return
  workflow; no automatic provider refund is initiated. Turning the ticket flag
  off never disables accounting for already initiated payments. This isolated
  contract is not live merchant, finality or production-capacity certification.
  The deleted merchant account is not used: outbound integration requires explicit
  `PAYSTACK_ENABLED=true` and a server secret. Absent/false fails closed before
  ledger creation/provider dispatch. Replacement credentials alone do not enable
  checkout. Inbound historical notifications retain their signature/ledger guards.
- `POST /api/paystack/webhook`: requires the raw-body HMAC signature and exact
  KES amount, stored card method/reference and recoverable ledger state before
  settlement. Infrastructure failures before acknowledgement return503 for retry.
  Failure notifications do not establish hosted-session cancellation: matching
  `charge.failed` retains the reference/hold and enters reconciliation, not a
  terminal release. Settlement, provider initialization and delivery are distinct.
- `POST /api/marketplace/checkout`: public same-origin, rate-limited, signed
  guest-checkout scope required (428 otherwise); buyer accounts remain optional.
  Accepts only `{eventId,tier,qty,name,email?,idempotencyKey}`; the key uses the
  same 32–128 character Paystack attempt contract. Streamed JSON is bounded to
  8 KiB/5 seconds (413 oversized, 408 stalled). Prices, quantity limits,
  approved organizer/payout configuration, publication, date, venue and finite
  tier capacity are checked server-side. Unknown capacities cannot start sales.
  An absent commission setting retains the existing 8% default; an unavailable
  or invalid setting fails closed. Commission rounding is unchanged.
  The accepted purchase, organizer subaccount, commission/net amounts, bearer
  and requested card/mobile_money channels are saved immutably before one
  dispatch claim and capacity hold. Retries recover that reference and split;
  changed input under a key returns 409. Success returns
  `{ok,id,orderId,total,attemptState,authorizationUrl?}`; unknown initialization
  returns 202 with its reference and no new-payment permission. Responses are
  no-store. Signed success and server verification share capacity-aware
  settlement; mint uses the saved tier name and receipt waits for ticket work.
  Paid money without safe entitlement becomes `paid`/`refund_review` for an
  operator, without an automatic refund. Historical payable marketplace orders
  without the required snapshot also enter review on newly received money;
  existing paid tickets retain their entitlement. There is no historical backfill.
  Browser cancellation, failed charges, abandonment and local hold expiry do
  not establish that a hosted session is no longer payable. Unresolved payable
  holds retain capacity until an authoritative operational resolution. No
  automatic cancellation/refund provider API is implemented by this flow.
  Requested channels/split fields do not certify merchant eligibility or actual
  mobile-money/subaccount settlement; verify those separately before launch.
- Organizer create and marketplace approval require explicit non-negative integer
  tier capacities. Existing records keep unknown capacity until explicitly set.
  Own-event edits serialize with checkout and settlement. Paid or payable
  obligations lock date, venue, city, tier names/prices/order; capacity-only
  updates remain possible if every tier covers sold plus reserved admissions.
  `GET /api/organizer/events/:id` includes `materialLocked` for that UI state.
  Organizer edits parse/validate bounded JSON (32 KiB/5 seconds) before acquiring
  organizer/event locks; slow request uploads cannot hold payment-path locks.
  Existing owned-ticket launch flags and merchandise payment contracts remain
  separate and unchanged.
- New payment initiation is Paystack-only by explicit server policy, independent
  of stored legacy credentials. `POST /api/orders` and
  `POST /api/stripe/checkout` return 503 `paystack_only` before ledger/provider
  effects. Their historical records and signed callbacks are retained; saved
  references use owner-scoped `/api/checkout/recovery` and status reads. No new
  direct M-Pesa or Stripe retry is dispatched through those disabled endpoints.
- Ticket reservations serialize against the event row and count paid orders
  before asynchronous ticket minting. Uncertain payment holds do not expire into
  sellable capacity. Legacy duplicate reservations fail closed for review.
- Ticket/receipt PDF downloads require confirmed payment; voided tickets cannot
  download an active PDF. Personalized documents are private, no-store.
- Admin Gmail sends and booking replies require `requestId` (32–128 opaque
  characters), server module permission and same-origin checks. Accepted means
  Gmail accepted the request, NOT recipient delivery. Uncertain sends return
  202 with `gmail_send_outcome_unknown`; inspect Sent rather than creating a new
  send reference. Retrying accepted requests repairs local history, not resends.
- Public bookings reject altered content under an existing request ID. Matching
  retries return the original status token. Public story scheduling uses Nairobi
  calendar dates; outages return 503 rather than falsely reporting an empty feed.

Release limits: PostgreSQL contention and fake-provider contracts are tested in
isolated local fixtures, not live payment sandboxes. Card rail durability remains
a separate review. A 60,000/min network read budget is not a throughput guarantee;
40,000/min end-to-end capacity needs staging load, database and provider telemetry.
# Editorial library (October 2026)

## Explicit legacy merchandise retirement (25–26 October 2026)

The owner explicitly authorized retiring all fourteen original `p1`–`p14`
designs, not deleting their business history. The existing secret-authenticated
editorial cron may consume `catalogue-retirement/pending-v1` in private KV.
No public upload/write endpoint, session impersonation or new cron is introduced.

The strict `owner_retire_legacy_merch` manifest accepts only the fourteen known
ID/legacy-image pairs, current names and integer prices, an immutable UUID,
explicit source request and a non-future staging cutoff. It expires within six
hours. Ordered locks, unchanged exact values, non-null creation/update times no
later than the cutoff, and a post-lock wall-clock expiry check guard one atomic
batch. Only `active=false` and genuine `updated_at` change. A direct atomic
`audit_log` journal retains previous records; retries cannot re-retire an item
later restored by its owner or reuse a UUID for altered targets.

Count-only outcome is stored at private `catalogue-retirement/status-v1` and in
the cron heartbeat. Public merchandise, checkout catalogue, relevant paths and
sitemap caches are invalidated after success or a successful replay. Expired
catalogue snapshots no longer survive database refresh errors. The public products
JSON also sends no-store to browser/shared caches; only its bounded, coalesced
server query remains cached. Withdrawn merchandise therefore cannot reappear
through HTTP stale-while-revalidate or server stale-on-error fallback.
For the fourteen legacy detail URLs, a GET/HEAD edge check consults that same
public active catalogue before rendering. Confirmed absence converts a streamed
200 not-found shell to a noindex 404; the current renderer is preserved. Failed
catalogue reads return a temporary no-store 503 with Retry-After, not a false
permanent 404. Active/restored products and unrelated preview URLs are not
blocked. Other isolates can retain an unexpired query for its 60-second TTL.

Normal product detail, sitemap/schema and new-checkout reads already require
active records. Accepted pending orders remain eligible for verified settlement;
historical receipts use their stored names/prices. An order accepted just before
retirement may still complete; retirement does not initiate or reverse payment.
Color Blast designs remain previews, with no automatic stock or price approval.

## Owner-approved published story artwork (25 October 2026)

The existing secret-authenticated editorial cron can consume an explicitly
owner-approved `editorial-library/story-artwork-v1` private KV manifest. There
is no new HTTP endpoint, login/session bypass or general content approval.
Strict data binds at most ten unique slugs to existing headline/date/image,
full-record version, separate content-hashed WebP hero (1600×900) and OG
(1200×630), alt text, AI illustration caption, rights and provenance. The request
expires within 24 hours; arbitrary columns, review claims and external assets
are rejected. Uploaded metadata, RIFF/VP8 keyframe framing, dimensions and URL
hashes are verified. This bounded path accepts simple still VP8 WebPs only;
the operator separately decodes approved derivatives before staging exact hashes.

`phase:preview` returns opaque full-record versions only to the private
`editorial-library/story-artwork-status-v1` key. `phase:apply` requires those
exact versions and current public eligibility. One locked SQL statement applies
the entire batch or none, changing only `image`, `asset_manifest` and `updated_at`.
Publication dates, schedules, bodies, review/approval, status and social flags
are untouched. The genuine artwork edit advances modification time and the CMS
optimistic-concurrency token; it does not pretend the artwork existed earlier.
An atomic journal preserves prior records and new assets. An immutable request
UUID/digest plus receipts makes retries harmless; edited, held, deleted/recreated
or private stories cannot be overwritten or republished by replay.

The cron response/heartbeat contains counts and manifest identity only. Public
reads expose only alt/caption/OG and the illustration flag when the current image
matches that manifest's hero; ordinary CMS image changes therefore cannot retain
stale artwork metadata. Article covers use the full 16:9/contain frame only for
approved illustrations; ordinary photograph framing remains unchanged.
The existing media publication gate remains unchanged. No social broadcast,
payment, email or independent fact-check attestation is triggered.

## Completing the remaining assignments (21 October 2026)

The owner's completion request and standing publisher approval authorize the63
finished analytical guides, not the old research outlines. A separate private
`editorial-library/completion-v1` manifest is consumed by the existing
secret-authenticated cron; it is not exposed as an HTTP import/login endpoint.
It binds each saved assignment's original archive SHA, content hash, revision,
unpublished researching state and exact existing date/UTC instant. At most63
full articles in the original30October–31December2026 calendar are accepted.

One ordered, atomic SQL statement registers the immutable manifest digest,
replaces matching assignments, records explicit owner approval and snapshots
the original/new source and review in the private audit journal. The request
expires within24hours. Changed payloads cannot reuse a request UUID; holds,
edits, published records and deleted/recreated originals cannot be overwritten.
Exact original assignment imports are reported as `superseded` after completion
and cannot recreate a deleted finished article. Content, approval and audit roll
back together on error. No fake fact-check attestations or new image rights.

The private heartbeat binds `request_id`, completed `source_sha256` and
`manifest_hash` to `completion:{staged,expired,completed,already,conflicts}`.
Future approved rows remain absent from all public surfaces until
their original Nairobi schedule instants. No social or customer messages fire.
Existing CMS, normal verification workflow and the original ten-target approval
mechanism remain unchanged.

## Explicit publisher decision (20 October 2026)

The owner explicitly approves publishing/scheduling the ten completed analytical
drafts without independent fact-checking. An operator may stage a private
`editorial-library/owner-approval-v1` manifest for the existing secret-authenticated
cron. This is **not** a public endpoint, session bypass or general auto-approval.
It accepts at most ten exact saved hashes/revisions from a named source archive,
only `article` records labelled `Analysis / practical guide`, and expires within
24 hours. Conflicting/edited/held rows and assignments are not approved. Audit
receipts make retries harmless and prevent re-publishing a later-held record.

Review metadata honestly records `facts_checked:false` and owner approval mode.
Existing brand artwork may be reused instead of claiming new image permissions
or rendering a synthetic event photograph. No social broadcast is triggered;
past slots publish at their actual release time, future slots retain EAT dates.
The normal fact/source/image review workflow remains unchanged for other stories.

- `GET /api/admin/editorial[?slug=...]`: current verified Content-permitted
  administrator session required; private/no-store. Lists calendar, due holds
  and scheduler heartbeat, or returns one private source/review/asset record.
- `POST /api/admin/editorial`: verified **super-admin** plus Content permission,
  strict deployment Origin, IP limit 30/minute and streamed 2 MiB/5s JSON limit.
  Unknown fields rejected. No per-agent credentials or anonymous writes.
  - `{action:"preview"|"import",bundle:{version:1,source_sha256,items:[...]}}`.
    Items are strict data with slug, date, offset-aware schedule, title, section,
    description, author, kind (`article`/`assignment`), Markdown, art prompt and
    source metadata. Preview does not write content. Import adds only private
    rows in existing `posts`; matching hashes are unchanged, conflicts reported
    (including concurrent conflicts). No overwrite or automatic approval.
  - `{action:"update",slug,revision,bundle}`: exactly one full item, private
    prepublication rows only; compare-and-swap, clears approval, increments revision.
  - `{action:"approve",slug,revision,review,assets}`: saved full article only.
    Recorded owner checks for facts, rights, originality and safeguarding;
    timestamped HTTPS source notes and public disclosure. Private uploaded
    WebP hero 1600×900 and OG 1200×630, nonempty alt/caption/rights/provenance.
    Illustration caption must identify it. Verifies asset presence/signature/
    dimensions; no remote URL fetching. Exact title/body duplicate screening.
  - `{action:"hold",slug,revision}`: immediately clears approval/publication and
    advances revision. Public read freshness is bounded by one second; private
    media checks likewise. No stale-on-error approval snapshots.
- `/api/internal/cron/editorial` POST: existing `UGT_CRON_SECRET` only, timing-safe
  comparison. Adds one job to the existing quarter-hour scheduled handler,
  **without altering Cloudflare cron configuration**. Imports an operator-staged
  private KV bundle (`editorial-library/pending-v1`) as drafts only; records due
  releases and private heartbeat (`editorial-library/status-v1`). No social,
  email, TV, AI-generation or external model calls. Existing legacy announcements
  explicitly exclude editorial-managed posts even if a flag is mistakenly set.
  After a successful eligible release, a bounded background IndexNow request
  hints the exact committed public article URLs plus `/` and `/blog`. Held/future
  briefs, private source payloads and credential URLs are never sent. The existing
  public domain-verification key is reused. Provider errors and background-task
  registration failures do not change the committed release or its count-only
  response/heartbeat. Notifications are best-effort discovery hints, not a search
  engine's acknowledgement of indexing or a guarantee of Brave/Google ranking.

Publication is based on saved approval revision/hash and UTC due instant, not
the quarter-hour heartbeat. First visibility is within the documented one-second
server read-cache tolerance. No outer HTML/RSS/news/image-sitemap story cache.
Late approvals use their actual approval instant rather than backdating.
Unchanged legacy dates retain day precision. Full articles, all discovery
surfaces and private media share one SQL eligibility predicate. Analysis uses
BlogPosting and is excluded from the news-only sitemap; normal RSS/sitemap still
include it after release. Published URLs receive actual author/disclosure and
separate OG metadata. No automatic factual certification is claimed.

## Owned Instagram archive (GitHub)

- `GET /api/instagram-library`: public, device/network rate-limited and coalesced for15s. Returns `{ok:true,archive}` containing only published general-audience records from the fixed `urban_newsgang` GitHub archive. Upstream failure returns503, not fabricated success. A missing initial archive has no posts.
- `GET|HEAD /instagram-media/:id`: public published-file lookup; supports single byte ranges, ETag and HEAD. Unknown/unpublished files return404; invalid ranges416; invalid upstream size/range502; unavailable storage503. It is not an arbitrary URL proxy.
- `GET /api/admin/instagram-import`: authenticated Gallery staff/owner only, private/no-store. Counts, last archive check and native GitHub workflow/archive links. No secrets or Instagram credentials are returned.
- `POST /api/admin/instagram-import`: owner only, same-origin, strict bounded JSON,3requests/min/device with network backstop. Body `{profile,rightsConfirmed:true,publishGeneral:boolean,autoSync?:boolean}`; only the fixed owned account is accepted. Optional server-only fine-grained GitHub Actions token dispatches the fixed main-branch workflow. GitHub acceptance returns202 `queued`, not completed. Missing direct-dispatch configuration returns503 with the native GitHub workflow link; rejection returns502. No Meta login, cookies or arbitrary scraper input is accepted.

GitHub Actions performs bounded logged-out public retrieval and file verification outside the request path. Immutable media/checkpoints permit retry recovery; the replaceable approved public index drives the gallery/reels without another site build. GitHub archives are public, including unpublished-to-site records; use only owned content approved for public archiving. Private/gated/unavailable content is reported, never bypassed. Original captions are retained, not treated as verified event/ticket details.

### Narrow connected event tools

- `GET /api/admin/connected-tools`: verified super-admin cookie only; list the
  latest 100 credential metadata rows (never hashes/raw credentials).
- `POST /api/admin/connected-tools`: verified super-admin + required trusted
  Origin; JSON `{label, expiresInDays:1..30, scopes:["poster:upload","event:draft"]}`
  (one or both scopes). At most 10 active credentials. Returns raw bearer once
  with metadata; persists SHA-256 only; audits issuer/key ID without raw value.
- `DELETE /api/admin/connected-tools`: same owner/Origin checks; JSON `{id}`;
  revokes immediately for future writes, serialized against active writes.
- `POST /api/editor-tools/posters`: `Authorization: Bearer ugt_edit_…` with
  `poster:upload`; raw PNG/JPEG/WebP with matching signature, max5MiB; returns
  `{posterId,url}`. Existing private admin-events storage, no arbitrary URL fetch.
- `POST /api/editor-tools/drafts`: same bearer with `event:draft`; max16KiB JSON
  `{requestId,kind,name,posterId?,eventDate?,eventTime?,venue?,city?,description?}`.
  requestId is UUID v4; kind is school/ticketed/past. Owned poster only. Always
  inserts a draft with empty tiers; rejects unknown/commercial/publication fields,
  markup and image URLs. Returns `{id,status:"draft",reused}`. Identical requestId
  retries per credential recover the existing ID; changed payload returns409.
- `GET /api/editor-tools/openapi`: public read-only OpenAPI3.1 contract; no data
  or secrets. Setup: `/guides/connected-tools` and repository guide
  `docs/integrations/connected-tools.md`. Local CLI: `scripts/editor-tools.mjs`.

Bearer routes never accept administrator cookies in place of credentials. They
reject foreign browser Origins, preflight credential/scope before reading bytes,
recheck revocation/expiry/scope under the SQL row lock before writes and share a
persistent6/minute +30/day successful-write budget per key. Worker shared network
limits apply before routes. Bodies stream with a15-second deadline; malformed or
oversized bodies fail before storage/event effects. Missing SQL/storage/protection
fails closed. Neither existing-event edits, publication, sales, payments, users
nor general admin access is exposed. ChatGPT Actions require manual API-Key/Bearer
setup; direct attachment transport is intentionally unsupported (no URL downloader).
# Urban News

`GET /api/admin/urban-news` requires authenticated content permission and returns
the private keyset inbox, counts, sanitized provider readiness and configuration.
Optional parameters: `id`, `cursor`, `q` (100 chars), `stage`, `category`.
`POST` requires the same permission, strict same-origin requests and bounded JSON.
Commands: `create`, `save`, `discover`, `generate`, `hold`; owner-only `publish`,
`retract`, `config.save`, `key.save`, `key.delete`. Saved revision/hash/live-version
checks prevent lost updates. Keys are write-only, encrypted and never returned.
Replies are private/no-store. Manual discovery/generation are explicit actions;
automation toggles govern scheduled requests. Neither action approves publication.
The overview includes `configRevision`. `config.save` accepts the exact seven-field
`config` and `expectedConfigRevision`; a stale version returns409 with
`news_config_changed`. Key save/delete accepts `provider` (`gemini`, `openai`,
`qwen`), plus write-only `key` for save, and atomically returns the paused config
and its new revision. Existing admin tabs must reload before another settings save.
`generate` requires `id`, story `expectedRevision`, `requestId`,
`expectedConfigRevision`, `provider` and `model`; the server chooses manual mode.
Scheduled work carries its captured saved revision and requires drafting enabled
at durable dispatch. Both modes recheck recipient, consent and current daily cap;
no browser-supplied scheduled mode or custom provider URL is accepted. Qwen uses
only the fixed Singapore application endpoint and supported `qwen3.8-flash` model.
See [provider setup](docs/platform-integration-operations.md#qwencloud-provider-setup).
`POST /api/internal/cron/urban-news` accepts only the existing server scheduler
credential. Since Release 5 its only scheduler is `.github/workflows/urban-news-publisher.yml`
(neither `site-cron.yml` nor the Worker `scheduled()` handler calls it); see Release 5 below. Public `/api/site-data/posts`, `/blog`, feeds and sitemaps all share
the currently selected publication predicate. See [operations](docs/urban-news-operations.md).

`GET /api/site-data/news-preview` is a public, rate-limited read for the news
link on other pages. It returns the latest photo-ready Kenya report as
`{headline,path}` or `null` while Urban News is disabled or no report is ready.

### Private reading preferences

`GET /api/account/news-preferences` returns only the authenticated buyer’s
`{preferences, version}` (version0 for defaults), with a private ETag.
`PUT` accepts `{preferences, expectedVersion}` and requires that ETag in
`If-Match`, the same-origin request and the current buyer session. A switched
account or stale version returns409 without overwriting either account.
Exact reading fields: homeMarket, followedMarkets (maximum5), topics and
interface language. The form keeps edited choices after a conflict and requires
explicit reloading. These choices neither grant marketing consent nor identify
a reader from their country. Both methods are private/no-store and limited to
30 requests/minute per shared client-IP budget; bodies are bounded to4096bytes.

### Shared public search

`GET /search?q=…` is a server-rendered noindex search page, not an external
article scraper or AI answer API. Query normalization uses Unicode NFKC, whitespace
normalization and a200-character maximum. Public groups are limited to8results
each, scanning at most5000rows per source. Draft/future stories, private or
non-discoverable events, retired products and adult archive films are excluded.
An unavailable source is distinguished from an empty result set; available groups
remain usable. Search URLs are excluded from optional reporting and campaigns.

## Release 2: news engine, editions, breaking news and push alerts (3 December 2026)

### Editions
`/news` is the Kenya edition, `/news/east-africa` covers UG, TZ, RW, BI, SS, SO and ET, and `/news/global` covers everything else. Old `/news?country=XX` links get a real HTTP 308 at the edge to the matching edition. `GET /api/site-data/news-desk` accepts `edition=east-africa|global` so later infinite-scroll pages stay in the reader's edition.

### GET /api/site-data/breaking
Roles: public (anon), read-only. Device rate limit with the network backstop. It returns `200 {id, headline, url, expiresAt}` or `200 null`, `429` when limited and `503` when the store is unavailable. `Cache-Control: public, max-age=15`. Only same-site `/news/...` URLs are ever returned. The flag lives in `settings` under `urban-news:breaking`. The news engine and the desk write it, and it expires after 4 hours by default (48 hours at most). A flag that points at one story (`/news/<slug>`) is only served while that post is published, and an engine-raised flag (`source:'news-engine'`) only while that post's live snapshot is public (`urban_news_public.live`). This follows what readers see, not the editorial stage: editing or holding a live story keeps its published version, and the banner, up. Edition and brief pages pass through. Retracting a story, or holding one that is not yet live, also sets the flag to `active:false` when it points at that story, and clears the cached copies.

### Push alerts: GET /api/push/config, POST /api/push/subscribe, POST /api/push/unsubscribe
Roles: public (anon). All three are rate-limited and same-origin, and unknown fields return 400.
- `subscribe` body: `{subscription:{endpoint,expirationTime,keys:{p256dh,auth}}, topics?:('ke'|'ea'|'global'|'events')[], replaces?}`.
- `unsubscribe` body: `{endpoint}`.
- Until `UGT_VAPID_PUBLIC_KEY`, `UGT_VAPID_PRIVATE_KEY` and a database exist, `config` answers `200 {enabled:false, reason}` and `subscribe`/`unsubscribe` answer `503 {error:'push_unavailable', reason}` (Release 6 contract below).
- No route sends. Sending happens only through the server-side `sendBreakingPush` (3 alerts per edition per Nairobi day) and, since Release 6, `sendEventDropPush` (below). Both require a host approver (Eugine Micah or Lucy Ogunde).
- Only browser push endpoints from known vendors are stored, never contact details.

### Admin: POST /api/admin/urban-news (news engine additions)
- **`key.save`**: accepts 9 providers: gemini, openai, qwen, nvidia, anthropic, deepseek, groq, mistral and openrouter.
  - It also accepts `'auto'`, which detects the provider from the key prefix: `sk-ant-` is Anthropic, `gsk_` is Groq, `sk-or-v1-` is OpenRouter, `nvapi-` is NVIDIA, `AIza` is Gemini, and a bare 32-character key is Mistral.
  - An ambiguous `sk-` key returns `422 news_key_provider_unknown`, so the owner picks the provider. Admin keys and malformed keys return 400 before any network call.
  - The response includes `check: {provider, valid, modelListed, latencyMs, code?}`. The key is never echoed back.
- **`key.check`**: returns `{check}`.
- **`engine.save`**: super_admin only. Body: `{settings:{enabled, factBriefs, aiDrafts, dailyStoryLimit (1-60), perRunLimit (1-4)}, expectedRevision}`.
- **`GET ?view=engine`**: requires the content permission. Returns the engine settings, the live public banner and the open breaking-proposal count (Release 5 shape below).
- **`breaking.clear`**: super_admin only (403 otherwise), same origin check and write rate limit as the other actions. Body: `{action:'breaking.clear'}`; any other field returns 400. Sets the `urban-news:breaking` flag to `active:false`, whoever raised it, clears the cached copies and writes an `audit_log` row (`urbanNews.breaking.clear` with the flag's id, url and source). Returns `200 {ok:true, cleared}`, where `cleared` is false when no active flag existed. There is no `breaking.set`.

`POST /api/internal/cron/urban-news` (requires the `x-ugt-cron` secret) now also reports engine counts (full Release 5 contract below). The engine publishes on its own only stories with at least 2 independent outlets, no gambling or adult material, no sensitive subjects, a host byline, clean text and sourced claims. Deaths are never published automatically: they always wait for a host (`lib/server/news-engine/policy.ts`).

## Release 4: ticketing (3 December 2026)

Owner defaults that are not confirmed yet: 10-minute holds, at most 10 tickets
per order, a 30-minute hold window per session and event, at most 40 tickets
held per network per event, no booking fee, no Turnstile, and promoter codes
that do not discount tickets.

### POST/GET /api/checkout/session (ticket holds)
Roles: public (anon) holding the signed guest-checkout cookie. A hold belongs
only to the caller's own guest scope; no response contains contact details.
All responses are `Cache-Control: no-store`. Same-origin is required for POST.

- **POST, empty body**: unchanged. Creates the guest cookie when missing.
  `200 {ok, created}`. Rate limit 30/min per device (crowd tier,
  `PURCHASE_NETWORK_LIMIT` network backstop). 503 `checkout_session_unavailable`.
- **POST `{eventId, lines:[{tier, qty}]}`**: creates or replaces this session's
  hold on one event. Strict schema: any other field (including a browser price)
  returns 400 `invalid_hold`; `qty:0` drops a tier; `lines:[]` releases the hold.
  - Needs the guest cookie from the empty-body call: without it a non-empty
    hold returns **428 `checkout_session_required`**, and no session is minted.
    (`lines:[]` without a cookie returns `200 {ok, created:false, hold:null}`.)
  - `200 {ok, created:false, hold, serverTime}`; `hold` is
    `{holdId, eventId, expiresAt, lines:[{tier, name, qty, unit, subtotal}], tickets, total, free}`
    priced on the server, or `null` after a release. Correct a device clock with
    `serverTime`.
  - 409 `insufficient_stock` | `max_10_per_order` | `below_min` | `above_max` |
    `event_not_sellable` | `tier_not_sellable` (also every price-0 tier: no free
    order path exists yet) | `hold_expired` | `hold_limit_reached`. A refused
    change leaves the previous hold in place.
  - **Clock**: one clock per session and event. Changing quantities, or releasing
    and re-adding, keeps the first `expiresAt`. A hold that lapsed inside the
    30-minute window (first placement + 30 min) is refused `hold_expired`; after
    the window a fresh 10 minutes may start.
  - **Network cap**: one network (hashed `CF-Connecting-IP`; the raw IP is never
    stored) may hold at most 40 tickets per event at once, across sessions.
    Past it: 409 `hold_limit_reached`. Buyers can still pay without a hold.
  - **Rate limits**: 60/min per device with the `PURCHASE_NETWORK_LIMIT` backstop,
    plus 20/min per guest session (keyed on the signed session, so rotating the
    device cookie gives no extra budget). 429 `too_many_requests`.
  - **Lock**: hold writers serialise per event on an advisory lock and wait at
    most 1 s (`lock_timeout`) for it and the event row, so they cannot queue
    Paystack claim/settlement. A busy event answers **503 `holds_busy`** with
    `Retry-After: 2`. 503 `holds_unavailable` for any other storage failure.
  - Clients: the event-page ticket panel sends one hold on "Continue to
    Checkout" (never per stepper click) and `lines:[]` when the buyer clears
    the selection. Load-test before adding per-click hold writes.
- **GET `?eventId=`** (optional): `200 {ok, holds, serverTime}` for this session
  only; lapsed holds are dropped. Any other parameter: 400 `unexpected_parameter`;
  a bad id: 400 `invalid_event`. Rate limit 120/min per device
  (`PUBLIC_READ_NETWORK_LIMIT`). Without a cookie it returns `holds:[]` and
  creates nothing.
- **Stock**: active holds count as reserved on the event page, Paystack claim,
  organiser tier edits and complimentary issue. The buyer's own hold never
  blocks their own claim. **Paid settlement ignores other buyers' cart holds**
  (`CAPACITY_COUNTS_PAID_SQL`), so a hold can never turn received money into
  `refund_review`. `POST /api/internal/cron/ticket-sweeper` marks lapsed holds
  `expired` and deletes inactive hold rows older than 7 days.
- **Event truth** gains `maxPerOrder: 10` and `holdMinutes: 10`. Price-0 tiers are
  reported `sellable:false` (no free-order path), so the panel, checkout and
  JSON-LD offers agree.
- **Schema (runs on first hold or ticket write, not on public reads)**:
  `ALTER TABLE ticket_reservations ADD COLUMN IF NOT EXISTS holder_net TEXT` and
  partial index `idx_ticket_reservations_cart_net`.

### Ticket checkout changes (POST /api/paystack/checkout, POST /api/marketplace/checkout)
Roles unchanged (public same-origin guest scope).
- **10 tickets per order everywhere**: owned and marketplace ticket selections
  above 10 return 400 `above_max` (owned) / `invalid_ticket` (marketplace
  request parse); tier `per_order_max` is capped at 10. Orders saved before
  Release 4 with up to 20 tickets still settle.
- `paymentMethod` (`card` | `mobile_money`, else 400 `invalid_payment_method`)
  and `referralCode` are accepted on ticket bodies and removed before the strict
  ticket schema. For tickets the method orders Paystack's hosted channels
  (`mobile_money` first for M-PESA) and is recorded as `preferred_channel` in the
  Paystack metadata; a referral code is recorded as `referral_code`. Neither
  changes price, stock or the attempt identity.
- M-PESA is the **hosted Paystack page** today: the CTA reads "Continue to M-PESA
  on Paystack" and the phone field is optional (Paystack asks for the number).
  No direct STK prompt is sent and the buyer is not sent to `/pay` yet.
- Ticket error codes: `invalid_ticket`, `event_not_sellable`, `sold_out`,
  `insufficient_inventory`, `below_min`, `above_max`, `ticket_snapshot_conflict`,
  `reservation_conflict`, `attempt_request_conflict`, `ticket_checkout_unavailable`.
- Admin tier editor (`POST /api/admin/ops` `tourEvent.save`): `per_order_max`
  defaults to 10 and above 10 returns 400 `invalid_tier_order_limits`.

### POST /api/checkout/recovery, action resend
Roles: public (anon) with the signed guest cookie that created the Paystack
attempt. Body `{key, provider:'paystack', action:'resend'}`; other fields 400.
Rate limit 6 per device per 10 minutes (crowd tier) on top of the route's
30/min.

| Response | When |
|---|---|
| `200 {ok, id, resendsRemaining, authorizationUrl}` | Resend allowed: the same Paystack session for the same reference (it can only be paid once) |
| `409 {error:'resend_limit_reached', resendsRemaining:0}` | 2 resends already used (`PAYSTACK_MAX_PROMPT_RESENDS`) |
| `409 {error:'already_paid', id}` | Ledger or Paystack verify says paid |
| `409 {error:'payment_processing', id}` | Paystack is processing or queued |
| `409 {error:'resend_unavailable'}` | No open Paystack session, or not a Paystack attempt |
| `404` / `428` / `429` / `503` | As for recovery |

Schema on first use: `paystack_prompt_resends(order_id, count)`; the cap is
checked before Paystack is called and the count rises by one atomic update. A
true new M-PESA prompt needs a new Paystack reference, which settlement does
not accept yet (it requires reference = order id).

### GET /pay?ref=ORD-…
Public, noindex, canonical `https://urbangangtour.co.ke/pay`. The payment-waiting
screen: polls the existing order status every 3 s for 3 minutes, then every 15 s
up to 15 minutes, then manual. Offers Resend (above), "use a different method"
(the same Paystack session), My Tickets and WhatsApp support. A missing or bad
`ref` shows a "Check your payment" card. **Not linked from checkout yet**: the
ticket checkout still opens Paystack's hosted page, which returns to
`/pay/success`.

### GET /api/calendar/<eventId> (or <eventId>.ics)
Roles: public (anon). Rate limit 30/min per device with the
`PUBLIC_READ_NETWORK_LIMIT` backstop. Any query parameter: 400
`unexpected_param:<name>`; a bad id: 400 `invalid_event`; unknown, hidden or
undated events: 404 `not_found`; lookup failure: 503 `unavailable`; 429 when
limited. Returns `text/calendar` as an attachment (CRLF, lines folded at 75
octets, `DTSTART;TZID=Africa/Nairobi` with a VTIMEZONE block, or an all-day
event when the start time cannot be read). Only public event facts; no order,
ticket or customer data.

### POST /api/tickets/verify: repeat-scan message
Roles unchanged (admin session with `gate_scanner`). A repeat scan
(`result:'used'`) also returns `message: "Already scanned at HH:MM EAT, D Mon YYYY"`;
the gate scanner shows it as the heading. Existing fields are unchanged.

### Affiliate and promoter codes
There are two kinds of code. The existing account programme (24-hex codes, commission in basis points, documented under "Engagement additions") is unchanged. Release 4 adds **promoter codes**: short codes such as `ABC` that an admin issues to a named promoter with a phone number. Both kinds are resolved only on the server.

Rules (server-side, `lib/server/affiliate-program.ts`):
- **Entry.** A code arrives from `?ref=` on the event page or `/checkout` (the event-page panel passes `ref` through to `/checkout`). `resolveCheckoutCode(code)` in `lib/server/promos.ts` tries a real promo code first, then an affiliate code; no ticket path calls it today.
- **Public result.** `resolveAffiliate(code)` returns `{code, kind:'promoter'|'account', discount:{percent,fixed}|null}` or `null`. It never returns the owner's name, phone or earnings.
- **Discount: NOT applied to tickets.** Ticket checkout uses promoter codes for attribution only; the buyer pays the full ticket price. A stored discount (a percentage 1-90 or a flat KES amount, never both) is kept for the owner's pending decision. If the owner approves ticket discounts, they must be applied on the server only (`pricePaystackTicket` and the stored purchase snapshot), never in the browser. Do not tell promoters their code gives buyers a discount.
- **Attribution.** `attachAffiliateCode(orderId, code)` records the promoter code when the ticket order is created. As a fallback, the reward step also reads `context.affiliateCode` from the Paystack attempt.
- **Reward.** `creditAffiliateReward(orderId)` runs from the paid-order `tickets` effect, after `ensureTickets`; a failure is logged and never fails ticket issue or the receipt. It does nothing until the order status is `paid` or `fulfilled`, so a replay after payment still credits it. Each order is decided once.
  - **Payer identity** comes from Paystack's verify API, never from the phone the buyer typed: the M-PESA number Paystack charged (`authorization.mobile_money_number`) or the card's `authorization.signature`. No verified identity (verify unavailable or no field): `unverified_payer`, no reward, flagged for review.
  - The verified M-PESA number, or the typed contact phone, equals the promoter's phone: `self_referral`, no reward, an `affiliate.reward_flagged` audit row.
  - The same verified payer already earned a reward for this event (with any code): `duplicate_payer`, no reward, flagged. A partial unique index on `(event_id, payer_key) WHERE outcome='credited'` enforces this.
  - `rewardKes` × tickets is more than the order total: `reward_exceeds_price`, no reward, flagged.
  - Credited orders reached the code's `cap`: `cap_reached`, no reward. The code also stops resolving.
  - Not a single-event ticket order: no reward.
  - Otherwise `credited`, with reward = `rewardKes` × tickets in the order.
  - A later refund drops the reward from the payable totals.
- **Tables.** `promoter_codes`, `promoter_order_codes` and `promoter_rewards` (with `payer_key`), created on first use: the first admin code request, or the first paid ticket order's `tickets` effect.

### GET/POST/PATCH /api/admin/affiliates/codes
Roles: super_admin, or crew_admin with the `people` or `ops_promos` module. Everyone else gets 403. Writes need a same-origin request. A write that sets `rewardKes` or `cap` (every create sets `rewardKes`) also needs super_admin or the `ops_payouts` module: otherwise 403 `payout_permission_required`.
- `GET` returns `{codes:[{code, ownerName, ownerPhone, discountPct, flatKes, rewardKes, cap, active, createdAt, orders, creditedOrders, paidTickets, grossKes, rewardKesPayable, flagged}]}`.
- `POST` creates a code. Body: `{code, ownerName, ownerPhone, rewardKes, discountPct?, flatKes?, cap?, active?}`.
  - `code` is 3-24 characters of A-Z, 0-9, `_` or `-`, case-insensitive, and stored upper-case.
  - `ownerPhone` must be a Kenyan mobile number. It is stored as `2547XXXXXXXX`.
  - Returns 201 `{code}`, or 409 `code_exists` / `code_conflict` (the code is already used by an `ops_promos` promo code).
- `PATCH` updates a code. Body: `{code, …any of the fields above}`. Setting one discount kind clears the other. Returns 404 `code_not_found` when the code does not exist.
- Unknown fields, bad types or both discount kinds together return 400.
- Every write adds an `affiliate.code_created` or `affiliate.code_updated` audit row. The row lists the changed field names; it does not store the owner's name or phone.

### GET /api/admin/affiliates/sales?code=ABC&format=json|csv
Roles: the same as `/codes`. Without `code`, it covers all codes. Any other query parameter returns 400.
- Rows: `{paidAt, code, orderId, eventId, tickets, totalKes, orderStatus, outcome, rewardKes, payerPhone}`. Only orders decided by the paid-order hook appear. `outcome` is one of `credited`, `self_referral`, `duplicate_payer`, `unverified_payer`, `reward_exceeds_price`, `cap_reached`, `not_ticket_order` (`missing_payer_phone` only on rows decided before the payer-identity fix).
- `payerPhone` is the Paystack-verified M-PESA number, masked (`254722***222`); it is empty for card payers.
- `rewardKes` is 0 once the order is no longer paid, for example after a refund.
- `format=csv` downloads `ugt-affiliate-sales-<code|all>-<date>.csv`. Cells that start with `=`, `+`, `-` or `@` are prefixed with `'` so spreadsheets do not run them as formulas.
- Each read writes an `affiliate.sales_view` or `affiliate.sales_export` audit row.

## Release 5: news providers, breaking approval, scheduled publisher and documents (3 December 2026)

Roles below follow the access control matrix in CLAUDE.md. "Content staff"
means any admin with the `content` module permission (super_admin always has it).
Every `/api/admin/urban-news` call needs an admin session (401) and the content
permission (403); writes also need a same-site Origin (403 `bad_origin`) and are
limited to 30/min per IP; reads to 90/min per IP. Responses are
`Cache-Control: private, no-store` and never contain a provider key beyond its last 4 characters.

### GET /api/admin/urban-news views
- **`?view=keys`** (super_admin only, 403 otherwise; no other parameter, 400): `{ok, keys:{<provider>:{configured, keySource:'managed'|'environment'|'none', last4|null}}}` for all 9 providers (gemini, openai, qwen, nvidia, anthropic, deepseek, groq, mistral, openrouter).
- **`?view=engine`** (content staff): `{ok, engine, engineRevision, breaking, breakingProposals}`.
  - `breaking` is the live public banner, read from the same stored flag readers see (`publicBreaking(readBreakingSetting())`): `{headline, href, expiresAt}` or `null`. A cleared, expired or inactive flag is `null`.
  - `breakingProposals` is the number of open proposals (status `proposed`, not expired), or `null` when they cannot be counted.
- **`?view=breaking`** (content staff): `{ok, banner, proposals, hosts, canClear, you}`.
  - `banner`: `{live:{id, headline, url, expiresAt}|null, active, source:'engine'|'desk'|null, approvedBy}`.
  - `proposals`: `[{id, headline, url, live, edition, score, outlets, watchlisted, status, createdAt, expiresAt}]`, or `null` if listing fails. Candidate ids and decision metadata stay server-side.
  - `hosts`: `[{slug:'eugine-micah', name:'Eugine Micah'}, {slug:'lucy-ogunde', name:'Lucy Ogunde'}]`.
  - `canClear`: true for super_admin only.
  - `you`: `{host: <host slug>|null, canDecide}`. `host` is the host this session is linked to on the server (see "Who decides breaking news"); `canDecide` says whether this session may approve or reject.
- **`?view=provider-attempts[&candidateId=<uuid>][&limit=1..200]`** (super_admin only, 403 otherwise): the provider attempts ledger, newest first: `{ok, attempts:[{id, job:'draft'|'classification', candidateId, provider, model, outcome:'started'|'succeeded'|'failed'|'skipped', code, inputTokens, outputTokens, reservedCents, at}]}`. No key, prompt or output text is stored. An invalid `candidateId`, `limit` or any other parameter returns 400 `invalid_news_request`.

### POST /api/admin/urban-news actions (Release 5)
- **`key.save`** (super_admin): the response adds `keyHint:{provider, last4}` (last 4 characters only) when a key was saved, plus `check:{provider, valid, modelListed, latencyMs, code?}`.
- **`budget.save`** (super_admin): `budget` may now include an optional `dailyCaps:{<provider>: 0..1000}` (network attempts per provider per UTC day; 0 stops that provider; a missing provider keeps its default: anthropic 20, openai 20, gemini 30, deepseek 30, qwen 40, nvidia 40, groq 200, mistral 200, openrouter 100). Unknown providers, negative, fractional or larger values return 400. `providers.budget.dailyCaps` is returned in every readiness payload when the owner has set any.
- **`breaking.approve`** `{id, host?}` and **`breaking.reject`** `{id}`: see below. Any other field returns 400.
- **`breaking.clear`** (super_admin, unchanged): additionally ends every open engine breaking window (`urban_news_engine_publications.breaking_until`), so no admin view reports a banner that is gone.

### Who decides breaking news (breaking.approve / breaking.reject)
The engine only proposes. The public banner, and the push alert, need a host's approval here.
- **Identity:** the session must be an individual Google-signed-in admin. The shared access-code session (actor `admin`), a recovery session, a scheduler or any automated actor gets **403 `breaking_approver_required`**.
- **Who may decide:** until the owner confirms that newsroom staff may approve, only the **owner (super_admin)** or an admin whose email is linked to a host in the Worker variable **`URBAN_NEWS_HOST_EMAILS`** (`eugine-micah=<email>,lucy-ogunde=<email>`) may approve or reject. Anyone else, crew admins with `content` included, gets **403 `breaking_host_required`**.
- **The host comes from the session, never the body.** `host` in the body is optional and only a cross-check: naming a different host than the session's returns **403 `breaking_host_mismatch`**; an unknown slug returns 400.
- **Push:** the public push is sent only when the session is a linked host, in that host's name. Otherwise (for example the owner's own account when it is not linked) the banner is set and `push` is `{sent:false, reason:'not_host'}`.
- **Stored:** the acting admin's email (`decided_by`) and the linked host slug (`decided_host`, or null) on the proposal, `approvedBy`/`approvedHost` on the banner flag, and `host` in the `urban_news_audit` row. If the flag or audit row cannot be written the whole approval is rolled back (503 `newsroom_unavailable`).
- **A live owner/desk-set banner is never replaced:** 409 `breaking_banner_in_use`.
- `breaking.approve` returns `{ok, id, approvedBy, host, banner:{headline, url, expiresAt}, push:{sent, delivered?, complete?, reason?}}`. `complete:false` means more subscribers remain; the scheduled publisher finishes the send. A failed push never undoes the banner.
- `breaking.reject` returns `{ok, id, rejected:true}`. Nothing public changes.
- Failures: `proposal_not_found` 404 `breaking_not_found`; 409 `breaking_already_decided`, `breaking_expired`, `breaking_story_not_live`, `breaking_banner_in_use`; 400 `invalid_news_request`.

### POST /api/internal/cron/urban-news (scheduler only)
- **Roles:** none. Only the `x-ugt-cron` secret (`UGT_CRON_SECRET`), compared in constant time (both sides SHA-256 hashed first); missing or wrong returns 401 `unauthorized`. 12/min per IP. 503 `news_scheduler_not_configured` without the secret.
- **Scheduler:** `.github/workflows/urban-news-publisher.yml` only (minutes 4, 14, …, 54 plus manual dispatch). The Worker `scheduled()` handler and `site-cron.yml` no longer call it.
- **Body:** empty, or exactly `{"job":"publisher"}`. Anything else (unknown fields, another job, non-JSON, over 256 bytes) returns 400 `invalid_request`.
- **200:** the existing run fields (`ok, state, code?, released, automaticPublished, engine:{…}`) plus
  - `counts:{intake, deduped, corroborated, drafted, readyForReview, published, held, breaking, proposals, failed, released, discovered}` (numbers only), where `breaking` is clusters that scored as breaking and `proposals` new proposals filed for a host;
  - `pushResume:{stories, delivered, completed}|null`: host-approved breaking pushes the approval request left unfinished, continued from their stored cursor (only sends already started for a proposal a linked host approved in the last 6 hours; never a new push).
  - `state` may be `needs_human` (every AI provider failed; the story is held for a host) or `blocked` (for example `news_mode_disabled`).
- **503:** the run failed or its outcome is unknown; the body carries a code only.
- The route adds no publication path: automatic publication stays exactly `lib/server/news-engine/policy.ts`, and the public banner is only ever raised by a host approval.

### POST /api/internal/cron/editorial (scheduler only)
- **Roles:** none; `x-ugt-cron` secret only, constant-time (401 otherwise). Every internal cron route (`editorial`, `email-delivery`, `content-announcements`, `payment-reconcile`, `ticket-sweeper`, `urban-news`) now uses the shared hashed comparison in `lib/server/cron-auth.ts`.
- Each owner-staged step runs on its own. A failing step reports `{staged:true, ok:false, error:'<step>_failed'}` and the response adds `degraded: string[]`; the status stays 200.
- A heartbeat write failure no longer causes a 503. 503 `editorial_check_failed` only when `releaseDueEditorial` itself fails.

### GET /api/admin/ops/pdf
- **Roles (unchanged):** 401 without an admin session; `doc` needs `ops_invoices`, `budget` needs `ops_budgeter`, `report` is super_admin only.
- Unknown query parameters return 400 `unknown_parameter`. Ids must be positive integers (400 `missing_id` / `missing_eventId`). These checks run before any database read.
- 422 `budget_unreadable`; 500 `{error:'pdf_failed'}` with no internal detail.
- Headers: `Cache-Control: private, no-store`, `Cloudflare-CDN-Cache-Control: no-store`, `X-Content-Type-Options: nosniff`. PDFs are drawn with jsPDF (Worker-safe); `@react-pdf/renderer` is no longer imported by any route, including `/api/receipts/<id>/pdf` and `/api/tickets/<code>/pdf`.
- Document Generator preview/generate read their HTML masters through `lib/server/document-templates.ts` (disk under Node, the `ASSETS` binding on the Worker).
- Document and invoice serial numbers use the Nairobi calendar year.

### GET /api/admin/data
- **`?view=today`** (the `orders` permission; super_admin always): `{ok, today:{day:'YYYY-MM-DD', paidOrders, revenue, pendingOrders, ticketsIssued|null, complimentaryTickets, partial:false}}` on the Nairobi calendar. Aggregates only: no order rows or contact details. Used by the Control Room home instead of downloading `view=orders` and `view=tickets`.
- `?view=stats` revenue now counts `paid` and `fulfilled` orders.
- `?view=orders` no longer returns the raw Paystack payloads (`paystack_ticket`, `paystack_marketplace`).
- All views are limited to 120/min per IP (429 `too_many_requests`). A database failure returns 500 `{error:'admin_data_unavailable'}`, never the database's error text.

### Control Room (client only, no route change)
- Sessions is an owner-only tab; System is hidden from crew admins (the server already refused them).
- The home reads `/api/admin/data?view=stats|worklist|today`, `/api/admin/urban-news?stage=review` and `?view=engine`, and (owner only) `/api/admin/email-delivery` and `/api/admin/scheduled-jobs`.

### New tables and columns (created on first use)
- `urban_news_provider_attempts` (provider attempts ledger) and `urban_news_provider_budget.daily_caps`.
- `urban_news_breaking_proposals`, plus column `decided_host` (added by `ALTER TABLE … ADD COLUMN IF NOT EXISTS`).
- `urban_news_breaking_checks` (one remembered model opinion per story cluster for an hour, so a held cluster is not re-classified and re-billed every tick).

## Release 6: push alerts, Google News SEO and advertising (3 December 2026)

### GET /api/push/config
Roles: public (anon), read-only. Device rate limit (30/min) with the `PUBLIC_READ_NETWORK_LIMIT` backstop; 429 `too_many_requests`. `Cache-Control: public, max-age=300`.
- `200 {enabled:true, publicKey, topics}`. `publicKey` is the VAPID public key only. `topics` lists the topics that have a host-approved sender, today `['ke','ea','global']`; the client shows a toggle for each listed topic only. `'events'` is accepted by `subscribe` but will be listed here only once an admin action calls `sendEventDropPush` with a host approver.
- `200 {enabled:false, reason:'push_not_configured'|'push_storage_unavailable'}` while the VAPID secrets or the database are missing. Clients hide the bell, the soft prompt and the opt-in card.

### POST /api/push/subscribe and POST /api/push/unsubscribe
Roles: public (anon), same-origin, rate-limited per device, unknown fields 400 (unchanged).
- `subscribe`: `503 {error:'push_unavailable', reason:'push_not_configured'|'push_storage_unavailable'}` while push is off; `503 {error:'push_unavailable'}` on a storage failure. Changing topics re-posts the same subscription with the new `topics`.
- `unsubscribe`: `503 {error:'push_unavailable'}` without a database or on a storage failure. It deletes the stored subscription.
- Endpoint hosts are limited to the browser vendors' push services (https, port 443, no credentials).

### Server-only senders (no route)
- `sendBreakingPush` (unchanged contract): 3 alerts per edition per Nairobi day, host approver required.
- `sendEventDropPush({id, slug, title, summary, approvedBy})`: sends to the `events` topic only, refuses anything without a host approver, a valid event slug and allowed content, and has its own cap of 3 per Nairobi day. No route or admin action calls it yet, so no event-drop alert can go out.
- A push service answer of 404/410 deletes the subscription; 5 consecutive failures delete it too.

### Push tables (created or altered on first use by `ensurePushSchema`)
- `push_receipts(send_id, endpoint_hash, status, created_at)`: one row per delivery attempt with the push service's HTTP status (201 = accepted), written before any 404/410 deletion and deleted after 30 days (`RECEIPT_RETENTION_DAYS`). No contact details.
- `push_sends.kind` (`'breaking'|'event'`, default `'breaking'`) and `push_sends.approved_by` (the approving host's name), added with `ALTER TABLE … ADD COLUMN IF NOT EXISTS`.
- `push_subscriptions.last_status` now records the real push service status.

### Marketing campaigns (Release 6)
Roles unchanged: `GET/POST /api/admin/campaigns` require an admin with `ops_promos` (or the owner); `GET /api/campaigns` is public.
- New optional field `sponsored: boolean` (paid campaign). Anything other than a boolean returns 400 `invalid_campaign`; omitted means `false`. Stored in `marketing_campaigns.sponsored BOOLEAN NOT NULL DEFAULT false` (added on first use with `ALTER TABLE … ADD COLUMN IF NOT EXISTS`, so every existing campaign starts as the team's own). The audit detail records it. `GET /api/campaigns` now includes `sponsored` on each public campaign.
- Labels: a paid campaign shows a visible "Sponsored" label on its banner, its pop-up, ad slots and the Sponsor tile. The team's own campaigns appear in ad slots labelled "From Urban Gang Tour", never in the Sponsor tile, and their banner and pop-up carry no label.
- `POST /api/admin/campaigns` returns 400 `invalid_campaign` for gambling, betting or adult wording in any public field (name, headline, description, button label, link, image). Brand names are matched as whole words and also inside a compacted copy of each field (look-alike letters folded, punctuation and spaces removed, and digit look-alikes folded in text fields), so "Sport-Pesa", "S.portpesa", "B3tika" or a Cyrillic "о" are refused. `GET /api/campaigns` leaves out existing campaigns that match.

### Ad inventory (server-rendered, no route)
- `/news`, `/news/east-africa` and `/news/global` load `loadAdInventory(editionPath)`: the Sponsor tile shows the top live paid campaign targeting that path (or nothing), and the feed slot draws from the same inventory.
- `/events` passes `loadSponsorTile('/events')` to the events band.
- `/news/[slug]` wraps the story body in `AdInventoryProvider` with `loadAdInventory('/news/'+slug)`, read only when the story has a slot. Slots are planned by `planStoryAds`: none in stories under 400 words, the first after the third text paragraph, at most one per 400 words, never straight after a subheading and never after the last paragraph.
- No slot, tile or `adsbygoogle` markup renders on `/checkout`, `/pay`, `/tickets`, `/my-tickets`, `/organizer` or `/admin`. On a client-side move onto those routes the loader pauses ad requests and removes units Auto ads already placed (in-page, anchor and vignette).
- The inventory reads only what the public already sees (`publicCampaigns`, `readPublicEvents`), never throws, and is empty without a database.

### /advertise
Public page (anon). Its enquiry form posts to the existing `POST /api/contact` (contract above; subject "Advertising enquiry: {organisation}"). No new endpoint.

### IndexNow for Urban News
- `POST /api/admin/urban-news` action `publish` (owner only, unchanged): when the published or corrected story is live now (`publishedAt <= now`), `after()` sends IndexNow for the story, `/news`, `/news/east-africa`, `/news/global`, `/news-sitemap.xml` and `/feed.xml`. A story scheduled for later is not pinged here.
- `POST /api/internal/cron/urban-news` (scheduler only): one IndexNow request per run, after the lease is released, covering every story that run made live (scheduled releases, automatic chart briefs and news-engine stories). Response shape unchanged.
- Delivery stays bounded (4 s) and non-fatal; only the status and URL count are logged.

### GET /news-sitemap.xml
Roles: public (anon).
- `<news:name>Urban News</news:name>` (was "Urban News — Urban Gang Tour"), matching the Publisher Center name.
- `news:publication_date` is the original publication time in Nairobi time with `+03:00`; `news:title` is the cleaned headline the page shows as its H1. Only stories from the last 48 hours; entries with unreadable dates are skipped.
- Headers: `Cache-Control: public, max-age=0, s-maxage=300, must-revalidate` and `Cloudflare-CDN-Cache-Control: public, max-age=300` (was `no-store`).
- On Cloudflare the Worker keeps an anonymous `GET` (no query, no session cookie, no `Authorization`, no `no-cache`) in `caches.default` for 5 minutes (`publicFeedCacheSeconds` in `public-cache-policy.mjs`). The release label is part of the cache key. There is no purge on publish, so a new story can take up to 5 minutes to appear here.

### New public pages
- `/ownership` (founders, newsroom and accountability; the masthead for the Urban News publisher JSON-LD) and `/advertise` are in the sitemap, `data/public-page-routes.json` and the footer.
- `/settings/notifications` (push alert settings) is linked from the footer, is `noindex, follow` and stays out of the sitemap.

## Urban News read side (Group D, 3 December 2026)

### POST /api/news/read
Roles: public (anon). The engaged-read beacon behind Trending, sent by story pages (`ReadBeacon`) after 10 seconds on screen or half the page scrolled, once per story per browser session. Body: exactly `{"id":"<post slug or brief id>"}` (at most 256 bytes; any other field, a non-string or a malformed id is `400`). The id must be a listed public story (`400 unknown_story` otherwise). `403` cross-origin (`sameOrigin`, so a missing Origin from `sendBeacon` is accepted), `404` when Urban News is off, `429` past 30 reads a minute per device (per-device tier, `PUBLIC_READ_NETWORK_LIMIT` backstop per IP), `503` when the counter cannot be written, `204` when counted. Crawler, preview and script user agents get `204` and are not counted. Storage: `news_reads(story_id, hour, reads)` hourly totals only, deleted after 30 days. No IP address, cookie, device id, user id or user agent is stored; the IP and device cookie are used only in memory by the rate limiter.

### Trending, Top Stories and Latest
- Trending covers stories reported within 7 days and never repeats Top Stories or the headline strip. A story with at least 20 reads in 24 hours scores 0.7 × its share of the busiest story's decayed reads (Σ reads·0.5^(age_h/8) over 48 hours, cached 5 minutes) plus 0.3 × the editorial score (freshness, independent sources, confirmation); other stories use the editorial score alone.
- Top Stories rank by publication freshness. A story whose source is older than 7 days cannot lead, and Top carries at most one chart story. The headline strip shows the newest five of Latest.
- Stories without a photo are listed with their first-party Urban News card (`/news-cards/…`). Until the chart lane only publishes on a change, list pages show at most two chart stories each and one chart story per artist per week (search shows all).
- Lists show one story per event (`lib/shared/news-event-key.ts`, C1: shared Apple track or album, the same normalized article URL, or alike wording in one 48-hour bucket), keeping the newest. This also applies to `/feed.xml` and the sitemaps. A post whose public snapshot has `supersededBy` answers 301 to that story and is not listed.
- `/news/latest`: every edition, newest first, the past 48 hours, 20 per page (`?page=n`), its own canonical, `no-store`. Read dots and "new since you last looked" come from this browser's storage only.

### GET /api/health/news (additions)
`frontNewestPublishedAt` (the newest story the edition fronts can list) and `lastEngineRunAt` (the engine's newest logged pass, `urban_news_engine_runs`, cached 60 seconds; `null` before the first pass or without a database), beside the existing `dbLatestPublishedAt`.

## Urban News Magazine (monthly digital issue, 3 December 2026)

Fully automatic: on the 1st (Africa/Nairobi) the previous month's issue is built from our own published Urban News stories (ranked by engaged reads, then page hits, then recency, per edition), our chart tracking and UGT events; the AI provider chain writes the editors' letter, cover lines and section intros from those stories only (template copy when no key or every provider fails). GitHub Actions renders the A4 PDF and a 6-10 slide 1080x1350 carousel, uploads them to private KV storage, the issue is published at `/magazine/YYYY-MM`, and the carousel is posted to Instagram when connected. Byline: Eugine Micah and Lucy Ogunde. Tables (created on first use): `magazine_issues(id 'YYYY-MM', title, cover, sections, price_kes, status building|built|published|unpublished, pdf_key, slides, instagram, revision, ...)`, `magazine_purchases(order_id -> orders, issue_id, amount_kes, emailed_at)`. No contact details are stored in either; orders keep them under the existing admin rules.

### Digital product kind
An order line id `digital:magazine:YYYY-MM` (qty 1, unit = the issue's `price_kes`) is a digital product: no stock movement, no merch fulfilment, no ticket, no tracking link. Settlement is the unchanged Paystack webhook -> `settlePaystackOrder` path (paid only when Paystack's KES amount equals the stored total); the `tickets` payment effect then emails the download link (idempotent per order; `/api/internal/cron/magazine` retries unsent ones).

### Public pages
`/magazine` (issue list, CollectionPage + BreadcrumbList JSON-LD), `/magazine/YYYY-MM` (cover, cover lines, contents preview, price, buy form; Product + Offer JSON-LD in KES), `/magazine/success?ref=ORD-...` and `/magazine/library` (both `noindex`). Each has its own canonical.

### GET /api/magazine
Roles: public. Per-device rate limit, public-read backstop. `200 {issues:[{id,title,monthLabel,priceKes,publishedAt,cover:{headline,standfirst,coverLines,image,slide},contents:[{title,items}],pageCount}]}`. Published, rendered issues only; never storage keys or buyer data.

### GET /api/magazine/{YYYY-MM}/slides/{n}
Roles: public (Instagram fetches these). JPEG 1080x1350 for a published issue, `n` 1-10; `404` otherwise. The PDF has no public path.

### POST /api/magazine/checkout
Roles: anyone (guest or signed-in buyer). Same-origin; requires the guest checkout cookie from `POST /api/checkout/session` (`428`). Rate limit 8/min per device, `PURCHASE_NETWORK_LIMIT` backstop. Body (strict; any other field, e.g. a price, is `400 unexpected_field:<name>`): `{issueId:'YYYY-MM', email, name?, phone?, idempotencyKey (32-128 [A-Za-z0-9_-]), paymentMethod?:'card'|'mobile_money'}`. The amount is the issue record's `price_kes` read on the server. Idempotent through the Paystack attempt ledger: the same session + key returns the same order and Paystack session. `200 {ok,orderId,total,attemptState:'ready',authorizationUrl}` | `202 {ok,orderId,total,attemptState}` | `400` | `404 issue_not_available` | `409 attempt_request_conflict` | `429` | `503 card_not_configured|magazine_checkout_unavailable`. Paystack returns the buyer to `/magazine/success?ref=ORD-...`.

### POST /api/magazine/download-link
Roles: the order's holder, exactly as receipts (`accessibleReceiptOrder`): a strong `ORD-` reference is the capability, a legacy reference needs the signed-in owning buyer, admins need the `orders` perm; anyone else `404`. Same-origin; 30/min per device. Body exactly `{orderId}` (`400` otherwise). If Paystack already confirms payment the order is settled here (verify -> `settlePaystackOrder`, amount must match; verification is limited to 6/min per order). `200 {ok,state:'ready',url:'/api/magazine/download?token=…',expiresAt,issueId,title}` (link valid 15 minutes) | `202 {ok,state:'pending'}` | `409 {ok:false,state:'unavailable'}` (refunded/failed) | `404`.

### GET /api/magazine/download?token=
Roles: holder of an unexpired HMAC link for one order and one issue (`MAGAZINE_DOWNLOAD_SECRET`, else `SESSION_SECRET`). Re-checks on every request that the order is still paid at the exact server price (a refund ends access). `200 application/pdf` attachment, `private, no-store`, `noindex` | `403` bad/expired link or unpaid | `404` | `429`. Email links are valid 24 hours; `/magazine/success?ref=` mints fresh ones.

### GET /api/magazine/library
Roles: signed-in buyer, own rows only (server-validated session user id); `401` otherwise. `200 {issues:[{orderId,issueId,title,purchasedAt}]}`.

### Admin: /api/admin/magazine (Control Room -> Magazine, `app/admin/MagazineDesk.tsx`)
Roles: super_admin, or crew_admin with the `content` perm for GET/POST/PATCH; DELETE is super_admin only. Mutations need a trusted Origin and are written to `audit_log`.
- `GET` -> `{issues:[admin view incl. status, price, revision, slides, buyers (count only)], instagram:{autopost}, defaults:{priceKes:200}, storage, renderDispatch}`
- `POST {action:'build'|'rebuild'|'render'|'post_instagram', id}` (rebuild keeps price and an edited title; `409 insufficient_stories|issue_exists|build_in_progress|instagram_not_connected|issue_not_published`)
- `PATCH {id, expectedRevision, title?, priceKes? (20-100000 whole KES), status?:'published'|'unpublished'}` (`409 issue_changed|issue_not_rendered`); a new price or title re-renders the slides.
- `DELETE ?id=YYYY-MM` (`409 issue_has_buyers` while any paid buyer holds it; unpublish instead).
- `GET /api/admin/magazine/preview?id=&kind=pdf|slide|slides|html|slide-html&n=` same read roles: PDF, one slide, all slides as a `.zip`, or the layout HTML.

### Scheduler and render hand-off (secret `x-ugt-cron` = `UGT_CRON_SECRET`, constant-time; 401 otherwise)
- `POST /api/internal/cron/magazine` (empty body; scheduler.mjs every 15-minute slot): `200 {ok,due:'YYYY-MM'|null,build:'built'|'issue_exists'|'build_in_progress'|'insufficient_stories'|'not_due',render?,emails:{sent,failed}}`; `503 magazine_disabled` when `UGT_MAGAZINE_ENABLED=false`, `magazine_not_configured`, `magazine_cron_failed`.
- `GET|PUT|POST /api/internal/cron/magazine/render` (`.github/workflows/magazine.yml`, `scripts/magazine/render.mjs`): GET `?issue=&ensure=1` layout HTML; PUT `?issue=&revision=&kind=pdf|slide&n=` raw bytes (PDF <=24 MB; slide JPEG exactly 1080x1350 and <400 KB, else `400`); POST `?issue=&revision=` completes, publishes (unless the owner unpublished) and posts to Instagram. `409 issue_changed` for a stale render.

### Configuration
`INSTAGRAM_USER_ID` + `META_ACCESS_TOKEN` (or the existing `META_IG_USER_ID` + `META_IG_TOKEN`) enable the carousel auto-post; without them the desk shows the slides with a download-all button. `GH_DISPATCH_TOKEN` (already used by the scheduler) starts the render right after a build; otherwise the workflow's `0 3 1 * *` schedule renders it. Storage is the existing `UGT_MEDIA` KV binding under the private `magazine-private/` prefix, which `/media/*` never serves. `UGT_MAGAZINE_ENABLED=false` pauses the monthly build.

## Autonomous newsroom (owner decision, 3 December 2026)

- `POST /api/internal/cron/urban-news` (scheduler only, `x-ugt-cron`) now also runs the breaking autopilot (`lib/server/news-engine/autopilot.ts`) after each pass and returns `autopilot:{enabled,approved,pushed,skipped}|null`.
- The autopilot approves the engine's open breaking proposals for stories that are already live: at most 3 banners per edition per Nairobi day, 90 minutes apart; the push is skipped 22:00-07:00 EAT and when VAPID keys are missing. Approvals are recorded as `decided_by='urban-news-autopilot'` and pushes as `approved_by='Urban News autopilot'`, never under a host's name.
- Worker variable `URBAN_NEWS_AUTOPILOT=off` returns to host approval. Hosts keep `breaking.approve`, `breaking.reject` and `breaking.clear` (roles unchanged).
- Automatic publication policy: a death publishes with three independent newsrooms and a public-figure subject; sensitive topics need three newsrooms and a public subject; stories involving children never publish automatically. New reasons: `death_needs_public_figure`, `sensitive_needs_three_outlets`, `minor_protected`, `private_person_protected`.

## Credited source photos (owner decision, 3 December 2026)

- An engine story with no library photo may carry `urban_news_public.sourceImage {url, credit, sourceUrl}`: the declared share image (og:image) of one of its cited reports, found by `lib/server/news-engine/source-image.ts` at publication. The image is never copied or altered; readers load the publisher's file, and the story page shows "Photo: <publisher>" linking to the report. Logos, placeholders, non-https images and images declared under 1,000px wide are skipped; a miss keeps the Urban News card. NewsArticle JSON-LD and og:image still use our own images.

## Provider key switches, autonomous writing and search submission (3 December 2026)

- `POST /api/admin/urban-news {action:'key.toggle',provider,active}` - super_admin only, strict body. Turns one saved key on or off without deleting it; an off key is never used for drafting, checks or classification. 404 `news_key_unavailable` when no key is saved. `GET ?view=keys` now returns `active` per provider.
- Saved keys are on by default (existing keys included) and saving a key no longer pauses drafting. The engine writes whenever a key is on and "Use AI providers for full drafts" is on; the budget provider switches and the terms tick no longer block scheduled drafting (manual drafts still need the terms tick).
- Every event page (upcoming, past, school, partner) carries Event JSON-LD with its images; ticket offers only on bookable pages.
- `GET /video-sitemap.xml` (public) lists every owned film; listed in robots.txt and IndexNow.
- `POST /api/internal/cron/search-console` (scheduler only, `x-ugt-cron`) every 6 hours resubmits all sitemaps to Google Search Console (needs the service account as an Owner of the property; otherwise reports `not_owner`) and pings IndexNow. `?force=1` runs it immediately.
