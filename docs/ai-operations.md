# AI Operations

The owner-only control at /admin/ai-ops uses the existing Control Room approval, existing Durable Object binding, and Mail Studio provider connection; no new paid resources, cron changes, or modification of email templates. /api/ai-ops/mcp is a private stateless JSON-RPC endpoint with OAuth 2.1 discovery, dynamic client registration, PKCE authorization, expiring audience-bound tokens, and ten narrow tools.

## Setup (owner)
1. Connect the intended **company** inbox in /admin/mail and verify its sender. Do not select a personal inbox when staff should not see its contents.
2. Open AI Operations. Select one or more connected Gmail and Zoho mailboxes and verified senders. Allow reading only for mailboxes whose contents Dot may process. Switch Dot to Activated; the website opens the private ChatGPT plugin to complete one-time OAuth consent. No manual key is displayed or required. Switching off revokes the permission epoch, all OAuth grants and refresh tokens; changing mailbox scope requires deactivation and explicit reactivation.
3. In ChatGPT Plugins, add the custom MCP server https://urbangangtour.co.ke/api/ai-ops/mcp with OAuth. Follow the owner sign-in and consent screen. Validate initialize / tools/list. The actual ChatGPT installation remains a separate live acceptance step.
4. Operator uses queue_email; owner opens its exact review in AI Operations and confirms sending. It delegates to existing Mail Studio review, approval, quota, renderer, and send handling. A provider-accepted status does not establish delivery; unknown attempts remain un-retried.
5. Use the activation toggle in AI Operations to revoke access immediately. OAuth access tokens expire within an hour; rotating refresh tokens expire after 30 days without refresh. The permission remains active until revoked. Each mailbox operation uses its authorised mailbox ID, as returned by mailbox; cross-mailbox access is rejected.

## Executive desk

- Start 30-minute checks to run a Durable Object alarm while the browser is closed. It checks four public pages and the two public catalogue endpoints. HTTP and metadata checks cannot prove checkout readiness. A morning briefing appears in the dashboard on the first successful run after 07:00 Nairobi time. Seven briefings are retained.
- Refresh company figures reads the approved admin worklist and today's sales aggregates. The last refresh time is displayed. This does not save admin credentials or refresh private figures in the background. An unavailable source produces no figure. Sharing those totals and public checks through the business_snapshot tool requires separate consent.
- Mailbox selection and reading start unchecked on new activation. Choose a read-enabled business inbox separately for scheduled triage. The rules inspect up to twenty previews per poll, recognise school enquiries, sponsor requests and possible artist fees, and prepare internal review items with deadlines. The last 300 fingerprints suppress duplicates. No outbound mail, automatic subscription, contract, payment, public post or verified financial record results from these rules.
- Department controls pause corresponding operator tools and hide their work from the connector. Owner actions remain available. Disconnecting Dot clears the triage mailbox and snapshot sharing. Stop the scheduled checks separately to suspend public monitoring.
- The queue still needs end-to-end live account acceptance. Polling can miss bursts, keyword matches can be wrong and follow-ups require owner review. Live mailbox connection, delivery, full company data recovery, scheduled external delivery, and coverage of every department's specialist workflow remain unverified or incomplete.

## Tests
node --test scripts/check-ai-ops.mjs
For the integration fixture, run `node scripts/check-ai-ops-worker.mjs` (Miniflare and esbuild; OAuth code exchange, audience and PKCE enforcement, replay protection, mock Gmail, no real sends). Existing full Control Room/Mail Studio production-compatible staging checks must pass before deployment. No test email to real recipients.

## Reading website checks

With scheduled checks enabled and Website operations active, the Executive desk displays the last check in Nairobi time. Expand Website checks to compare listing counts. Alerts open automatically. An empty list may be intentional. Compare it with approved stock and dates. HTTP failures or invalid responses require investigation before advertising availability. Counts only describe public listings and cannot confirm the ability to sell or settle payments.

### Social reply and owner-reviewed publication candidate (January 2027)

Existing `social_accounts`, `social_inbox`, `social_thread`, `social_posts`, `social_comments`, `social_review_reply` and `social_send_reply` remain the private OAuth reply workflow. A recorded attempt now prevents another composer, and accepted provider IDs permit reconciliation. Provider read failure is not an empty inbox. The added `social_queue_publication` prepares a private work item only; the owner must review and approve it through AI Operations to enter the existing Social Operator scheduler. No direct publishing MCP tool. See [Social Operator operations](../social/OPERATIONS.md) for the exact inputs, approval path and provider limitations. This candidate must be approved, deployed and followed by verified connector consent before live operation.

### Unified operator access (January 2027 candidate)

The owner chooses one visible **Allow all connected functions, including private finance ledger evidence access** checkbox, or opens **Customize individual functions** to choose exact mailbox/sender, social account/reply access, the separate finance evidence scope, and optional read-only monitoring. Nothing new is selected before an affirmative owner choice. The all-functions option includes 30-minute checks, sharing verified figures, social reply triage (internal review tasks only) and an already selected readable triage mailbox or a verified Urban Gang Tour Zoho mailbox if available. It never silently picks a personal Gmail inbox. No automatic sends, money movement, advertising spend, deletion or direct public publishing authority is added.

One owner-only `configure_access` action saves scope and monitoring atomically. The server verifies selected account identity and verified sender, rejects duplicate or stale revisions, retains unavailable previously saved account scopes without broadening them, and clears triage selections that no longer have read/reply permission. A changed grant rotates the OAuth epoch once; an unchanged grant or monitoring-only change does not force consent. The active state distinguishes authorised vs awaiting ChatGPT consent, separately from provider link and source availability. The master selection does not bypass Meta/Gmail/Zoho permissions. Deactivate revokes all access and stops scheduled operator checks without deleting records or linked provider credentials.

The existing owner review and scheduling workflow for outbound mail/public posts remains unchanged. Live ChatGPT consent is still required when shown as pending; a fixture preview does not confirm provider login or delivery.
