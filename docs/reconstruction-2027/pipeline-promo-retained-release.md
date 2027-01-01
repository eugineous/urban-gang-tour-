# Pipeline and Promos retained operations guard

Final strict candidate built by the coordinating agent and exercised against the exact retained modules with the checklist and payment dispatcher chain. It is not evidence of a production mutation.

Exact module SHA-256: `794528a207b4eccb4299e2c2f636e5727d808186ebc7f05c1bd10c630ac9e92b`. Deterministic gzip SHA-256: `915ab70c5ece80001b8ce16c63457a61f5e11cb10c0b4743e3624f51e71cd228`. The branch contains the exact compressed artifact `pipeline-promo-ops/retained-runtime.mjs.gz.b64`, whose base64 text was re-fetched and matched byte for byte. Verify the decoded raw SHA before use; rerun the chained fixture if either preceding dispatcher changes.

Final exact three-module Workerd run: PASS as independently executed and reported by the coordinating agent against the pipeline/promo module above, checklist SHA-256 `dc97d4ac30af79ef702814bdf90e0be0fbfd33a0f557146b6bd5da0ae49aded0`, and final payment SHA-256 `34562d08afb398473294c7e56cd2c7c1ac6cff9a34cde21b9de82ab98ded92aa`. No production traffic or records used. The child read-only sandbox could not create Miniflare temporary directories; the coordinating agent ran the exact fixture in its writable environment.

## Guarded scope
- Only the `leads` and `promos` GET views and six exact `lead.*`/`promo.*` mutations are intercepted.
- Existing Next permission mapping remains `ops_pipeline` and `ops_promos`. Retained guard independently revalidates the wrapper-authenticated token against the original live `/api/admin/me`, checks the matching identity and accepts only `super_admin` or correctly scoped `crew_admin`.
- New Next and retained paths share one query/validation core. Neither runs schema bootstrap/DDL/seeding for these views or mutations. Missing tables or unavailable providers fail closed. No secondary database write fallback.
- Scoped records have opaque content revision tokens. SQL update/delete predicates evaluate them atomically. Lead conversion locks the existing lead, inserts only when ready and unlinked, links and audits in the same statement. Existing linked leads and consumed promos cannot be deleted; used promos can be deactivated. The source of the money, school or customer details is not inferred.
- Creation does not have a durable idempotency key. Never repeat an unconfirmed create blindly; check the saved record. Concurrent separate create requests remain a future backend concern.

## Wrapper chain
Retained deployment insertion must be after the exact verified checklist and payment guard forwarding, before raw-cookie forwarding to the legacy app:
```js
const pipelinePromoResult=await retainedPipelinePromo(req,current,live,env,ctx);
if(pipelinePromoResult instanceof Response)return pipelinePromoResult;
if(pipelinePromoResult?.forward)req=pipelinePromoResult.forward;
```
Use module import matching the exact uploaded artifact, preserve unrelated wrapper bytes, keep existing approvals/AI/social/payment/checklist bindings unchanged. Do not deploy prior unverified or superseded artifacts.

## Exact artifact and test commands
```bash
npx wrangler deploy --dry-run --config pipeline-promo-ops/wrangler.module.toml --outdir /tmp/ugt-pipeline-promo-module
node scripts/check-pipeline-promos-sql.mjs
node scripts/check-pipeline-promos-retained.mjs
node scripts/check-pipeline-promos-retained-workerd.mjs /tmp/ugt-pipeline-promo-module/retained.js /path/to/exact-checklist/retained.js /path/to/exact-payment/retained.js
node scripts/check-pipeline-promos-compiled-ui.mjs /path/to/exact-admin-bundle/admin.js
```
The two optional Workerd fixture arguments are the actual preceding retained modules. Workerd asserts identity and scope denial, alias and malformed body denial, bounded byte-preserving unrelated forwarding, no bootstrap/seed, exact protected-kind interception and outage/conflict behavior. Its DB is synthetic. The isolated PGlite test executes actual PostgreSQL statements, including rollback if the audit insert fails; it does not claim concurrent multi-connection proof against live PostgreSQL.

## Complete lists without fiction
The current guard reads up to 501 leads or 201 promos. At more than 500 leads or 200 promos it returns explicit 409 overflow, not a partial list or fictitious empty record set. Client requires `complete:true`; failed/overflow reads block mutations. This is a temporary fail-closed bound, not scalable pagination.

Next increment:
1. Use a backwards-compatible paged API keyed by immutable numeric `id` with `limit<=200`, first-page max ID watermark, and opaque next cursor. Verify every page; never mark partial data complete. Prefer server-side search/stage/status filters and separate authoritative counts; keep current pages usable while remaining pages load. Do not hold a database transaction across browser paging requests. Label counts with their as-of read time, and use revision CAS for edits after browsing.
2. For an imported Booking, query the exact related booking ID server-side (scoped access), rather than hoping a recent list contains the lead. Serialize related-booking creation with a transaction or idempotency key; don't add uniqueness constraints until historical duplicate data has been reviewed and safely reconciled.
3. Add request idempotency keys for new lead and promo creation, and verify actual multi-connection concurrency in an isolated PostgreSQL environment. Preserve every existing record and do not replay historical work.
