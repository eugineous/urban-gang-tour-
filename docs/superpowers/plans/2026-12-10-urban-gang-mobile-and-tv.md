# Urban Gang Tour mobile, TV and ticketing implementation plan

Bring viewers from Urban News on TV into a free question or reply quickly. Give people who came for reporting, tickets, merchandise or a booking a similarly direct route.

## 1. Make the phone home screen useful immediately

- Use a white hero, existing host photos, and magenta, lilac and mint behind key words. Keep **Get tickets** and **Play TV trivia** together. Search lives in the header on phones.
- Give News, Events, Home, Shop and Tickets one permanent place in the dock. The compact drawer contains Play TV trivia, Book Us and Contact. Order tracking, Account and Help sit under Help.
- Keep useful pages and private order, receipt and ticket URLs. Review the 93-route inventory and incoming links before retiring pages. Redirect a retired public page to a real successor. Keep legal, verification, account recovery, host profiles and event history accessible.
- Next layout pass covers article reading, event and product detail, guest ticket recovery, shop filters, checkout, and Control Room forms. For each page, start with the action a visitor came to take, then move supporting details lower. Remove duplicate calls to action and hide marketing during payments and staff work.
- Stream merch and news after the hero. Measure mobile LCP, INP and CLS with production traffic after release. Track 2.5 s, 200 ms and 0.1 at the 75th percentile. Validate on a physical iPhone and Android home-screen install. [Core Web Vitals](https://web.dev/articles/vitals)

## 2. Make TV interaction part of the show

- Put **urbangangtour.co.ke/play** and its QR code on screen. Viewers can play the daily five-question round or enter the six-character code announced by the hosts. Guest participation is free. Each question has its own screen, a progress indicator and one primary action. Back keeps the answer already selected. There is no sound.
- Launch the first library with 630 filtered Open Trivia DB questions and 21 local questions. Disclose the source and adaptation. Before using a round on air, check the questions and their answer notes in the host view. Keep volatile facts and sensitive topics out of the TV selection. Grow the content bank with reviewed collections, a category editor and answer sources. [Open Trivia DB licence](https://opentdb.com/api_config.php)
- From **Control Room → TV trivia & replies**, open a room and share its dated link or code. Preview each question, open a 15–120 second answer window, reveal the vote totals and answer, then advance. Keep the window long enough for the broadcast delay. One vote per question per participant. The daily score remains separate.
- Add a reply to the question heard on TV from the same page. Accept short text without contact fields or links. Publish only after an owner reviews it. Export or quote a reply on air only after editorial review and with the notice shown to the viewer. Public pages contain the approved text, not account information.
- Follow with topic rounds, accessible timed practice, and original artwork for a small number of categories. Keep each round’s media lightweight and use original event photography for promotional claims. Treat guest score as device-local access to server records, with no cash value or paid chance of winning.

## 3. Bring Paystack checkout into the site

- Use two clear stages across the buying flow: select the item or ticket, then confirm contact, fulfilment and full total. Show M-PESA and card as distinct method choices when enabled.
- Initialize the payment on the server and present Paystack InlineJS with that attempt’s access code. Keep card data in Paystack. Reuse the same hosted checkout if Inline cannot start. An issuer or M-PESA approval can still happen outside the site. Paystack webhooks and server verification determine paid status, tickets and receipts. Test cancel, uncertain initialization, delayed M-PESA, issuer confirmation, duplicate callbacks, a stale cart and the installed app’s return to checkout. [Paystack InlineJS](https://paystack.com/docs/v2/ke/developer-tools/inline-js)
- Verify the displayed trading name under **Paystack Dashboard → Settings → Compliance** and on an approved test transaction. Provider trading name, business verification and bank statement descriptors are separate. [Paystack business activation](https://support.paystack.com/en/articles/2125506) · [Paystack preference settings](https://support.paystack.com/en/articles/2131010)

## 4. Give staff one Ticketing desk

- Start by giving authorised staff one place to reach existing event tiers, orders, gate, affiliates and finance records. Each target continues to enforce its existing permissions.
- Then build event-scoped summaries with paid, issued, admitted and refund states. Prove gate reconciliation across duplicate scans and connection loss before describing admission as offline-ready.
- Keep affiliate attribution server-side. Approve commission after settlement and account for refunds. For transfers, use a proposed → approved → sent → reconciled sequence, with a separate finance approver and a retry-safe provider reference. Payment and payout records are not proof of verified settlement. Don’t expose customer contacts or raw ticket credentials in a dashboard URL.
- Test orders created before the release, multiple staff roles, capacity races, late verified payments, and duplicate or uncertain payout requests. Confirm real provider behavior in an approved test before enabling transfers.

## 5. Use AI to reduce editorial work

Use the existing providers to propose sourced question drafts, tag cultural topics and suggest summaries of fan replies for producers. Treat these suggestions as drafts. Keep answers, scoring, moderation decisions, refunds, balances, and ticket entitlements under explicit application rules or approval. Track how many generated drafts staff accept and how much review time they save before expanding automation.

## Release order

1. Verify Home and navigation, daily trivia, on-air rooms, reply moderation, and staff shortcuts in a review build. Preserve the existing membership and payment release.
2. Roll out in-site Paystack separately after test-mode browser and server checks for both rails.
3. Release event-scoped workflows, verified refunds and payout approvals only after reconciliation and accountability tests. Apply route redirects after an inbound-link review.
