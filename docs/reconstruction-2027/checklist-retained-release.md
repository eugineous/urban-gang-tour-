# Checklist verification: 2027-01-01
The owner direct UI is paired with a protocol-2 server mutation bridge; both must deploy together. Reads of a blank master template must not seed records. Mutation requires explicit expected state and updates atomically with its audit row. Never fall back to another database on failure. Legacy cached clients without protocol 2 must refresh; the crew Next shell still needs a coherent rebuilt asset release. Valid unrelated ops POST JSON is forwarded byte-for-byte up to 1 MiB; malformed/oversized requests fail closed rather than reach the older handler. No real records were mutated during testing.

## Exact isolated release
- Cloudflare retained wrapper before: fbcede37e26183266ea93f069e4da9cb8fa1f4f17bf1bff5654049a0f1e0e0dc
- Wrapper after: 4f8bf9ca23a6ba45f2f1e9545defad60f39e72eac714feff598954ae930bbb2f
- Standalone compiled bridge: dc97d4ac30af79ef702814bdf90e0be0fbfd33a0f557146b6bd5da0ae49aded0
- Direct owner client: asset 2d557df5629a2fc371ef; runtime 7dc07e349ccdb397458bc9086cc07959777cdcac4983452cde566dce804edc32
- Exact compiled Workerd fixture covers authorization, noncanonical/trailing-slash paths, canonical GET, HEAD rejection, coercion and normalized-kind bypasses, 900 KiB byte-exact forwarding and 1 MiB limit. PGlite transaction fixtures cover stale event/label/expected timestamp, no implicit seeding, duplicate/replayed operations and audit rollback.
- Real database connectivity through the new bridge, production authenticated writes and crew Next UI are not verified.

The standalone module build uses checklist-ops/wrangler.module.toml. The source Next route includes the same transaction core, and scripts/patch-checklist-retained-wrapper.mjs applies the two exact insertions to the existing compiled wrapper. Re-audit fingerprints before any deployment to a changed baseline.
