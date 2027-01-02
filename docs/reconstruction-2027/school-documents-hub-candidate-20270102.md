# School documents hub — isolated source candidate (2 January 2027)
Scope: a protected preview and privacy/trust foundations, not a working issuing service or a production migration.

Existing `/admin?tab=Documents` generator and owner-only Vault remain unchanged, including existing data. `/admin/documents` adds one new owner-only hub using the current Control Room V2 session boundary and an Operations navigation link. It is a read-only preview explicitly stating that no records are loaded and certificate issuance is disabled. Existing navigation and records remain available. Do not treat this source candidate as deployment or a new data permission.

The pure `school-documents/trust.mjs` helpers define an initial event-specific capability matrix, opaque 128-bit credential hashing, a non-identifying verification projection and standard-day bounded programme validation. They intentionally do not implement persistence, an issuance or verification endpoint, actual PDF creation, signature upload, or role provisioning. An authenticated server must resolve memberships from current authority; never accept actor or membership input from a browser. Names and student lists never belong in public URLs or programme payloads. The standard day ends no later than 17:00; an approved extension requires a separate verified school agreement and server-side schedule authorization. The project currently has no 21st CLI in the read-only executor and no authorized hosted generation. The hand-authored design follows its existing .21st context and native controls with no paid service.

The legacy public verification source distinguishes backend unavailability, incomplete issuance, valid non-sensitive legacy documents and void status. For school-related types the old sequential reference now shows only the document type, serial and limited state, no full name, school/event, issue date, void reason or PDF URL. It does not claim that a school document is authentic just because an old client-uploaded asset is present. Removed read-time schema DDL. No legacy identifiers or records are modified.

Release gates for later phases:
- Recoverable verified original database backup and candidate migration/isolated restore; no live DDL.
- Separate event membership tables, explicitly assigned Synapse-only modelling draft role, owner/issuer approval and audit evidence; no broad documents grant.
- Approved school templates, genuine signers' signature upload/approval, explicit document versions, canonical server PDF and content-hash issuance transaction, idempotent reserve/issue and audited void/replacement.
- Public status-only opaque token lookup, no public names or personal details, rate limit/no-store and no sensitive caching. Programmes may be public only once authorized, with no pupils listed.
- Real role, provider, storage, PDF QR/scan, recovery, outage, duplicate and physical-device tests; preview approval before any live deployment.

Evidence: native node fixture tests and synthetic Chromium run only; no live owner authentication or production data is assumed.

## Exact preliminary evidence
- Native tests missing-feature red: run 53269371441 (job 164966185380).
- Legacy source red: run 53269744428 (job 164967320636), 2 intended failing pupil-privacy/incomplete-issuance assertions against unchanged page.
- Exact candidate green run 53269683642 (job 164967126296, source CI commit `85c84c05bdf2a78bdaad9b06573e0beab462e197`): 5/5 native, 13/13 targeted Vitest (four files), TypeScript pass, actual isolated owner hub browser at 200/320/360/390/768/1366 px. All links ≥44px, no overflow/errors/provider requests, keyboard verified. Preview artifact 18454003884: SHA256 73ee54a011941e450a7a311becefd03125819a041ac33d411ddf36c56d97634a; 1,008,835 bytes.
- 21st public references inspected: https://21st.dev/%40f0rextasy/components/page-empty and https://21st.dev/community/components/s/file. Clear no-data messaging, grouped cards and simple actions inform the design; no catalog source or external assets were installed. Existing UGT design tokens prevail.
- No full-suite, real owner login, real school data, role provisioning, actual PDF signing, public token endpoint, migration or deployment proof. Initial wrapper fixture hit a pre-existing CJS pg dynamic-require incompatibility before execution; dedicated isolated fixture rerun tracks the fix separately.
