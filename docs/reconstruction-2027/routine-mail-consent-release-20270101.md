# Routine inbox OAuth consent wording correction — 2027-01-01

PR #325 exact head 4689b3c6b8130d88de7472277948dae546765672; hosted CI 53155890828 success, 27/27 tests including consent route, responsive browser suites, exact bundle independently reproduced. Merge 017ddb4b6cf3d27f3948d6e566168b9dd75ee40b.

Cloudflare active version 83181385-2a27-4eb5-8a13-d8302b249497, deployment 4fa611d2-1878-483d-859f-4da385073866 at 100%. Exactly one module changed: ugt-ai-ops-runtime.mjs, 99671 bytes, SHA256 ef968424eb244a95263ff1e0b2a3d7b77a66e386b9e9bd7820d64f040f8e21d9. All 73 other modules identical, 77 bindings (64 variables), assets/runtime/handlers unchanged. Rollback target c6fffc91-fc71-4840-be04-29a846007801 if required after checking active version.

Consent page now accurately identifies routine sending only for explicitly opted-in read-enabled mailboxes, 07:00–20:00 EAT, website-reviewed ordinary inbound public-information answers; all other messages require separate owner approval. No scope, authentication, data or dispatch change. No routine grant inferred; no real mail sent.

Production root, events, book, shop, schools and OAuth discovery HTTP 200; admin AI Ops and Shout-outs unauthorized 303, MCP unauthenticated POST 401. Authenticated owner display tested only with synthetic fixture, not live private data.
