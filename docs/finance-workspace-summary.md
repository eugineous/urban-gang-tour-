# Finance workspace: private verified accounts summary

This adds a read-only aggregate summary to Finance before connection status and legacy tools. It does not add storage, modify records, trigger payments, consolidate personal and business cash or imply profit. The existing historical ledger is the source of truth for approved cash records; Paystack and live database-backed records remain separate.

## Source integration

1. Add `control-workspaces/finance-summary.mjs` with the new owner-only summary API, pure model and fragment exports.
2. In `control-workspaces/console.mjs`, import `financeWorkspacePanel,financeWorkspaceCSS,financeWorkspaceJS`. Use the existing `workspaceScreen` active department and CSP nonce: append CSS to `assetsCSS` only for Finance; insert `financeWorkspacePanel()` after the hero and before search/live statuses/tools; append `financeWorkspaceJS` to the existing nonce-bearing script only for Finance.
3. In `control-room.mjs`, import `handleFinanceWorkspaceSummary`, route `/api/control-room/finance-summary` after the authoritative current owner-session verification and before the generic workspace-status route. Pass a callback using the existing `handleFinance` gateway with a synthetic same-origin POST request to `/admin/finance-ledger/action`, `Origin`, `X-UGT-Finance:1`, JSON Content-Type and `{"action":"state"}`. The summary checks owner v2, token, canonical origin, POST, exact custom header and bounded JSON before invoking this callback.
4. No changes to existing ledger service, session or database bindings. The summary API is aggregate-only: no transaction IDs, receipt codes, source links, counterparty names, full records or private source proof strings leave the server. Company/sector labels and aggregate metrics are available only after the owner's durable session is validated.

Default scope is Urban Gang Tour (where it exists) and current Nairobi financial year if recorded, otherwise the latest known year. All companies mode displays separate accounts and intentionally withholds a combined company cash total. Undated rows have a separate filter and are never silently assigned to a period. Recorded income, expenses, and net cash are based on confirmed active movements, not outstanding contracts, unresolved candidates, archived lines or allocations. Missing/no cash evidence returns null instead of pretending zero. Sector cards show source-backed full-event contracts, budgets, receivables and any explicitly verified closed-profit subset; those are not a period or company profit. Actual receipt codes remain in the detail ledger. Latest matched statement date and M-Pesa proof line/unique receipt counts are calculated from scoped source metadata; these do not claim statement completeness.

## Verification

```bash
node scripts/check-finance-workspace.mjs
node scripts/check-finance-workspace-integration.mjs
node scripts/check-finance-workspace-ledger-gateway.mjs
```

The first covers exact cents, owner/CSRF/bounds, entity/year/sector filters, archived/unresolved/undated records, code-source privacy, fail-closed response, client refresh/recovery and narrow-layout CSS. The second covers the actual main console rendered entrypoint including CSP and legacy links. The third runs the actual existing ledger gateway with isolated in-memory durable storage seeded with synthetic records; the summary performs one internal read and zero durable writes. Physical/mobile-browser rendering has not been executed because this environment lacks the Playwright/Chromium executable; responsive grid constraints are statically checked, but an actual 320px production or test-browser check should follow integration.

Deploy note: the new file has no module dependencies and can be a standalone Worker ES module. For a decomposed deployed Worker, set the deployed module path consistently in both the Control Room and workspace runtime imports (e.g. `./ugt-finance-workspace-runtime.mjs`). Existing finance storage runtime stays untouched.
