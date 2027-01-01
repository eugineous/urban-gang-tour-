# Restricted photos within Gallery — owner and MAIN integration review
**Supersedes the earlier standalone portal prototype in PR327.** Do not merge
or activate that prototype alone. Gallery is the only public destination;
this source candidate does not add a public navigation item or a second
School Photos page. Public independently approved photo downloads are
unrestricted by this private capability.

## Exact current architecture and integration
- Public canonical school album `/gallery/<slug>` remains the normal Gallery.
  `app/gallery/RestrictedSchoolAlbum.tsx` supplies compact, in-place
  school-code unlock, list, enlarge, previous/next/back and Save links only
  when verified available. `useVerifiedRestrictedAvailability(slug,knownSchoolAlbum)`
  defaults false and makes a credentials-omitted no-store public projection
  read only for a known school album. It does not expose private IDs or
  record counts. Gallery agent must mount within the existing overlay/direct
  album only. No changes to Gallery page, public gallery data, or PR324.
- JSON-only MAIN backing API:
  GET /school-photos/availability/<slug>, GET /school-photos/album/<slug>,
  POST /school-photos/session/<slug>, POST /school-photos/logout,
  GET/HEAD /school-photos/asset/<opaque-id>/{thumbnail,view,download}.
  Bare /school-photos is 404, no standalone public HTML. Availability true
  requires explicit `public_unlock_entry=true` approval, approved unexpired
  nonrevoked album and at least one approved nonwithdrawn asset. Failed/
  unknown reads default false or honest 503. The code and session scope are
  bound to the exact canonical slug in PostgreSQL.
- Source Next route `app/school-photos/[[...path]]/route.js` uses existing
  q()/hasDb() and UGT_MEDIA binding via OpenNext context with no schema init.
  Default disabled unless UGT_SCHOOL_PHOTOS_ENABLED=true,
  UGT_SCHOOL_PHOTOS_SCHEMA_VERIFIED=v1 and dedicated SCHOOL_PHOTO_SECRET
  (32+ characters), verified provider and existing KV binding. No new paid
  resource. Never enable until all activation checks below pass.
- Internal owner desk `/admin/school-photos` is accessed from the existing
  Gallery/Media admin only after integration. No top-level public/control
  navigation item. `school-photos/main-boundary.mjs` is hooked into exact
  base control-room.mjs after the existing durable v2 owner session check
  and before other routes/raw-cookie handling. Requires current.version=2
  and exact owner email; strips all browser-supplied cookies and bearer,
  forwards only existing verified ugt_admin bridge in-process to MAIN.
  Source Next admin route re-checks verifyAdminSession/isSuperAdmin and
  exact adminActor against CONTROL_ROOM_APPROVER. Crew, password-only,
  raw-cookie/unauthenticated requests denied. The shared patch is exact
  reversible with full SHA guard; do not blindly apply to changed live
  retained source.
- Owner desk reads verified bounded approved album/asset/grant state and
  shows private digest-checked thumbnail for selection, explicit permission
  confirmation, expiry 24h/48h/7d max, one-time code and real local QR,
  list grants status and explicit revoke/withdraw. Atomic issue request
  HMAC unique constraint prevents accidental native form re-submit; no raw
  code stored or shown again. QR defaults to canonical Gallery URL WITHOUT
  bearer; school privately distributes individual code separately.
  Optional invitation fragment supported only through separate
  UGT_SCHOOL_PHOTO_FRAGMENT_VERIFIED=true after actual renderer/analytics
  review proves early hash removal; keep false for first release. No code
  appears in URL query, logs, storage, public markup or public sitemap.
- Existing `lib/server/media.ts` rejects unknown prefix; public
  `app/media/[...path]/route.ts` uses mediaKey then authoritative gallery
  publication. Restricted opaque UGT_MEDIA prefix
  school-restricted-v1/<album>/<asset>/{thumbnail,original} is NOT accepted
  by public mediaKey. MAIN boundary also denies that public /media prefix.
  Verify actual deployed retained routes, workers.dev, CDN/image resizers,
  service worker, sitemap, assets, renderer forwarding and caches before
  activation. No cross-worker credential or private object forwarding.

## Owner permission + ingestion
School/guardian permission must explicitly cover restricted recipient/channel
and each photo. Independent approval is needed before any public recap.
Record opaque approval evidence reference and verified canonical school slug;
never student names/phone numbers in this subsystem. Explicit consent to show
generic unlock in public album is separate `public_unlock_entry` flag,
default false; owner must verify it before issuance. Per approved recipient
one 100-bit code, not a shared class password. Possession is authorization,
not proof of individual identity. Forwarded unused codes may be redeemed;
school coordinator distributes privately. Code single-use, expires ≤7 days;
session cookie 30 minutes, Secure HttpOnly Strict path /school-photos.
PostgreSQL grants, assignments, album/asset approvals, withdrawal and expiry
checked on every direct view/thumb/download/HEAD; after KV read recheck
before bytes, approved digest equality, no range/ETag cache, no error leakage.
Revoke or withdraw stops future requests; saved copies cannot be recalled.

