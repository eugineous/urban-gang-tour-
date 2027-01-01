# Retained checklist runtime integration (final 05:52 EAT)

This is an isolated candidate. **No live deployment, database connection, or actual operation was performed.** The Cloudflare GET was restricted to script content and binding names/types.

## Exact artifacts

- Read-only Cloudflare multipart content/v2 inspection of Worker urban-gang-tour (reported live version a8207b8f-e532-4df5-b19f-5833910b2856) verified existing live `control-room.mjs` SHA-256 `fbcede37e26183266ea93f069e4da9cb8fa1f4f17bf1bff5654049a0f1e0e0dc`.
- The two precise insertions in `scripts/patch-checklist-retained-wrapper.mjs` produce SHA-256 `4f8bf9ca23a6ba45f2f1e9545defad60f39e72eac714feff598954ae930bbb2f`. Both insertion anchors occurred exactly once; removing those two additions exactly restored the original module. Preserve every other live module, binding, flag, route, and file.
- Standalone exact module `ugt-checklist-retained-runtime.mjs` SHA-256 `dc97d4ac30af79ef702814bdf90e0be0fbfd33a0f557146b6bd5da0ae49aded0`. Durable bytes compressed in `ugt-checklist-retained-runtime.js.gz.b64`. Decode using:
  `base64 -d docs/agent-work/campaign-checklists-20270101/ugt-checklist-retained-runtime.js.gz.b64 | gzip -dc > /tmp/ugt-checklist-retained-runtime.mjs`, verify SHA-256 before integration.
- Rebuild with Wrangler 4.148.0 installed from pinned repo dependencies: `XDG_CONFIG_HOME=/tmp/ugt-wrangler-home WRANGLER_SEND_METRICS=false node_modules/.bin/wrangler deploy --dry-run --outdir /tmp/ugt-checklist-wrangler-module --config checklist-ops/wrangler.module.toml`. This was dry-run only. No bindings in standalone build; production env is passed by caller. Sourcemap omitted from deployed module payload; exact JS bytes include its inert sourceMappingURL comment.

## Why this bridge is needed

Preserves old retained application while intercepting checklist_template GET before its old automatic template seeding and intercepting old checklist mutations before their unguarded SQL. New UI uses protocol 2. Retained source derives role with the already-approved current token via existing /api/admin/me, requires ops_checklists or super_admin, checks same-origin mutation against the two approved website origins, and never accepts raw cookies as authorization.

Legacy source inspected on main 14ec4b0996234a2451a4c8fb98f02630ac87c0ff: POST s(body.kind,60) is String(v ?? "").slice(0,max) with no trim. Bridge rejects non-string coercion (including arrays), checklist-like noncanonical strings, whitespace and truncation, then matches known exact checklist action names. Path matches Control Room trailing slash normalization; percent-encoded and duplicate-separator aliases resolving to this route fail closed. HEAD checklist_templates returns 405 to prevent a synthesized legacy GET. GET uses same first decoded URLSearchParams.get('view') || '' as legacy, also rejects whitespace around checklist_templates. Duplicate JSON keys resolve as JSON.parse (same last-key behavior as old req.json); no fallback for malformed requests. For unrelated valid ops POST, consumes original body once, recreates original Request with identical bytes/method/URL/headers, and continues existing cookie sanitation and routing. Tested unrelated GET and valid 900 KiB POST. Explicit limit 1 MiB for all /api/admin/ops POST to avoid malicious huge or duplicate-key bypass; over limit fails 413 rather than fallback. This adds a bounded limit where old route used req.json without explicit size; larger legitimate POSTs have not been observed/tested. Read routing for unrelated paths unchanged.

Live settings indicated compatibility date 2024-09-23, nodejs_compat/cache_option_enabled; DATABASE_URL and DATABASE_URL_UNPOOLED secret bindings exist, no DATABASE_PROVIDER or SUPABASE_DB_URL binding listed, so bridge chooses Neon. It does not use fallback database or auto-schema seed; no production network pool verification. If binding/provider cannot connect, returns 503 rather than fake records.

## Verified fixtures

- `scripts/check-checklist-retained-workerd.mjs` against EXACT standalone Wrangler JS passed: role and origin fail-closed, canonical/encoded GET read-only empty, noncanonical view denied, unrelated GET fallback, old protocol denial, duplicate JSON key and array coercion rejection, whitespace/truncated kind denial, trailing slash/percent alias guards and HEAD denial, same exact UTF-8 900 KiB POST content, URL/method/content-type/fixture-role header forwarding and >1 MiB rejection.
- `scripts/check-checklist-retained.mjs` bundled bridge + isolated PGlite passed role/origin, exact read-only empty, old protocol, duplicate and replay conflict, audit rollback.
- `scripts/check-checklist-mutations-pglite.mjs` tested actual SQL/helper with no live data. Advisory lock transaction serializes checklist mutations; production concurrent independent sessions not executed.
- Source route TS and retained bridge share pure `lib/checklist-mutations-core.ts`; Next source helper `lib/server/checklist-mutations.ts` owns its actual transaction. Do not overwrite other agents’ shared routes or wrapper edits. Apply focused patch hunks against current main only after checking context.

Run: `node scripts/check-checklist-retained-workerd.mjs /tmp/ugt-checklist-retained-runtime.mjs`, plus PGlite test commands documented in README. The exact live wrapper anchor proof was performed through Cloudflare MCP GET only; root can use the provided pure patch script on an extracted copy or the exact insertions in a read-only proof before any separate deployment.
