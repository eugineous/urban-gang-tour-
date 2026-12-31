# Evidence-bound Next backend compatibility release

## Status and boundary

This is staging only. Do not deploy, bind an alternative database, mutate an
owner session, or run a real transaction until the original data is recovered,
a full independent backup/restore is proven, and payment reconciliation is
complete. Budget API and UI must be released together (or backend first, since
old UI fails closed with 428). No paid service is assumed.

Observed post-Gallery Cloudflare production Worker module **worker.js**,
26,802,497 chars, UTF-8 SHA-256
**c1c212a81c870e30987971f1be1f1dbbb64062ce856f5f04d6e5f3c7a60327d3**.
At read-only staging rehearsal deployment was
4e20d830-8061-4539-b2a2-5598e63afa6f, 100%. The wrapper tour-public.mjs is pinned to b6b46e2fe55e928e9bbad71ffaf8af3e9fb7ea1865a6bbaf4f4c5c227de2f0d7. This supersedes the earlier
pre-Magazine worker hash 6bb89bfb2c7246e5a4cfcdd910fe9b1cf6ebe4ea6ce41b442e363a849b292ce2. The production module inventory was
50; the known existing binding inventory was 62. No credential values were read
or logged. The release ID can change while the specific module remains exact;
recheck the single active version and exact module hash every time.

## Discovered graph

Repository worker.js imports app from .open-next/worker.js, wraps it with
createWorker, fan trivia/install bridge/tourPublic/control room and exports
SharedRateLimiter. Current production is **not** a clean compile of that
entry point. Its single bundled Next backend contains
.open-next/server-functions/default/handler.mjs and inlined webpack
route modules. The exact Budgeter route module is require_route149,
.open-next/server-functions/default/.next/server/app/api/admin/ops/route.js.
The compiled route's POST handler retains verifyAdminSession, requireOrigin,
and X[kind] permission mapping; budget.save uses d.q for three separate writes,
where d is webpack module 54306 and d.db() is already present elsewhere.

Production worker.js tail uses attachOfficialShop/createWorker, withFront,
fanAssets/trivia/pricing, recoveryAssets, installAppBridge, tourPublic and
protectControlRoom/withApprovals. It exports **LiveHub**, wrapped
SharedRateLimiter and default (source root worker.js has no LiveHub export).
FRONT_RENDERER and SHOP_RENDERER are existing service bindings; UGT_LIVE
is an existing durable object namespace. Keep them, all current secrets,
ASSETS, self reference, schedules, and DO state. No blank wrangler deployment.
The current sparse source workspace has no generated .open-next output;
the above graph is directly verified from production, not a claim that a
fresh generated tree is byte-identical.

## Budgeter staging

Stage script is pinned to both the exact UTF-8 worker hash and exact helper
source hash (candidate commit 33c1647b37c990f1975e94d8c5b4919d6d19b5bb;
helper SHA-256 ba4c3c24e5e785d1516ceb23721900eb680e11ff026575c16b8047392bebc80e).
After approved secure recovery, integrate the five candidate source files
against current main, rebuild the current direct renderer and run API/DOM tests.
The backend script compiles the actual budget transaction helper to a scoped
no-import CJS closure appended within existing worker.js; no new CF module,
export, binding or route. Three unique anchors add the exact event revision,
pre-schema input validation *after the existing role check*, and replace the
old non-atomic budget.save case. All other bytes retained. The new plan requires all five Magazine replacements/permission/deletion guards and all four Gallery API/search/SSR replacements to occur uniquely before and after staging. The unchanged retained wrapper is hash-pinned and its two Gallery guards are also required.
The reverse transformation must reconstruct exact original bytes. User-facing
auth/permission gates, other ops routes and existing DB driver unchanged.

Example staging command, using an authorized local export of exact live source
(not a fetch of production credentials):

    node scripts/stage-budget-backend-compat.mjs worker.js lib/server/budget-save.ts staged-worker.mjs tour-public.mjs
    node --check staged-worker.mjs
    node --test scripts/check-budget-backend-compat.mjs
    node --test scripts/check-budget-save.mjs
    npx vitest run __tests__/budget-save-route.test.ts
    npx tsc --noEmit