`school-photos/ingestion-preflight.mjs` is deliberately dry-run: requires
explicit permission, exact canonical `https://urbangangtour.co.ke/gallery/<verified-slug>`
attribution, real independently verified creator/rightsholder, title free
of personal identifiers, two valid static image variants ≤1MiB. Inject the
separately reviewed PR326 `stampSchoolPhoto` and verified dimension reader,
reject dimension change, prepare private keys + digests + reserved-byte count.
"original" means sanitized approved full-resolution delivery derivative,
never raw camera file. PR326 head ae466b090ce5ac2df6dbeddcf03b555ab2d0f139 supplies exact shared
registry and stamp validator. Production adapters import validSchoolAlbum
from that shared module; companion must land first (do not copy or invent
registry entries). Actual authorized companion source in a temporary Node
fixture plus this preflight passed synthetic 640×480 PNG dimensions and
canonical Gallery attribution, refused unknown slug/fragment. Companion
tests separately cover JPEG/PNG/WebP pixel preservation. No raw upload. No direct raw upload or fallback.

Storage ingestion write/approval UI is still intentionally absent; it must use
existing media-budget verified 500MiB/100 writes-day application ceiling,
reserve each private derivative before KV put, confirm digest/size/readback
before marking approved DB row, fail closed on unknown result, reconcile
orphans without blind deletion. No auto schema init or provider writes.
Only previously reviewed, processed and stored assets are eligible in owner
desk. Actual school grant issuance remains disabled until approved migration,
backup/restore and quota verification, verified existing rate retention and daily admission in actual Workerd, exact
trusted real owner session tests, explicit evidence, ingestion and withdrawal
workflow, private renderer and actual MAIN Worker tests, Gallery agent mount,
headed Android/iOS Safari verification, and owner UI approval.

## Request admission and storage budget
No new binding or paid service. Existing UGT_RATE_LIMITER Durable Object
scopes: availability/anonymous/attempt 120 per minute per HMAC network,
authenticated network 1,200/minute plus 120/minute per HMAC session, and
4,000 admitted operations per UTC day global pilot budget. All approved
requests check applicable budgets before DB/KV; code redemption uses the
same existing DO inside the bounded request handler. Missing DO/secret or
unverified verdict fails closed; exceeded budget returns 429. Daily guard
runs only after relevant network/session succeeds, adding one DO operation
at this low pilot volume. No SQL rate table, no raw IP/token stored; existing
shared class alarm deletes minute records after expiry and daily record at
UTC reset, verified synthetic class execution. No private bytes cached.
Every request still reaches/counts against Worker before application guard;
rejects may consume Worker and some DO quota. This is not an account-wide
quota guard or promise of unlimited free usage; existing account-wide
monitor and provider usage verification remain required. Owner internal
approval thumbnails/actions are separately authenticated and not counted in
public pilot cap. Keep pilot small.
 
Initial 12 thumbnail buttons with lazy images, explicit Show more batches
of 12; no all-image prefetch or remote private cache. Measured exact
localhost Chromium 20-asset synthetic fixture on BOTH Pixel7 and iPhone13:
31 private API requests, including unknown album/wrong code and deliberate
clean/expired/revoked probes: availability2, session2, album2,
thumbnail21, view2, download2, logout0. Initial max12 asserted before
explicit pagination. These are adversarial fixture counts, NOT projections.
 
Illustrative school cohort budget (actual use varies): per recipient
availability1 + album precheck1 + code1 + listing1 + up to12 lazy thumbs +
3 full views + 3 saves + logout1 = up to23 admitted operations. 50 recipients
~1,150; 100 ~2,300; 150 ~3,450 under 4,000/day before retries/revisits or
other gallery availability. Split larger cohorts across days, account for
actual usage, and stop before global/app/provider limits. Each successful
media request does two DB permission checks and one KV read; 18 media
operations per recipient implies 36 DB checks and 18 KV reads (~1,800
permission checks and 900 KV reads for 50 recipients), sizes/transfer vary.
DO calls per admitted operation: 2 for anonymous/availability/credential
or up to3 for authenticated reads; rejects can still count. Existing media
budget is 500MiB storage and 100 writes per day application ceiling, not
additional private capacity. Two derivatives per photo consume two writes;
check actual remaining quota and reserve exact bytes. No payment/billing.
 
## Proof
16/16 synthetic Node tests, actual disposable PGlite 0.3.14 schema SQL
including exact slug scope, explicit availability default false, selected
asset subset and atomic issue request dedupe, single-use redemption, revoke,
withdraw and expiry; real Chromium 158.0.8127.0 localhost HTTPS Pixel7 and
iPhone13 viewport tests with no external requests: public recap link
remains, unknown school unlock hidden, wrong code denies, correct code
in-place Gallery image enlargement, previous/back, actual image decode
and actual download, revoked/expired access denied. Actual separate owner
browser test using same PGlite, real qrcode PNG and two separate browser
sessions (owner and student): nonowner denied, owner sees approved thumbnail,
explicit code issuance, canonical QR no bearer by default, duplicate native
form resubmit blocked, student sees selected asset only, revoke blocks
existing student session. Synthetic data only. iPhone Chromium profile
is not actual Safari. UI preview files supplied separately; old standalone
portal previews obsolete. Source Next routes syntax checked; full Next build,
actual Workerd integrated release and real provider schema not verified.
No real grants, photos, messages, schema init, external charges or deployment.
