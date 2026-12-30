# Control Room sign-in

The public Cloudflare Worker wraps the app with mandatory owner approval. Keep the
Worker as the sole public entry point. Never expose an unwrapped Next development
server, renderer or origin. Preserve CONTROL_ROOM_APPROVER as one private Worker
setting for the owner's verified Google mailbox. It grants full owner access.
Keep SESSION_SECRET, ADMIN_ACCESS_CODE, RESEND_API_KEY, the Google client
configuration and the existing shared Durable Object binding in place.

1. Open /admin and identify yourself with Google. Existing staff require a valid
   directory record or an existing allowed identity and a working session registry.
   During a directory outage only the designated owner can continue.
2. Match the short request reference to the owner's email. Verify the requester
   independently before sharing the eight-digit code. The code expires after
   five minutes or five failed entries. A new request has a different reference.
3. To pair Google Authenticator, select the setup checkbox before submitting
   the owner's email code. Scan the QR in the app, or open the manual option
   and copy the setup key on the same device. Choose a time-based account
   and confirm the six-digit code. The QR is generated locally on the Worker.
   Without the checkbox, approval opens the dashboard automatically.
   Never share the setup key. After pairing, use the current app code instead
   of the email code when desired. App codes are single-use across all requests.
   Only share an email code for a particular staff request. A current app code
   is not tied to a particular person until redeemed.
4. Owner recovery lasts 14 minutes. Staff keep existing registry and role checks.
   Sign out on shared devices. Approval cannot restore unavailable database data.

The browser receives encrypted, HttpOnly, same-site cookies. Legacy raw cookies
are excluded at the edge. The old login POST endpoints are blocked externally.
The app still has internal auth routes for registry checks. During an emergency
rotate compromised credentials and suspend affected staff. Authenticator loss
requires email sign-in and protected administrator intervention to reset pairing.
For delivery failures check sender verification and quota without logging tokens.

Run node scripts/check-control-approval.mjs with local Chromium. For the retained
Worker use scripts/stage-control-approval.mjs with two private directories, then
pass the output directory to the check script. These tests simulate delivery.
Do not stage a fresh gateway over a Worker that already has one.
