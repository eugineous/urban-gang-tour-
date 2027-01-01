# Restricted school photo delivery — review-only pilot
**Not deployed, no real photos or grants, no production database changes.**
The public gallery remains independent. A public recap must contain only an
independently approved public asset; joining this restricted programme never
makes an image searchable or publicly downloadable.

## Existing infrastructure audit
`lib/server/media.ts` validates an explicit prefix allowlist; the existing
`app/media/[...path]/route.ts` calls mediaKey first, then checks gallery
publication from PostgreSQL and fails closed without that read. Never use
gallery/mediaPut or a public CDN/image resizer for restricted objects.
`UGT_MEDIA` already supplies durable KV object bytes; KV is not the grant
authority (eventual consistency). The proposed opaque prefix
`school-restricted-v1/<album>/<asset>/<thumbnail|original>` is not included
in mediaKey's allowlist. PostgreSQL via the existing q() adapter is the
authoritative live grant/session/assignment/approval/revocation database.
No new namespace, vendor, paid service, or automatic schema initializer.
Before activation, exact deployed old renderer and Worker routes must be
audited to confirm every public /media, upload, ASSETS, sitemap, workers.dev,
cache, image-resizer and service-worker route rejects the new prefix.

## School handoff and owner approval
1. Owner checks school/guardian permission for the **restricted intended
   recipient/channel** and exact asset, separate from any permission to publish.
   Record opaque evidence reference in private approval records, not student
   names or personal identifiers in this public-facing subsystem. School
   coordinator determines eligible recipient(s) and authorized photo subset.
2. Process each approved image into sanitized delivery derivatives before
   storage. The shared public-download companion is being implemented as
   `stampSchoolPhoto(bytes,mime,{title,creator,copyrightHolder,source})`
   in lib/server/school-photo-download.ts. Restricted source attribution is
   exact official `https://urbangangtour.co.ke/school-photos` only, never an
   access URL, secret, storage key or student identity. Verify actual creator/
   rightsholder; strip EXIF/GPS/XMP/IPTC/private text, preserve pixel dimensions,
   write approved attribution only. Reject malformed/animated/orientation
   issues requiring unsafe transformation. Do not store raw camera originals
   in the restricted delivery prefix. The name "original" here means the
   approved full-resolution stamped derivative, not raw original. Both
   variants ≤1 MiB and SHA-256 recorded on approval; runtime verifies bytes
   against approved digest. No real import performed. Companion dependency,
   ingestion verification and storage budget are preconditions, not claimed
   integrated in this branch.
3. Owner-only `createSchoolPhotoOwnerReview` is the review interface:
   explicit enabled gate + caller's verified per-operation owner authority,
   specific approved asset IDs (one album, 1–500), expiry up to 7 days and
   no later than album expiry. Atomic SQL grants precisely these assets,
   returns code only after durable verified acknowledgement. One independent
   100-bit 20-character code for each approved recipient handoff (no shared
   classroom password). Print grouped code or QR encoding returned
   fragment-only URL, distributed privately by school coordinator. This is
   possession-based authorization, not proof of student identity; forwarded
   unused codes may be used by a recipient. Do not issue on a public post or
   say screenshots/downloaded copies can be recalled.
4. Single-use redemption stores only HMAC of code and new session token, in
   one SQL statement. 30-minute scoped Secure HttpOnly SameSite Strict
   cookie, no student signup, no query token. QR fragment autofills only,
   then immediately clears fragment; visitor deliberately submits. An
   expired, consumed, lost, or forwarded code cannot be reused: owner
   revokes prior grant and issues a fresh one after authorized school
   handoff. No code recovery or raw-code logging.
5. Owner review operations revoke a grant or withdraw an asset via verified
   permission, future asset/thumb/download access denied immediately by DB
   check. Every object read rechecks after KV fetch; in-flight or previously
   saved files cannot be recalled. Session logout also revokes session.

## Candidate boundaries
All routes live under /school-photos to narrow cookie Path. Standalone
delivery handler not wired into Worker, production gate defaults false.
POST session/logout exact same origin; body bounded 256 bytes + 5s.
Per-network minute HMAC bucket (existing PostgreSQL, no raw IP persisted),
120 attempts/minute, missing guard fails closed. Review bounded retention
and existing shared DO strict network policy before activation; no rate
maintenance job installed. All responses private/no-store/noindex/nofollow,
no external scripts, restrictive CSP, no query strings, no public asset
URL, no ETag/range cache, no personal details. Only approved opaque asset id
and generic label appear in UI; direct URL, HEAD, range, old cookie all
re-authorize before bytes. No alternate provider/fallback, no raw error logs.

## Evidence and outstanding gates
Node synthetic tests run real candidate handler with mocked authorization,
bytes and bounded rate policy; SQL tests verify exact parameterized queries
and joins, not actual database execution. Owner callback only a mock;
real Control Room authority, migrations and verified existing provider
schema permissions require separate review, no live schema init.
Browser fixture uses synthetic image and intercepts every request on
Pixel 7/iPhone 13 Chromium device profiles (not actual iOS Safari).
Local Playwright browser binary absent after environment reset; official
CDN download returned 403. Hosted synthetic browser CI supplied, no claim
of passing until verified. No paid services, external emails, permissions,
grant generation with real data, or production deployment. Do not expose a
public generic download button or advertise student access as enabled until
explicit owner approval, metadata ingestion and all integrated gates pass.
