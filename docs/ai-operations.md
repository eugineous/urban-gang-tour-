# AI Operations (first release candidate)

The owner-only control at /admin/ai-ops uses the existing Control Room approval, existing Durable Object binding, and Mail Studio provider connection; no new paid resources, cron changes, or modification of email templates. /api/ai-ops/mcp is a private stateless JSON-RPC endpoint with OAuth 2.1 discovery, dynamic client registration, PKCE authorization, expiring audience-bound tokens, and seven narrow tools.

## Setup (owner)
1. Connect the intended **company** inbox in /admin/mail and verify its sender. Do not select a personal inbox when staff should not see its contents.
2. Open AI Operations. Select one or more connected Gmail and Zoho mailboxes and verified senders. Allow reading only for mailboxes whose contents Dot may process. Switch Dot to Activated; the website opens the private ChatGPT plugin to complete one-time OAuth consent. No manual key is displayed or required. Switching off revokes the permission epoch, all OAuth grants and refresh tokens; changing mailbox scope requires deactivation and explicit reactivation.
3. In ChatGPT Plugins, add the custom MCP server https://urbangangtour.co.ke/api/ai-ops/mcp with OAuth. Follow the owner sign-in and consent screen. Validate initialize / tools/list. The actual ChatGPT installation remains a separate live acceptance step.
4. Operator uses queue_email; owner opens its exact review in AI Operations and confirms sending. It delegates to existing Mail Studio review, approval, quota, renderer, and send handling. A provider-accepted status does not establish delivery; unknown attempts remain un-retried.
5. Use the activation toggle in AI Operations to revoke access immediately. OAuth access tokens expire within an hour; rotating refresh tokens expire after 30 days without refresh. The permission remains active until revoked. Each mailbox operation uses its authorised mailbox ID, as returned by mailbox; cross-mailbox access is rejected.

## Implemented / remaining
Communications: authorised Gmail and Zoho mailbox metadata and optional read, one-recipient drafts, owner review and dispatch. All seven departments have the encrypted internal work queue and audit entries. Other module-specific read/write tools, scheduled/event wake integration, lifecycle/retention limits, live ChatGPT plugin connection, and full production verification remain to be completed. Nothing runs on a cron yet; do not advertise autonomous 24/7 operation at this stage.

## Tests
node --test scripts/check-ai-ops.mjs
For the integration fixture, run `node scripts/check-ai-ops-worker.mjs` (Miniflare and esbuild; OAuth code exchange, audience and PKCE enforcement, replay protection, mock Gmail, no real sends). Existing full Control Room/Mail Studio production-compatible staging checks must pass before deployment. No test email to real recipients.
