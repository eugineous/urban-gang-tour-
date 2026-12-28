# Venue admission journal

This Node.js 24 module is for isolated rehearsal. It has no listener, cloud signing key, production database connection or public scanner integration. Do not use it for live tickets.

Run `node --test tools/venue/journal.test.mjs` from the repository root. Tests use temporary SQLite files and disposable Ed25519 keys. Test workers open independent connections to the same file on one machine. Never put the file on a shared network drive or copy it to multiple gate devices.

## Authority contract

1. A future cloud handoff must stop cloud admissions for the exact event, wait for every earlier transaction to finish and record the assigned hub and increasing epoch before it signs the roster. A roster alone cannot enforce that handoff. Pin the verification key independently and set the maximum acceptable time without revocation updates. Require online checks when no stale window is acceptable.
2. Only a provisioned hub may install the authorised roster once. Use encrypted local storage in a protected directory. The current module relies on the operator to protect that directory and prevent journal cloning. The hub needs a unique signing key kept separately. The roster contains event-specific ticket digests and eligibility states. No contact list, customer names, payment keys or application session secrets are needed.
3. An authenticated scanner service must derive the scanner identifier from a paired device with a staff assignment to this event. Provide trusted HTTPS and access controls before exposing any service. Pass a fresh random 128-bit lowercase hex request ID for each new scan. Keep it on explicit retries. Never log raw codes. Only a fresh committed response with `admit === true` authorises entry. A recovered admission is a historical result. Route uncertain cases to a supervisor.
4. Expiration or observed clock rollback during a check stops the journal. The local clock must be trusted. Lost Wi-Fi, disk errors, missing records and conflicting IDs must stop automatic entry. Never start a second hub or restore a stale snapshot as an active journal.
5. Seal the journal before export. The same sealed file can be exported again without enabling admission. Validate its signature against the registered hub key and replay the sequence against the original signed roster. The future cloud importer must enforce a single accepted closure per event and epoch, reconcile every accepted ticket and surface any post-handoff refunds or revocations. Keep cloud admission fenced until reconciliation and closure are confirmed. If the hub is lost, escalate to the venue lead and account for every admission manually.

Capacity bounds are defensive limits. They are not tested throughput guarantees. A venue drill with real phones, radio coverage, backup power and a lost-hub exercise is still required.

## Local handoff drill

With PostgreSQL 17 server binaries on PATH and a non-root account, run
`TOUR_GATE_LOCAL_PG=1 node_modules/.bin/vitest run __tests__/gate-postgres.integration.test.ts`.
The fixture creates its own socket-only database. Never apply authority.sql to a hosted database.
The rehearsal takes an exclusive lock for one event, waits out committed admissions,
then signs a snapshot and returns it only after commit. A caller recovering from
response loss must reuse the operation UUID, hub and pinned key. Expiry cannot
release the lock on cloud admission. The watermark identifies this snapshot only.
It is not a change stream. Refund updates, scanner pairing, operator access,
cloud retry receipts and a sealed journal import are required before live use.
