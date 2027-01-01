# Recovering the tour database

The public site can serve album and programme pages without the transaction database. A working home page does not confirm that ticketing, orders, bookings or staff sign-in can access their records. In December the catalogue returned 503 with a provider capacity diagnostic and upstream HTTP 402. Confirm the provider's quota window before considering a move.

## Restore rehearsal without customer data

Run `bash scripts/check-postgres-restore-guard.sh` for local CLI-safety fixtures (no database contacted). Run `bash scripts/check-postgres-recovery.sh` as a non-root user with PostgreSQL 17 client and server tools and OpenSSL available. The script clears PostgreSQL environment settings, creates an isolated cluster with no TCP listener and uses synthetic records. It checks encrypted backup, refusal to overwrite an archive, restore into a new database, order value, ticket associations, permission data and the order sequence. It removes its temporary cluster and test certificate after the run. Never use that disposable key for a real backup.

## Secure source and destination preparation

The authenticated provider SQL console can establish point-in-time database metadata and selected aggregate counts. It does not export a complete independently restorable archive. The provider snapshot and a successful live catalogue response are likewise not substitutes for that archive. Record only an evidence status in the repository; keep database counts, access details and recovery artifacts in approved private operational storage.

Use the owner-approved trusted computer or isolated recovery environment, not an application Worker, browser clipboard, public repository, or chat as a credential transfer channel. Keep source, original restore and candidate restore as distinct named services in the libpq connection service file, with their passwords in the owner-only PostgreSQL password file (0600 on UNIX; owner-only filesystem access on Windows). The owner should provision the service profiles using approved secret handling directly on the selected computer. Do not put passwords/URIs into arguments, shell history, logs or environment variables. Example profile shape (all placeholders, no real values):

```ini
[ugt_source]
host=SOURCE_DIRECT_HOST
port=5432
dbname=SOURCE_DB_NAME
user=SOURCE_READ_ONLY_ROLE
sslmode=verify-full
sslrootcert=/private/source-trusted-ca.pem
```

Keep the password outside this profile. Use the provider's direct, non-pooled endpoint, authenticated TLS and approved CA, including the target Aiven project CA. Check the target host/database/role identity and PostgreSQL major version separately. The source role must have complete visibility across all required schemas, tables, partition children and sequences, without RLS silently filtering rows, and should not have write privileges. Do not change existing source roles, reset production credentials, broaden runtime access or bypass RLS to make an incomplete export pass. A permissions or certificate failure blocks recovery. The source role must be explicitly approved; if no appropriate role is available, arrange owner-approved access rather than borrowing credentials from the application.

