# Social Operator — Instagram-first pilot

Owner-only /admin/social. Instagram Login supports professional inboxes (Business or Creator), and Facebook Login supports managed Page Messenger, public posts and comments. Neither supports consumer private profile Messenger. Other provider links are informational and do not indicate a connection. The website must be on the canonical https://urbangangtour.co.ke host.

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

## Facebook Page Messenger and content (separate provider)

In the same Control Room / Social Operator:

1. In the Meta dashboard, add the Messenger / Page messaging use case and Facebook Login for Business. Under **Client OAuth settings**, enable Client OAuth Login, Web OAuth Login, Enforce HTTPS and strict redirects. Register only the exact URL https://urbangangtour.co.ke/admin/social/callback/facebook for this integration. Do not reuse the Instagram Login callback. No JavaScript SDK, embedded-browser or device login is necessary.
2. Request **pages_show_list**, **pages_messaging**, **pages_manage_metadata**, **pages_read_engagement** (eligible Pages, conversations); **pages_read_user_content**, **pages_manage_engagement**, **pages_manage_posts** (user comments, replies and public content). The connected Page must have MESSAGING; MODERATE and CREATE_CONTENT grant corresponding content actions. Partial grants only enable the specific authorized capabilities. If Meta app review, business verification, access-level or tester restrictions apply, complete them first. Configure a data deletion instructions URL and honest privacy policy; do not fake a deletion/deauthorization callback.
3. In Social Operator's separate Facebook form, provide the **Meta/Facebook App ID and App Secret** directly. Standard server-side OAuth is used; an optional Facebook Login for Business configuration ID supports the configured User access token / Pages flow with all seven permissions. If using one, choose authorization code response, not access token in the browser or a system-user configuration.
4. Select the intended local profile and connect Facebook. A one-use state tied to the owner session protects the callback. The backend exchanges a confidential code, validates all granted permission statuses, obtains eligible managed Pages from the long-lived user token, and displays eligible Page names/IDs only. Select and confirm the correct Page (with the MESSAGING task); Page identity and Meta token debug authority are verified before retaining a single encrypted Page credential. Other candidate Page credentials expire after 10 minutes (or are deleted after selection); the user token is not saved. Locally require reconnect in 60 days or earlier provider expiration. Reconfigure Facebook only after disconnecting all Facebook Pages; Instagram is separate.
5. Open the selected Facebook Page inbox. Each Page uses a token scoped to that Page. Only the newest, directly addressed inbound text conversation within 24 hours can produce a reviewed reply. The confirm action rechecks latest inbound message/recipient, uses the provider's RESPONSE messaging type, prevents duplicate dispatches and unknown-outcome retries, and applies the shared cap of 50 confirmed attempts/day across Instagram/Facebook with pacing. Provider acceptance is not delivery. Explicitly reviewed replies only; no unsolicited messages, group replies or consumer Facebook Messenger support.
6. **Posts & comments** shows the Page's own published posts. The operator can open public top-level text comments with the MODERATE task and reviewed public-reply permission; hidden/private/self comments and comments already answered by the Page are not eligible. Approvals revalidate Page ownership, post visibility, exact comment/author/content and existing public replies. No duplicate or uncertain retry. **Create Page post** supports reviewed text or a text plus public HTTPS link; does not run scheduled posts, media upload, edit or deletion. Public text/link repeats within the 30-day attempt window are blocked, and the same 50/day limit/pacing covers messages plus public actions.
7. Disconnect removes local credentials; revoke integration in Meta separately. Facebook tokens and app credentials are encrypted and do not appear in browser state. No webhook registration or subscription, account review, real messages, or real account login was performed by our tests. If Meta requires production webhooks or App Review, complete before broad use. This is an owner-initiated pull inbox, not real-time notifications or unattended DM dispatch.

Official sources:
- https://developers.facebook.com/docs/graph-api/reference/page/conversations/
- https://developers.facebook.com/docs/graph-api/reference/conversation/messages/
- https://developers.facebook.com/docs/graph-api/reference/user/accounts/
- https://developers.facebook.com/docs/messenger-platform/send-messages/
- https://developers.facebook.com/docs/facebook-login/guides/access-tokens/debugging
- https://developers.facebook.com/docs/fundraiser-api/create-an-app/ (Facebook Login for Business configuration documentation)

- https://developers.facebook.com/docs/graph-api/reference/page/feed/
- https://developers.facebook.com/docs/graph-api/reference/page/published_posts/
- https://developers.facebook.com/docs/graph-api/reference/pagepost/comments
- https://developers.facebook.com/docs/graph-api/reference/object/comments/


## Instagram public media and Meta webhook alerts

Instagram Login scopes: `instagram_business_basic`, `instagram_business_manage_messages`, `instagram_business_manage_comments`, `instagram_business_content_publish`. Existing grants retain DM support; reconnect to grant optional content permissions. Public comments are limited to verified owned media and eligible top-level visitor comments. Photo publishing uses approved canonical UGT static JPEGs with explicit rights/guardian consent, then a separate prepare and publish confirmation. No arbitrary media uploads, ads, unsolicited private replies, or automation. Meta may reject unsupported content or unreviewed app permissions.

Webhook callbacks: `https://urbangangtour.co.ke/api/social/webhook/instagram` and `https://urbangangtour.co.ke/api/social/webhook/facebook`. Sign in to Social Operator and generate each verify token there. For Instagram enter the parent Meta App Secret (Basic settings, not Instagram OAuth secret). In Meta configure the relevant callback, copy the matching token once, verify, and choose messages/comments (Instagram) or messages/feed (Facebook). Subscribe the specific connected account from the owner dashboard. Both callbacks verify signatures and retain only encrypted deduplicated activity type/time, no message contents, for up to seven days. No automatic replies. Live delivery requires valid App Review, Advanced Access and actual Meta consent. Never paste secrets in chat. A new token resets verification.

Official docs: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login and https://developers.facebook.com/documentation/instagram-platform/content-publishing and https://developers.facebook.com/documentation/instagram-platform/webhooks/setup . Unified Login is a separate business-system-user flow on graph.facebook.com requiring a configuration ID; do not swap the current working Instagram Login flow until separately implemented and verified.


## Content scheduling

The owner can build a draft with up to eight individual connected accounts (Facebook Page text, link or single UGT JPEG; Instagram professional single UGT JPEG). Each target has its own exact caption, account, local time (converted to UTC), rights/consent and AI provenance. AI-generated/materially AI-edited content must include a visible disclosure in the caption. Each publication is reviewed and explicitly approved separately. No automatic posts are created from draft review alone.

The social Durable Object alarm executes approved jobs after their due time, no later than 15 minutes past the due time. It verifies account identity, capabilities, connection binding and exact JPEG SHA-256 bytes again; changed assets or disconnected/reconnected accounts require new review. Instagram uses one container and waits for known processing readiness; uncertain outcomes are terminal and must be checked in the native account. Cancel queued/prepared jobs; running jobs cannot be cancelled. No automatic retry for failures or unknown results. Queue capped at 100 records; jobs remain encrypted and are removed after 31 days from due date. Other providers not supported. No actual Meta publication was used for tests.

Official references: https://developers.facebook.com/docs/graph-api/reference/page/photos/ and https://developers.cloudflare.com/durable-objects/api/alarms/ .
