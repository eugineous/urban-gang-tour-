# Communications operating release · 1 January 2027

This record supplements [the delivery register](delivery.md), specifically requirements 11–13 and 17–18 of the operational checklist. It is evidence of partial acceptance, not a claim of complete provider access or historical message delivery.

## Verified changes

| Change | Source | Hosted evidence |
|---|---|---|
| Owner-authorised per-account reply capacity of up to 100 attempts/day, 400 combined; no forced volume | [PR 330](../../../../pull/330) | 34 focused tests passed |
| Signed Meta webhook receipt queue, provider-reconciled latest inbound conversation, with no outgoing permission implied by a receipt | [PR 331](../../../../pull/331) | [Run 53181953470](../../../../actions/runs/53181953470), 46/46 |
| Optional, bounded historical inventory with encrypted resumable cursors, deduplication, and explicit incomplete/unknown states; no outbound writes | [PR 332](../../../../pull/332) | [Run 53183785978](../../../../actions/runs/53183785978), 53/53 |
| Owner-approved removal of routine mail operating-hours gate, preserving exact mailbox scope, review ticket, expiry, pacing, caps and duplicate protection | [PR 333](../../../../pull/333) | [Run 53184186651](../../../../actions/runs/53184186651), 51/51 synthetic backend checks plus Chromium owner UI success |

PR 333 merged at `22284431560bf84bab2eacbe416aae9f23747ee6`. Cloudflare production version `f8fb0358-bcc5-48e4-b4bc-85f57dc2b3c6` activated at 100% with 81 modules and all 78 bindings and runtime metadata retained. Previous version `6693dfda-8d4e-4ab8-a479-a2b5246df121` is the immediate rollback for the mail-only hour-gate change, subject to verifying no superseding version. All public health checks after activation returned valid JSON HTTP 200 (health, events, products, managed gallery, release). No changes to database bindings, paid products, customer data or payment flows.

Module integrity (SHA-256):
- `ugt-ai-ops-runtime.mjs`: `a7dfdae58778a0cab0d010fff06921873aaf40ecfa74c7f978f0665bd2c5e471`
- `mail/routine-reply.mjs`: `5c23cd5914020d8d74a88a10f6fed713899286cb57b1a18d25bb6d4c5fb25b11`
- `social/service.mjs`: `9a656f80866507f132f20361dfde98acbe3b63479c250692838226ef447d76e0`
- `social/historical.mjs`: `3f5310415e386de5d0709f7475db5778e6094ae709afa24f34c37252fe99478c`
- `social/unanswered-queue.mjs`: `85b4d3aed9c9e5987d9a71733948693081bce54cebe3b8d0dc1569bed5280452`

## Actual operation and limits

- All four selected professional social profiles returned active connection and reply permissions. One real owner-authorised ordinary inbound Facebook reply was accepted and verified in the subsequent provider thread. No real test messages were sent; the other account results are not invented.
- At the last check, all four receipt queues returned no recorded receipts, 40 Facebook conversation summaries were returned and the one recent conversation had a verified latest outgoing reply. Twenty-two posts were checked for comments; eight provider-visible comments were older and had no eligible reply reference. Both Instagram inboxes returned empty rows with continuation, not proof of an empty native inbox. This remains a provider-visibility discrepancy.
- Historical checks before the optional audit mechanism: 240 Facebook summaries, 79 inspected threads, of which 24 were latest-outbound and 55 latest-inbound with no valid reply reference; these are not proof of unread status or required replies. Historical inventory is optional; current inbound replies take priority. No automation bypasses Meta's supported reply window.
- Scheduled connector checks have been changed to 24/7 at 30-minute cadence. Provider webhook intake happens independently and captures verified receipts; this schedule is not an instant wake. The registered connector advertises history tools; full background historical job execution was not initiated after the owner deprioritised it. Host exposure and eventual complete provider coverage remain unverified.
- Explicitly intended on-air shout-out receipts are classified and retained through signed webhook intake, with account binding, deduplication, privacy safeguards and owner-only reading/archive. Actual new receipt population is not yet demonstrated.
- Gmail and Zoho both return readable, verified mailbox status and routine operating window 24/7. Both automatic-send grants remained disabled at last readback; therefore no actual routine mail was sent. Owner must enable the exact approved mail permissions. Receipt, security, marketing and informational mail should not receive automatic replies merely to reach an unread target.
- User authorised ordinary inbound routine replies only: signed exact target, context, duplicate check, current provider eligibility, reviewed content, provider accept/decline/unknown. Provider-accepted is not a guarantee of delivery. No unsolicited outreach, financial commitments, sensitive replies, invented statistics, posting without authorisation, or unapproved private-data copying.

## Remaining gates

Validate actual new webhook receipt and eligible reply end-to-end on each provider in legitimate operation, investigate Instagram provider visibility, verify mailbox opt-in and a genuine routine send only after exact grant, test physical mobile journeys, and preserve owner revocation/expiry. Aiven cutover and source recovery, historical finance reconciliation, protected media eligibility, and other public page redesigns remain separate tasks. This document does not close those requirements.
