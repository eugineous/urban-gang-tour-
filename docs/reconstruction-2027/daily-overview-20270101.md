# Executive daily overview — 2027-01-01

## Owner request
On opening Control Room, show today's website orders, issued tickets, company cash evidence, communications and social reply activity, work queue and commerce. Keep details in their own workspaces, remove the retired Trivia menu item, and avoid a long parade of buttons on phones.

## Design
The existing UGT magenta/neutral Control Room tokens, native links, cards, details, nonce-protected scripts and responsive shell are reused. Visual direction: compact stat tiles and recent-activity panel with collapsible connection status, as found in the public [21st dashboard catalogue](https://21st.dev/community/components/s/dashboard), [App Dashboard Layout](https://mcp.21st.dev/%40shadcnstore/components/app-1) and [Activity Stats Card](https://docs.21st.dev/%40lavikatiyar/components/activity-stats-card). The catalogue preview pages were available; the 21st CLI/MCP was unavailable in this environment. No gated implementation, external component code, design asset, paid generation, dependency or sample metrics were copied. The layout is original project-native HTML/CSS; third-party licensing was not assumed. Existing interaction, focus, reduced-motion and direct owner-authentication behavior stays intact.

## Data evidence and expense guard
Four same-origin owner-authenticated requests on arrival and explicit Refresh:

- workspace/status?workspace=overview&mode=business: existing daily order aggregate and worklist only. Today is Africa/Nairobi. Sales is the existing non-complimentary paid/fulfilled order ledger aggregate, not settled bank funds. Ticket records are *issued* non-complimentary ticket records, not proved sales, with complimentary issuance separately when known. A missing ticket query remains missing. A stale date does not display as today's.
- workspace/activity?workspace=overview: exactly one stored read each for Mail Studio, Social Operator, publication schedule, YouTube and AI Operations. Accepted email dispatch and business social message/comment reply counts cover date-confirmed, bounded retained evidence only; missing attempt times are excluded, no scheduled publication counted as a reply, personal/unknown social records are excluded. Provider acceptance is not delivery. Active stored grant counts are not fresh provider authentication. A real source failure is unknown, not zero. The activity feed links through to the relevant workspace and never embeds private message content.
- finance-summary: existing authorized historical ledger only. Same-day confirmed cash movements selected by company and sector independently of default fiscal-year selection. Unresolved or undated evidence, allocations, contracts and internal transfers are excluded. Different entities are not combined. Net recorded cash means confirmed inflows minus confirmed outflows and is neither profit nor bank balance. No amount can be established for the day without verified evidence; ledger reconciliation remains the next step.
- sales-summary?workspace=overview: one bounded merch fulfillment read, not another orders/today call. It shows active fulfillment and product records, not revenue or deliveries. The existing per-desk commerce summaries remain unchanged.

The overview does not poll database or provider sources in the background and provides one explicit refresh and a separate connection disclosure. It cannot manufacture missing accounting evidence, reply to messages, grant connections, publish content, or approve payments. Social/finance permissions and real replies remain delegated operational tasks. This is not full provider history nor live payment settlement proof.

## Trivia retirement
The visible owner registry item is removed; retained compiled admin nav may still need the exact anchor for owner detection. The narrow navigation hook makes that exact retired anchor non-visible and non-focusable for owner/staff while preserving other navigation. The other retirement branch supplies the actual route guard and archival safety; this PR does not remove records or expose any retired route.

## Verification
See branch CI: focused source-side EAT, role/CSRF, partial/unavailable and evidence tests, existing workspace/finance/activity/commerce suites, actual rendered browser fixtures at 320/390/768/1280px, exact legacy anchor checks for owner and staff. Synthetic browser data is clearly a test fixture and is not business data. No production deployment by this branch.
