# Control Room operations — 31 December 2026

## Scope
- Existing 36 legacy modules retained and each mapped to a department. All customer orders, catalogue, accounts, payment history and staff permissions remain in the original PostgreSQL source.
- Owner-only document vault stores capped private originals and owner-only external document references; issued-document and template tools remain separate. No business document contents or private links are checked into source.
- Owner-only company historical finance ledger is separately encrypted in transactional Worker storage. Actual cash, commitments, allocations and unresolved entries are distinct. Existing SQL payments, invoices, expenses and online sales remain canonical for those workflows; the historical ledger is NOT a consolidated balance sheet. Historical records require source-backed import through the private UI, with stable IDs, preview, conflict checks, and corrections audited.
- Event and ticket operations desk uses existing authenticated catalogue, production, order and booking queries. Ticket/poster reference previews remain local-only until exact designs are supplied. Issued tickets, gate scanning and payment flows unchanged; no charges.
- Owner legacy read failures now show human-readable availability and distinguish unverifiable data from legitimate empty lists. Successful responses, authorization and write semantics remain unchanged.

## Availability
- Provider transfer quota remains a known blocker. Do not switch to an empty database, seed invented transactions, delete accounting records or present unavailable counts as zero.
- For migration: recover a protected source backup, restore separately, compare counts, IDs, references, totals and permissions, verify the new server role, freeze and reconcile writes, and keep rollback. No paid upgrade authorized.
- A genuine successful data read is required before calling any DB-backed workflow recovered.

## Verification
- Run check-admin-reliability, check-control-workspaces, check-document-vault, check-event-desk, check-finance-ledger and check-owner-session-worker.
- Verify live private navigation, import counts, ledger totals and archive behavior. No real customer payments, emails or social posts as fixtures.
