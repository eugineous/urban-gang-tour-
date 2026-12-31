# YouTube Operator (connection only)
Owner-only routes: /admin/youtube, /admin/youtube/action and /admin/youtube/callback.
The same existing EM Career Command Google Web OAuth client is required:
891554517634-ca1ksf4cva8hfu32ig4bm6ol9d09se78.apps.googleusercontent.com.
Register https://urbangangtour.co.ke/admin/youtube/callback on that client.

Enable YouTube Data API v3 in the existing project and configure the OAuth consent
screen with youtube.readonly, youtube.force-ssl and youtube.upload. No new
billing, no additional quota project, no Google Cloud paid products. If the app
is in Testing mode, refresh tokens for these scopes expire after seven days.
Follow the Google verification process honestly. Existing Google OAuth credentials
are reused only if the Worker client ID matches the exact above ID. Otherwise,
enter the exact client's secret in the private owner-only password field. It is
encrypted with a purpose-derived site key; never send it in chat.

Choose the account group, authorize with Google and select one or more actual
channel records returned by channels.list(mine=true). Google may show only one
brand channel per authorization; repeat authorization to add more. Selecting a
new channel does not replace any other channel in the same profile. User
confirmation is required before activation. OAuth state, PKCE and offline refresh support are server-side; five
minute pending channel identity selection is session bound. The selected channel
ID is required explicitly and rechecked on every diagnostic/comments operation. No ambiguous channel is
certified for future writing. Business and personal profiles cannot share an ID.

Default grant is read-only. Owner may also request the comment/upload scopes for
future functionality, but the dashboard implements no external writes at all.
Read-only published comments are restricted to own video threads, at most 20
per request; no private DMs or Community-post pilot. Local cap 100 read attempts
per rolling day; Google's project quotas may be shared with other integrations.
Disconnect removes only the chosen local channel record. Revoking access in Google
may also revoke other channels sharing the same Google grant:
https://myaccount.google.com/connections .

No actual Google token exchange or API request was made in development.
Mock tests: node scripts/check-youtube-connection.mjs and node scripts/check-youtube-multi-channel.mjs. Browser test uses locally
installed Playwright and CHROMIUM_PATH when Chromium is available.

Official docs:
https://developers.google.com/identity/protocols/oauth2/web-server
https://developers.google.com/youtube/data/determine_quota_cost
https://developers.google.com/youtube/data/reference/rest/v3/channels/list
https://developers.google.com/youtube/data/reference/rest/v3/commentThreads/list
https://developers.google.com/youtube/terms/developer-policies
