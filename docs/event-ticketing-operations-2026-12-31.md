# Event & ticket operations desk — December 31, 2026

## Audit and boundaries

The old authenticated `/admin/ticketing` surface was a seven-link Next.js directory. The event catalogue and tier editor, event lifecycle, operational production and checklists, order and guest records, gate validation, receipts, commissions and payout records already exist in separate authenticated modules. The new owner desk consolidates those workflows without creating shadow events, duplicate orders or a parallel ticket inventory. It does not change checkout, issuance, ownership, admission or finance data.

The public event details, guest recovery, Paystack checkout and order/PDF verification routes are unchanged; they retain their existing server policy. Staff see the old permission-filtered desk. Owners can also return to the previous desk with `?legacy=1`.

## Existing sources

| Workspace feature | Existing source | Truthful limitations |
|---|---|---|
| Catalogue and tier inspector | `GET /api/admin/ops?view=tourEvents` | Reflects saved name, date, status, tier price, configured capacity and image reference. Published does not by itself prove sale availability. Catalogue preview is bounded and labelled partial if incomplete. |
| New bookings | `GET /api/admin/data?view=stats` | Only the validated aggregate new-booking count is returned to the desk. No raw contact fields or business revenue returned. |
| Production readiness | `GET /api/admin/ops?view=eventOps` | Each operational record remains separate from catalogue ids. Shows checklist done/total only when valid. Upstream is limited to 500 records; a full 500-row response is labelled partial. |
| Recent ticket records | `GET /api/admin/ops?view=ticketStats` | Existing upstream top 20 groups of tickets created over 30 days. Includes ticket records, not verified sales or admissions. |
| Ticket/purchase/gate/receipt workflows | Original existing routes | All security and write checks remain in source modules. |
| Poster & ticket reference workbench | Local browser File input | Non-persistent, no upload/issuance. Existing designs not altered. |

Unavailable or quota-blocked sources do not become zeroes or fabricate events. Verified empty responses are identified separately. The desk can continue showing available source results even if others are unavailable. No raw database error messages or provider secrets are returned by the new snapshot route.

## Design references

Owner stated that exact new poster and ticket references will arrive separately. The preview workbench accepts local PNG, JPEG and WebP, displays their natural resolution, and allows inspection and clearing. The existing event poster can be inspected independently from its actual catalogue reference. A new ticket/PDF visual implementation, print dimensions and verification layout must be based on the owner-supplied reference when available. No replacement template has been applied and no valid ticket created here.

The current design-edit API `/api/organizer/events/[id]/design` is intentionally scoped to the approved organizer's own event, and is not repurposed by this owner workspace. Ticket templates for existing issued tickets are preserved.

## Access and deployment

The new workspace is served at the existing owner route through `event-desk/gateway.mjs`. Owner-only v2 authenticated session, canonical origin, same-origin marker and POST gate protect `/admin/ticketing/snapshot`. Snapshot delegates only existing authenticated GET operations using the internal owner token. The page and responses are private/no-store/noindex and use a nonce-scoped content security policy.

Use the standard owner-route decoration for the existing Control Room navigation. No new storage, billing, background traffic or bindings are required.

## Verification

`node scripts/check-event-desk.mjs` covers the owner route boundary, legacy fallback, 401/403 before upstream lookups, correct existing read URLs, row projection and private-field stripping, invalid row handling, partial and quota response states, validated KES and checklist values, external art URL suppression, no raw failure messages, client syntax and the local-only reference preview.

The integrated Miniflare owner-session fixture also passed with a successful mocked owner sign-in, new desk + shared workspace bar, legacy desk fallback, same-origin snapshot, no-cookie 401 and cross-origin 403; existing authentication and connected tool routes remained intact. No physical Android or iOS device testing, payment initiation, gate check-in or ticket issue was performed. Actual database availability remains independent of the UI.
