# Image sitemap transfer candidate

Source baseline 90b70767a6f1e1b9a9bd051221cc6f356c855fcd. Current image sitemap previously fetched all public gallery photo URLs/captions, then canonicalized and de-duplicated before discarding everything beyond 1,000 unique images per page. For a 10k-photo gallery this consumes the entire gallery transfer even when only the first 1k are usable.

Bounded keyset pages use exactly the existing published/nonremoved/photograph predicates and order (including nullable sort order). Stop at 1,000 accepted canonical URLs, not 1,000 raw rows. Existing URL whitelist and first-caption selection retained. If a later read fails, the helper throws and no partial DB gallery appears; the established static/product/event sitemap behavior stays intact. No caching of stale/private records, no writes or DDL, no event/ticket capacity change. Duplicate/invalid-heavy data may require more bounded pages; total row scan not unconditionally limited, but normal 10k unique gallery transfers 1,000 rows (4 queries at 250); per-request DB byte/CPU provider costs not measured. This is a transfer improvement, not a claim that all 10k images are discoverable under the one-URL 1000-image limit.

`node scripts/check-image-sitemap-capacity.mjs`: five actual TS source helper/route synthetic tests pass using mocked DB query implementation, exact old canonical output against 10k rows, dedup/invalid, nullable order, empty/no private records, all-or-nothing on intermediate failure. No production database calls or deployment, actual Postgres fixture/EXPLAIN and retained live compiled route integration remain required. SEO expansion into per-album/paginated canonical sitemap URLs is separate and must not imply unverified public pages.

## Retained compiled route and exact scope

Live worker c1c212a81c870e30987971f1be1f1dbbb64062ce856f5f04d6e5f3c7a60327d3, 26,802,497 chars; wrapper b6b46e2fe55e928e9bbad71ffaf8af3e9fb7ea1865a6bbaf4f4c5c227de2f0d7. Actual `require_route123` compiled image sitemap GET function n has exactly one matching gallery SELECT. The narrow patch changes only that gallery try-block, inserting the same source helper converted to JavaScript inside a scoped IIFE, retaining existing URL canonicalizer and all other code.

**Known pre-existing source-vs-live mismatches (separate work, not corrected by capacity patch):**
- Source no longer iterates news archives and excludes urban-news gallery collection. Retained route still loads news archive and lacks explicit urban-news collection exclusion. The existing wrapper strips retired news/galleries from XML at public boundary; route-level fixture verifies raw legacy behavior unchanged, not new disclosure. This extra source read is a candidate for separate exact change, after proving all wrapper and graph scopes.
- Source excludes retired merchandise IDs; retained product SQL only filters active. Candidate leaves this query untouched, so it does not introduce a new product exposure but also does not fix pre-existing mismatch. Separate exact retired ID list/source parity fix recommended; test actual product availability policy and canonical links first.
- Existing event poster SQL/status/slug validation and partner metadata guard match source; no changes. Private event, malformed partner, adult and video fixture exclusion verified.

Actual live connector read-only dry run produced Worker SHA **9d9ead673df0459cee496f3723934a54a1dd02c4529783bab6b3dc2641242ad4**, 26,803,932 chars; all nine Worker guards and two unchanged wrapper guards unique, 50 modules, Worker export marker preserved, reverse exact original. No deployment. Run:
- `node scripts/stage-image-sitemap-capacity.mjs worker.js tour-public.mjs` (exact downloaded module source, validation only)
- `node scripts/check-image-sitemap-capacity.mjs` (five synthetic source tests)
- `node scripts/check-image-sitemap-retained.mjs` (four actual compiled route closure tests; successful XML byte-identical, failure XML byte-identical to old single failed read, unrelated queries unchanged)
- `node scripts/check-image-sitemap-capacity-pglite.mjs` (actual in-memory Postgres fixture; prepared but NOT run in child because PGlite unavailable; root may run from its independent fixture checkout)
