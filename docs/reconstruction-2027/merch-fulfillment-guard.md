# Fulfilment state and evidence guard

Base 798115737b546498c8f3c09d113a417f0cbb7ff0. Read-only source inspection found that the previous merchFulfillment.save could mark delivered/collected with blank proof, overwrite a prior state, and regress a fulfilled order to new while orders.status remained fulfilled. A separate opsAudit write could fail after actual state history and order commit. No claim of production corruption.

This candidate:
- Exact prior-state fingerprint over order/payment status, existing fulfilment status, assignee, reference, note, method, canonical UTC PostgreSQL microsecond timestamp. Row locks serialize changes with current orders and fulfilment; no cross-database failover writes.
- Record dispatch/delivery/collection/cancellation only with actual staff-reported reference, staff and Nairobi-date, cancellation reason. No provider-verification claim. Reject pickup/delivery mismatch, regression after dispatch, terminal fulfilled/delivered/collected/cancelled records. No refunds or cancellation of payments.
- Promote only pure merchandise paid orders to fulfilled on confirmed delivered/collected; mixed orders retain paid status rather than imply ticket fulfillment. Receipt, money, ticket and stock records untouched. No email, carrier call or payment transaction.
- Single transaction records work item, immutable history event, order status if necessary, durable audit and readback. Audit retains private staff-reported reference/date provenance, history existing note, no customer contact record copied.
- Actor/key/digest-bound retry and read-only reconcile against exact immutable event and audit. Durable rejection witness for stale/terminal conditions. No new key or automatic retry while uncertain. Browser stores only UUID, order ID and digest. Exact original snapshot may be impossible to recreate after another operator's update; then hold stays pending until reconciliation.
- Retained legacy merchandise reads do not expose the new revision. The UI performs a bounded, authenticated per-order GET read at /api/admin/ops?view=merchFulfillmentSnapshot&orderId=... before opening a work item, using the same ops_merch role verified by the retained Worker. It compares all visible legacy fields and the legacy timestamp at browser precision with the new exact revision snapshot; mismatch or failure prevents edit. The server rechecks the exact UTC microsecond fingerprint inside the transaction. Other GET views are unchanged. No customer contact, address or receipt is returned by the revision read.
- Existing fulfilled historical orders and terminal work records not rewritten. No DDL. Missing database structures fail closed.

Still open: merchVariant.save reads movement count separately before reassigning product; this is a concrete check/update race even though it prevents reassignment after known history. merchVariant.delete archives without CAS/audit transaction, but does not delete historic data. Variant reassignment should be prohibited or locked across inventory and checkout paths; separate independent follow-up. This candidate does not alter these paths.

## Verification needed before integration

Source only; no fixtures/build run here. Use existing dependency setup and Node24. Bundle isolated SQL fixture with esbuild due the shared validation extensionless TS import (no TypeScript config changes):
```
npx esbuild scripts/check-merch-fulfillment-pglite.mjs --bundle --platform=node --format=esm --packages=external --outfile=.check-merch-fulfillment.mjs
node .check-merch-fulfillment.mjs
```
Set UGT_PGLITE_MODULE to existing isolated module if needed. Run Node24 compiled UI fixture against newly built admin bundle, TypeScript, actual full build and retained Wrangler module dry-run; then test exact Workerd runtime with synthetic owner/crew sessions. PGlite single-session cannot establish hosted concurrency behavior. Do not test by recording a real buyer's fulfillment. Shared app/api/admin/ops/route.ts, control-room.mjs and MerchDesk.tsx require narrow focused merges; other agents may be updating those files. Paired UI and both server surfaces must deploy together.
