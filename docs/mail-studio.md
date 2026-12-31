# Mail studio

Open [Mail studio](https://urbangangtour.co.ke/admin/mail) from the Control Room with the approved owner account. Mail is independent of the public contact form and uses the existing Cloudflare Worker. The connected providers still host the mailboxes.

## Connect accounts

Use the main domain throughout setup. Never send credentials in chat.

- **Gmail** — Enable the Gmail API in the Google Cloud project for the existing web client. Authorize https://urbangangtour.co.ke as a JavaScript origin. Allow the owner as a test user if needed. Connect through the Google popup for reading, sending and listing sender identities. Google may require verification or renewed consent.
- **Zoho Mail** — Register a server-based client in the [Zoho API Console](https://api-console.zoho.com/). Set the redirect URI to `https://urbangangtour.co.ke/admin/mail/callback`. Save the client ID and secret under Accounts and connect the company mailbox. The default account region is com. To add an address such as bookings@urbangangtour.co.ke, request an alias on the linked company mailbox and approve the separate administrator prompt. Check the sender list after Zoho processes it. Aliases share one inbox. Plan and domain restrictions apply.
- **Outlook** — Register a web application in Microsoft Entra with the same redirect URI as Zoho. Allow the intended account types and delegated User.Read, Mail.Read, Mail.Send and offline_access. Save the credentials and connect in Accounts.
- **Official sender** — Uses the configured Resend account for outbound mail only. Verify the sending domain and monitor provider quotas before sending.

## Use

Select an account to read or reply. Incoming mail is fetched on demand as text. Attachments and external images are excluded. Customize the email signature and background, then preview a message. Automatic themes follow Nairobi dates for New Year, Madaraka Day, Mashujaa Day and Jamhuri Day. A custom date range can override the standard look. Branding applies inside Mail studio. Use the formatted copy option for external editors and check formatting after pasting.

Only use group sends for opted-in recipients. Review the final sender, recipients, and message before approval. A review expires after 15 minutes. Each person receives a separate copy. Group opt-outs are checked before sending. Up to 50 addresses per review and 100 reserved recipients per Nairobi day across accounts. Provider limits and fees still apply.

Keep the tab open during a send. Resume interrupted work from Activity. Cancellation stops unclaimed copies. Accepted means the provider accepted the request. Check provider records before retrying an unknown result. The studio does not track final delivery or bounces.

## Operations

The dedicated control-mail-v1 Durable Object stores encrypted mailbox credentials, settings and seven-day outbound jobs. Disconnect unused accounts and revoke grants at the provider. Preserve SESSION_SECRET and the storage binding across releases. Plan migration before changing the secret because existing encrypted records, unsubscribe links and suppression lookups depend on it.

Run `node scripts/stage-control-approval.mjs <baseline> <new-directory>` against a production-compatible Worker bundle, then run `node scripts/check-mail.mjs <new-directory>` and `node scripts/check-control-approval.mjs <new-directory>`. The tests use simulated providers. For a live acceptance check, use an authorized company test recipient and verify the reply in the original mailbox.

## Poster layout

New messages use the hosts banner, a Nairobi broadcast strip, a sender signature and two linked highlights. Replies default to compact. Change this in Signature & themes. The message, schedule and video links also appear in the plain-text alternative. Video files are never attached. The links are public and shared across recipients.

Version 2 uses the supplied broadcast artwork and full-length video links. The older v1 media remains available for previously sent messages. Keep both directories during releases. The render-mail-art script is for the older v1 artwork only.

To change the banner, use Signature & themes, choose a 3:1 JPEG or PNG up to 80 KB, then select Publish banner. Only publish graphics approved for public distribution. Use original restores the supplied Urban Gang show graphic. New messages use the replacement at review time. Previously reviewed messages keep their existing artwork.
