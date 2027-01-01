# Campaigns and checklists candidate — 2027-01-01

Isolated branch based on main commit `8291bf67cbb08bbbc490bf1c493e5f1cdba86a17`. No direct deployment or production data mutation. Do not replace a later shared route or Control Room file wholesale: apply the focused patch hunks in `ops-route.patch` and `control-room.patch` (from repository root, `git apply --check <patch-file>` then `git apply <patch-file>`), or manually resolve only those hunks. The complete modified route/Control Room in this branch is for evidence/reference against the pinned base.

Candidate files:
- app/admin/Campaigns.tsx
- app/admin/ops/Checklists.tsx
- lib/server/checklist-mutations.ts
- checklist-ops/retained.mjs
- scripts/check-campaigns-checklists-compiled-ui.mjs
- scripts/check-checklist-mutations-pglite.mjs
- scripts/check-checklist-retained.mjs

Dependencies: existing installed repository packages (esbuild, pg, Neon). For isolated synthetic checks Happy DOM and @electric-sql/pglite were installed outside the repo, passed via UGT_HAPPY_DOM_MODULE and UGT_PGLITE_MODULE absolute module paths. Compile `node scripts/build-legacy-admin-client.mjs /tmp/ugt-cc-build`, then `UGT_HAPPY_DOM_MODULE=... node scripts/check-campaigns-checklists-compiled-ui.mjs /tmp/ugt-cc-build/admin.js`; from repository root run scripts/check-checklist-mutations-pglite.mjs and scripts/check-checklist-retained.mjs with UGT_PGLITE_MODULE. The exact final UI compiled bundle hash was 98d7a3d3b41bb8abff87 and the Happy DOM suite passed. Both PGlite suites passed after atomic audit changes. Full TypeScript check was clean before final minor actor signature/UI updates. Final bundle and both fixtures passed. Root integration must recompile and re-pin independently.

Checklist retained bridge intercepts /api/admin/ops checklist GET and mutation kinds after validated Control Room session; authenticates via retained /api/admin/me with existing session token and checks ops_checklists. Strict protocol 2 blocks old mutation clients; expected label, event ID, done timestamp, target done and template count/labels are sent by the new UI. Uses selected database provider only; no fallback writes, schema bootstrap, automatic default seeding, actual production calls or deployment. New additions reject exact duplicate labels under serialized transaction. Audit insert rolls back with mutation. Unrelated ops POST passes through after bounded JSON inspection; malformed or >1 MiB ops requests fail closed. Role/origin rejection, read-only empty state, old protocol, duplicates, replay and audit rollback are tested in isolated PGlite. Production role enforcement/network pool and concurrent independent sessions were not tested.

Campaign UI checks failed/malformed/confirmed-empty lists, disables writes without confirmed records, preserves an uncertain draft with explicit review lock, validates exact versioned acknowledgement and saved-list readback, and freezes form while saving. Existing campaign backend CAS and audit source were inspected. No actual campaign was sent/published or live records inspected. Public display was not verified.

UI checklist reads distinguish failure/loading/verified empty, guard stale event-selection responses, compare fresh state before changes and verify acknowledgement/readback. UI tests use real compiled AdminApp with synthetic fetch fixtures, not production. Root must keep other agents' changes to shared routes, preserve data, and obtain actual production verification separately.
