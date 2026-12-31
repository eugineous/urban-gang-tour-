# Held atomic Budgeter release — post-retirement re-pin

Source branch starts at bf9627f72ec0bb945f81f470b2863f8e615f2b22. All five original atomic Budgeter candidate files from 33c1647b37c990f1975e94d8c5b4919d6d19b5bb were checked against latest main: two modified files unchanged from old source baseline and three new files absent; integrated verbatim into this isolated candidate. Latest AdminApp shell/retired tabs remain from current main. No actual database query, write, export, migration or deployment.

Observed active deployment 102a949e-223d-4d96-9e82-c354bdd346f7, 50 modules. Exact worker 7b5a42a8ce340253fac1083b421d8e295fdbda32e78fe297b4c4cbf250f52630 (26,804,057 chars); exact staged server candidate 5b203d456ab1e2c5a468f23f7f2a276cf85114a6565a139c8c99a8f5b9623ef1 (26,808,780 chars). Actual read-only Cloudflare dry run reversed byte-exact, all 12 worker guards (five Magazine, four native Gallery, sitemap capacity, source parity, retired gallery archive) and four wrapper guards (native gallery validation, retired XML filter, direct archive exclusion), all eight control owner/session/retirement guards, existing exports and 50 module inventory preserved.

Unchanged modules pinned independently: tour-public.mjs 6b734095a8cd932fde9aa8a69db9987b59004beaed60911613a5d43d5681e2af; control-room.mjs fbcede37e26183266ea93f069e4da9cb8fa1f4f17bf1bff5654049a0f1e0e0dc; ugt-workspaces-runtime.mjs 1d8eb9e2846373a04b3e9c036fe5b3c045b493452d82037123f582720f8faac9; ugt-legacy-admin-runtime.mjs 2d26d921e9d9b31b740686a5f4f398722e1de139bc8d804d08681e43d0ab5821. Actual direct-runtime version 10029daf258086c8c0f9; exact payload prefix verified (compressed JS length 729632, CSS 69936; no credential data). Client staging replaces only this payload literal, verifies gzip data and SHA-derived version and compare-save UI markers, exact protected renderer suffix and reverse; owner session gate and existing defaultEnabled flag retained. The new client runtime hash can only be generated after building actual current source/lockfile. No speculative minified UI patch.

## Verification and gates (do not deploy now)
Local dependency-ready checkout of this branch:
```
node --test scripts/check-budget-save.mjs
node --test scripts/check-budget-backend-compat.mjs
node --test scripts/check-budget-client-compat.mjs
npx vitest run __tests__/budget-save-route.test.ts
npx tsc --noEmit
node scripts/build-legacy-admin-client.mjs .admin-client-budget
node scripts/check-admin-client-compiled-ui.mjs .admin-client-budget/admin.js
node scripts/check-budget-compiled-ui.mjs .admin-client-budget/admin.js
```
6 helper synthetic tests and 3 actual compiled route synthetic tests rerun passing here; 2 payload-only fixture tests pass; original 11 source route tests/TypeScript passed on identical candidate source, but current complete source build/UI/DOM/TypeScript not rerun in child (dependency checkout unavailable). The new compiled UI test is supplied for root's independent actual rebuilt client, mock fetch only. Record digest of actual built client and test output before deployment consideration.

After verified recovery and independent owner approval ONLY, export exact authorized live module source (no credential values); stage local output with no network:
```
node scripts/stage-budget-backend-compat.mjs worker.js lib/server/budget-save.ts staged-worker.mjs tour-public.mjs control-room.mjs ugt-workspaces-runtime.mjs ugt-legacy-admin-runtime.mjs
node --check staged-worker.mjs
node scripts/stage-budget-client-compat.mjs ugt-legacy-admin-runtime.mjs .admin-client-budget/admin-payload.json staged-legacy-admin-runtime.mjs
node --check staged-legacy-admin-runtime.mjs
```
Each staging script refuses changed base, incorrect generated candidate, duplicate guard or overwrite. Both backend and verified direct client should release together (backend first is fail-closed 428 for old client). Retain exactly all other module bytes, existing bindings, schedules, assets and active-version rollback identity. Compare source and current active release again immediately before upload; any intervening change invalidates pin.

**Recovery status**: current repository recovery.md requires approved read-only inventory after source quota recovery, independently verified encrypted backup/isolated restores, table counts/reference/payment reconciliation and role/access verification. No evidence of actual production recovery, backup or restored source has been supplied in this task. Do NOT use an anonymous readiness check or DB query to probe exhausted source here; keep all business writes held until owner/root verifies recovery and restore.
