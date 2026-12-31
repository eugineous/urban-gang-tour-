# Paystack provider evidence for annual accounts

## Verified audit

Existing UGT order, sales and payment record views are database-backed. The Paystack adapter supports checkout, transaction verification, direct mobile-money charge, webhook reconciliation and marketplace subaccounts; source explicitly requires the existing PAYSTACK_ENABLED flag and warns the previous merchant account was deleted. None of these should be repurposed for historical reporting or tested with a real payment.

No existing aggregate Paystack reporting endpoint was found. The connected Gmail search did not return payout or settlement confirmations for the year; Library contained merchant agreements, not settlement/transaction statements. No direct provider connector was available. Therefore actual annual online-sales or settlement totals could not be verified from existing tools alone. Unavailable is not zero.

## Official provider reporting APIs

- [Transaction Totals](https://paystack.com/docs/api/transaction/) — read-only GET /transaction/totals with date boundaries; reports provider account volume by currency and aggregate account transaction count.
- [List Settlements](https://paystack.com/docs/api/settlement/) — read-only GET /settlement with status=success, subaccount=none for the main settlement account, date range and pagination. Uses the provider effective_amount, total_fees and total_processed fields as separate source evidence.
- [Currency subunit convention](https://paystack.com/docs/api/) — all source amounts are integers in the currency's smallest monetary unit.
- [Getting your money](https://support.paystack.com/en/articles/2125314) — payout/settlement describes the flow of provider funds to a bank; payout activity can include refunds or chargeback deductions and must be reconciled.

## New optional private summary route

POST /admin/finance/paystack-summary?year=2026 requires an authenticated owner-v2 session, the canonical website origin, Origin and X-UGT-Paystack-Summary: 1. No public access, no storage or mutations. Only the existing site's activated live merchant key may be sent server-side to the two fixed official provider GET endpoints. No test key, alternate credential or payment mutation. No customer records or individual transaction/settlement details requested or returned.

Dates cover Jan 1–Dec 31 Africa/Nairobi (clipped to the instant of reporting until the year completes). KES minor-unit values and exact decimal strings are returned; currencies are never combined. Non-KES account transaction counts are withheld when KES transaction count cannot be isolated. A verified empty response may return zero; malformed, blocked or partially paged data never does. Settlement result validation requires the successful main account, live domain, dates, valid amounts and consistent complete pagination without duplicate settlement identifiers. A page limit prevents unbounded requests; partial returns do not expose a false complete amount. Provider HTTP details and private fields are not passed through.

## Accounting caveat

Both provider transaction volume and effective payout amount are separate current-merchant evidence, **not** verified UGT company revenue or profit. Do not add them together, because receipts are transferred to the bank in payouts. Marketplace organizer/pass-through funds, payout fees/deductions, refunds, prior merchant accounts, bank deposits, and the offline M-Pesa ledger require separate reconciliation. A valid provider gross figure is not a verified cashbook total. Even a successful settlement is provider reported, not independently matched to a bank statement. Do not enter either into the confirmed cash ledger without evidence and deduplication.

Unit regression check: node scripts/check-paystack-report.mjs. Tests are mocked and do not call Paystack. No live vendor fetch, secret extraction, charges, transfers, refunds, settlements, emails, deployment or company accounting import was performed in this task.

The owner-visible GET /admin/paystack-report uses the Control Room navigation, defaults to 2026 while it remains in the permitted window, and automatically checks the private report once. Year selection and refresh are manual; no polling, no write actions, no automatic ledger import. All UI values are rendered as text, all error states use generic source explanations, and unauthorized access exposes no report HTML.
