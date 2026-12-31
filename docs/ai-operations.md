# AI Operations (first release candidate)

The owner-only control at /admin/ai-ops uses the existing Control Room approval, existing Durable Object binding, and Mail Studio provider connection; no new paid resources, cron changes, or modification of email templates. /api/ai-ops/mcp is a private stateless JSON-RPC endpoint with bearer authentication and seven narrow tools.

## Setup (owner)
1. Connect the intended **company** inbox in /admin/mail and verify its sender. Do not select a personal inbox when staff should not see its contents.
2. Open AI Operations. Select one connected mailbox and sender. Explicitly enable reading only if all messages within that mailbox may be processed. Issue a single 30-day operator credential (new issuance revokes the previous one). Copy only into a secure client credential field: never chat or public code.
3. Connect an MCP client supporting custom bearer credentials to https://urbangangtour.co.ke/api/ai-ops/mcp. Validate initialize / tools/list. ChatGPT private-plugin installation and OAuth compatibility are separate acceptance steps and not yet verified.
4. Operator uses queue_email; owner opens its exact review in AI Operations and confirms sending. It delegates to existing Mail Studio review, approval, quota, renderer, and send handling. A provider-accepted status does not establish delivery; unknown attempts remain un-retried.
5. Revoke the key from AI Operations or rotate it; no secrets are ever returned except the new key at issuance. The server does not persist the plaintext key.

## Implemented / remaining
Communications: authorised mailbox metadata and optional read, one-recipient drafts, owner review and dispatch. All seven departments have the encrypted internal work queue and audit entries. Other module-specific read/write tools, scheduled/event wake integration, lifecycle/retention limits, OAuth-based plugin connection, and full production verification remain to be completed. Nothing runs on a cron yet; do not advertise autonomous 24/7 operation at this stage.

## Tests
node --test scripts/check-ai-ops.mjs
For the integration fixture, run `node scripts/check-ai-ops-worker.mjs` (Miniflare and esbuild; mock Gmail, no real sends). Existing full Control Room/Mail Studio production-compatible staging checks must pass before deployment. No test email to real recipients.