Use the PostgreSQL tool versions supported by both sides: for this PG17 to PG18 move, verify the PG18 client suite, rehearse and confirm the actual versions before selecting a toolchain. A dump may be taken using a source-compatible client, but a newer source cannot be exported by an older client. Preserve the original encrypted archive and do not silently discard provider-specific extensions or DDL that fails on the target. A fresh Aiven database may be created on the existing approved free service after documenting the endpoint and target; if provider-created objects prevent the strict restore guard from accepting it, stop and review the discrepancy, not weaken the guard or drop objects. Verify storage, extension availability/version, provider roles and explicit effective application grants separately. See [Neon export documentation](https://neon.com/faqs/download-database-backup-locally), [PostgreSQL service files](https://www.postgresql.org/docs/18/libpq-pgservice.html), [Aiven migration](https://aiven.io/docs/products/postgresql/howto/migrate-pg-dump-restore) and [Aiven TLS verification](https://aiven.io/docs/platform/concepts/tls-ssl-certificates).

Keep the archive, recovery certificate and private key separate; place restore temporary files and comparison fingerprints on owner-restricted encrypted local storage (explicitly configure a suitable `TMPDIR` before running the scripts). The restore script temporarily decrypts the archive into a local file; permissions and later deletion are not a substitute for encryption at rest. Verify the recipient certificate fingerprint and retain the decryption key independently of the archive. Record a cryptographic checksum of the encrypted archive, archive size, timestamp, chosen database and tool versions privately; never print an archive listing or source data to a public log. Refuse any command if the endpoint, identity, access, storage or recovery key cannot be verified.

A provider snapshot time, fresh aggregate count and an independently started dump can refer to different database states. For exact source/target comparisons, use a verified immutable snapshot restored into an isolated source copy at the same recovery point. If only the live source is available, obtain a coordinated approved write freeze for the final consistent inventory and dump, or use a reviewed exported PostgreSQL snapshot workflow with a shared transaction snapshot. The current scripts do not yet coordinate `pg_export_snapshot` and `pg_dump --snapshot`; do not claim that separate executions on a changing source are consistent. Sequences are not MVCC snapshots: keep writers idle and verify sequence state at final freeze. Two copies restored from one archive establish restore reproducibility, not independently that the export contains all source data. A cross-major-version fingerprint discrepancy can reflect expression formatting, but it must be investigated and reconciled explicitly, never ignored.

## Recovering actual records

1. Identify the existing primary, its last successful backup and its recovery point. Keep all candidate copies and the current Worker bindings unchanged. Avoid database migrations during a capacity outage. Never seed a second production database with demo data.
2. Use an approved read-only PostgreSQL service and run `psql -X -v ON_ERROR_STOP=1 -f scripts/recovery-inventory.sql` when capacity returns. The default report uses table statistics, not a full scan. Protect the resulting report as operational information. Missing or stale estimates cannot establish data loss.
3. Use the existing encrypted backup command with a trusted recovery certificate. Keep the private key separate. Verify the archive against the recorded source and recovery point. Restore only into a fresh, isolated target without payment credentials, messaging, network access or scheduled tasks. Use a separate approved service profile and explicitly confirm the actual database name: `PGSERVICE=candidate_copy UGT_RESTORE_EXPECTED_DB=ugt_rehearsal bash scripts/postgres-recovery.sh restore /private/archive.pg.cipher recipient.pem identity.pem`. The guard refuses any wrong database name, preflight failure, pre-existing public objects, custom schema or nonstandard extension; create a fresh disposable database rather than relaxing it. It is a safety check, not a network endpoint or concurrency fence: verify the service endpoint independently and keep the target isolated and idle throughout. Never execute an untrusted dump.
4. Run the inventory with `-v exact=1` on the restored target. Compare against a consistent source snapshot or matching inventory from the same recovery point. Verify schema versions, roles and grants separately because the dump omits owners and ACLs. Check sequences, ticket uniqueness, attendance, unfulfilled receipts, refunds, membership renewals, staff access and withdrawal lists. Reconcile payment attempts and provider settlements by reference before allowing any replay. An unmatched reference needs review. Never infer payment from a browser return.
5. Compare uploaded media independently. A PostgreSQL backup does not include files in object storage. Confirm protected school photographs and removed files remain inaccessible.
6. Before a cutover, arrange an approved write freeze and capture final changes. Record the original bindings and all in-flight jobs. Permit only one writer and one reconciliation process. Test read-only routes first and check staff permissions and sandbox checkout before opening sales. If validation fails, keep sales closed and reconcile any writes on the candidate before switching back.

A successful rehearsal does not establish a production backup, provider reset time, guaranteed free storage or successful recovery of customer records.

## Comparing a historical private-schema candidate (Supabase)

Aiven Free PostgreSQL is the currently selected replacement, not Supabase. For Aiven, verify the intended fresh application schema (normally `public`) and actual sender/target PostgreSQL versions before restoring. The historical private-schema instructions below apply only if comparing an existing Supabase archive, not as the chosen cutover plan.

The default inventory uses public for the original database. For an isolated restore in the private schema, select its read-only service and run `psql -X -v app_schema=urban_gang -v exact=1 -f scripts/recovery-inventory.sql`. Verify the inspected schema in the first result. A missing schema, missing payment tables, insufficient grants or row-level filtering invalidate the exact inventory. Discard partial output on any error. Keep row-level security enabled.

Compare per-table counts and order totals by status at the same recovery point. Investigate any orphan ticket, orphan payment attempt or mismatched amount before cutover. Equal counts and totals alone cannot verify individual payment references. The rehearsal moves only synthetic tables inside its disposable restore and checks that an unrelated public table is ignored.

## Check individual records before cutover

Use two independent, idle restore copies from the same recovery point. Keep both offline from the application. Configure separate read-only PostgreSQL service profiles for them, verify their endpoints and provide protected temporary storage. Run the following command with the two profile names and application schemas.

```sh
bash scripts/compare-postgres-recovery.sh original_copy public candidate_copy urban_gang
```

A nonzero exit blocks cutover. The command scans every ordinary application table, including partition children, and compares canonical JSON row values in sorted batches of 4,096 fingerprints. It checks sequence positions and whether each sequence has been called. It requires orders, tickets, Paystack checkout attempts and admin credentials in both copies. A restricted view, missing required table, timeout or failed connection invalidates the result. The command prints no row values. Treat temporary fingerprints as private.

The comparison also fingerprints column types and nullability, primary and foreign keys, check and exclusion constraints, validation state, unique index keys and predicates, row security flags and policy definitions. Review any differences before restoring access. Use matching PostgreSQL versions to avoid differences in expression formatting.

Run this on isolated copies only. Sorting the rows uses database resources and sequence reads require idle writers. Both copies must have the same intended table set. Review intentional data transformations separately. A match still requires separate verification of effective role access, grants, defaults, index options, application triggers, file contents, provider settlement and endpoint identity. Both copies may share an existing defect. Complete the other recovery checks above.

## Production catalogue check

Run `node scripts/check-tour-readiness.mjs` from a trusted network after each release or database recovery. With a required environment proxy on Node 24 use `NODE_USE_ENV_PROXY=1 node scripts/check-tour-readiness.mjs`. The command sends three anonymous GETs, refuses redirects and prints only status and counts. It exits nonzero on transport, response format or availability failure. An empty array means the query returned no rows. Compare it to the approved inventory before reopening sales.

The `X-Health-Scope: runtime-configuration` header on /api/health identifies the lightweight configuration check. A 200 there alone says nothing about query success. A successful catalogue check still leaves staff authentication, writes, payment reconciliation and ticket delivery to be verified independently.