The staging script refuses changed source/duplicate anchors/overwrite.
It has **no network or deployment capability**. For a connector-only
production source snapshot, makePlan yields a JSON-safe plan and
patchBudgetWorker is pure portable JS. Pin SHA-256 separately in the
connector before invoking it. In an actual read-only Cloudflare rehearsal
the exact post-Gallery patch produced 26,807,220 chars, SHA-256
**a62d037cd56054b948ab6cd787a8a2d7c70e98da7e5521da6f4099d945258f09**,
with all nine Worker anchors (five Magazine plus four Gallery) uniquely preserved and the two wrapper anchors verified unchanged, exact original byte
reconstruction on inversion, one preserved Worker export marker, all 50
existing module names, and no upload. Synthetic compiled
route tests pass; source helper and actual source POST tests pass. Full
patch syntax/actual local Worker fixture against the 26MB source still must
be verified before release. No real authenticated DB call or live save tested.

For eventual authorized upload: require single active/latest version equal
to the snapshot; independently compare every named module and MIME; replace
only worker.js and rebuilt ugt-legacy-admin-runtime.mjs; retain all 50
existing module names, strict inherit all 62 existing bindings, preserve
assets and existing settings. Validate exact post-upload hashes, release
metadata, anonymous redirects/401, authenticated read safely, and no
mutations until recovery gate explicitly lifted. Rollback only to the
previous verified compatible version.

## Aiven migration: this patch is NOT a migration adapter

Production worker.js contains 59 module labels 54306:, 277 references
c2(54306), and 62 copies of the literal hasDb DATABASE_URL check; variants
use different local aliases. The live driver exports SCHEMA, db, hasDb, q,
qSchema and withDbSession (AsyncLocalStorage request-scoped pooling), and
uses Neon's HTTP driver plus websocket Pool. The live bundle has **no**
DATABASE_PROVIDER or SUPABASE_DB_URL selector. It has 559 DATABASE_URL
references. The separate live shop-live-bridge.mjs has 2 DATABASE_URL
references and @neondatabase/serverless usage. Replacing DATABASE_URL with
Aiven URI alone will fail/break paths. Current source db.ts selects
Neon/Supabase, but does not include the live withDbSession API. Aiven adapter
candidate must preserve full behavior (explicit TLS, bounded connections,
read/transaction/schema guards, request-scoped lifetime; no implicit
fallback or dual writer).

Safe migration sequence, pending source recovery:

1. Freeze actual business writes during verified backup/restore and
   reconciliation. Keep Neon canonical and do not set AIVEN_RUNTIME_READY.
2. Inventory live source graph, all 50 module bytes and 62 binding metadata,
   all provider-dependent wrappers and each compiled DB alias/use, plus
   public asset manifest. Recover exact production wrapper source/parity
   (including DO exports, front/shop service routes, runtime assets and
   withDbSession) into a source-controlled release recipe. Rebuild full
   isolated graph with exact pinned versions; inspect generated OpenNext
   worker, server-functions/default handler, route/asset manifests and
   dry-run bundle. No full upload against mismatched graph.
3. Integrate one tested canonical Aiven adapter and ensure *all* direct DB
   users (shop bridge included) go through it; use only explicit configured
   canonical provider. Test real Aiven in isolated restored data using
   authorized connection, with no live routing. Verify table/row inventory,
   constraints, roles, exact counts, payment reference/amount/status
   reconciliation, mobile-pay slow polling capacity, and rollback.
4. Prefer a complete regenerated parity bundle with 50 preserved modules
   and 62 inherited bindings. If parity cannot be established, do not
   upload: a dedicated separately tested backend Worker is an alternative
   architecture but would require explicit reviewed service binding and
   asset-manifest changes and a capacity/zero-cost check. Do not repurpose
   the existing front/shop services or hot-patch 59 generated DB aliases
   without complete integration verification.
5. Under a tested write freeze, migrate and reconcile, switch one canonical
   writer with explicit Aiven provider readiness, then verify every business
   read/write through authenticated paths. Maintain Neon only as approved
   read-only historical archive. No automatic fallback writes.

The existing narrow compatibility method intentionally does not solve
global source/bundle parity or authorize changing a database binding.
