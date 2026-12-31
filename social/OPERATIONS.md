# Social Operator — Instagram-first pilot

Owner-only /admin/social. The first integration is Instagram professional inbox (Business or Creator), using Instagram Login, not consumer Instagram or Facebook profile Messenger. Other provider links are informational and do not indicate a connection. The website must be on the canonical https://urbangangtour.co.ke host.

## Meta setup
1. Open https://developers.facebook.com/apps/ and create/select a Business app.
2. In the Instagram product choose **API setup with Instagram login → Set up Instagram business login → Business login settings**. Add the exact redirect URI: https://urbangangtour.co.ke/admin/social/callback/instagram (verify whether Meta has appended a slash; use the exact registered URI).
3. Copy the **Instagram App ID and Instagram App Secret** directly into Social Operator's private configuration form. Do not email, chat, log or commit secrets.
4. Add the owner-managed Instagram professional accounts to the Meta app dashboard. Standard Access is suitable only for permitted app-owned/managed accounts. Advanced Access requires App Review for external accounts. Follow any Meta business verification or privacy/data-use requirements. This pilot requests only instagram_business_basic and instagram_business_manage_messages.
5. Choose the correct personal creator or UGT business profile, click Connect, and complete Meta's account/grant flow. Select the intended account. A single account cannot be linked into both profiles. The website checks the authenticated provider identity and account type. Reconnect if the 60-day token expires; valid tokens are refreshed when near expiry.
6. Open Inbox, select a conversation and review exactly one reply with the recipient and account shown. Only a latest incoming message within the standard 24-hour window is eligible. The app does not send a reply without owner confirmation. It does not mark read on fetch, initiate conversations, use Human Agent tags, extend ads windows, process media or group conversations, or run unattended. Native app use remains necessary for unsupported conversations.
7. Disconnect removes encrypted local credentials; revoke the grant in Instagram separately to invalidate provider access. Changing the Instagram app requires disconnecting existing accounts.

The v27.0 REST API implementation is fixture-tested, not live-account certified. Meta's messaging documentation expects a properly configured webhook server and may impose further production review requirements: this phase does not host or subscribe webhooks. Fetches occur only when the owner opens/refreshes the inbox or a thread; it does not promise real-time notifications or 24/7 autonomous activity. Complete Meta-required webhook/App Review and verify actual account behavior before launching broadly.

The website stores tokens encrypted in a separate Durable Object instance, holds only recent attempt metadata and payload hashes for 30 days, scopes opaque references to the owner session, enforces one reply attempt per inbound message, pauses on provider throttling, and does not retry unknown outcomes. Accepted means API acceptance, not confirmed delivery. Personal content is owner-only and not indexed or exported. Read-only browsing should still be limited to the current thread and necessary context.

## Official documentation
- https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login
- https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started
- https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/conversations-api
- https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api
