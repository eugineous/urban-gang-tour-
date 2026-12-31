# Urban Gang Tour Control Room — department-based rebuild
Owner request, 31 December 2026 (EAT): replace cluttered Sell/Publish/Run/Admin navigation with actual company workspaces, combine events and ticketing, incorporate mail/social/YouTube/WhatsApp and AI Operations, preserve working functions, and make mobile usable. Supplied snapshot shows the old newsroom-focused dashboard and HTTP 402 quota failures in the legacy database-backed Promos screen. No billing or data deletion authorized.

## Scope and decisions
- Existing production owner session, approval, CSRF, permissions, routes, commerce and database identities remain unchanged. Owner-only Control Room home is server-rendered at /admin and /admin?tab=Dashboard. It is available independently of the business ledger. Staff retain their existing permission-filtered React workspace.
- Each owner destination lives under the same department navigation; the new sidebar/top/dock shell links directly to existing authenticated tools. Owner-only deep legacy screens receive a scoped workspace navigation bar and responsive container styling without replacing their internal form logic or permission checks. Archive: /admin?tab=Dashboard&legacy=1 remains available for recovery.
- News scheduling was already disabled in scheduler.mjs; the new dashboard removes the obsolete claim of automatic newsroom publication. Editorial records and existing routes are retained rather than deleted. X stays disconnected under the owner's no-billing policy.
- Provider health is a count of saved grants and verified capabilities, not a continuous external API guarantee. AI Operations distinguishes active configuration from actual direct OAuth connection. No credentials, verification tokens, comments, email addresses, or customer records appear in the aggregated status.
- Sales and work queue are read through their existing protected aggregate views. Invalid/unavailable data remains unavailable; HTTP 402 is explicitly labeled quota blocked. Partial worklists are marked partial. Zero appears only for confirmed valid zero records. The site must not impersonate a working database while quota is exhausted.
- No new services, ad spend, bank changes, production test payment, message or posting. Existing social and YouTube runtime modules are untouched.

## Module inventory and route decisions
All 36 existing admin tabs are retained. The canonical registry is control-workspaces/console.mjs. Every tab appears exactly once; the contract tests enforce coverage.

| Department | Primary capability | Existing tools / old tabs |
|---|---|---|
| Communications | Email, enquiries and contacts | Mail Studio, WhatsApp Business, Contacts, Inbox, Comms |
| Social Media | Social, channel and media operations | Social Operator, YouTube Operator, private TikTok connection, Gallery, Website, Site & SEO, Traffic, TV trivia, Stories / Content, Urban News archive, Newsroom, Magazine |
| Events & Ticketing | Manage event lifecycle and guests | Events, Bookings, Event Operations, Ticketing desk, Orders, Gate scanner, Email delivery |
| Commerce | Product and promotions | Products, Merch Desk, Marketplace, Promos, Campaigns, Reviews, Affiliates |
| Finance | Confirmed ledger and records | Payments, Invoices, Expenses, Payouts, Budgeter |
| Company Operations | Pipeline, suppliers, records | Pipeline, Documents, Suppliers, Checklists, People |
| Administration | Security, permissions, system | AI Operations, Connected Tools, Admins, Security, Sessions, System, Privacy, Accessibility |

## Verification and limits
- Unit/fixture tests cover owner-only route and cross-origin status isolation, complete old-tab inventory, actual existing direct URLs, no fake zero or auto-news claim, provider response sanitation, quota failure and partial queue. Add integration proof under signed owner and unauthenticated contexts; check real production routes and bindings after release.
- Check phone, tablet and desktop rendering and keyboard focus with actual live browser where available. Existing individual legacy modules' form logic and downstream database endpoints remain the same; this release does not pretend to rewrite all underlying data screens.
- Database quota issue is a separate service blocker. No migration, forced reset, upgrade or destructive operation is included. Existing records must remain recoverable; resume backend repairs when the provider is available.
