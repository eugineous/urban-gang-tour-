# Self-hosting on an Oracle Cloud Always Free server

The site runs as a normal Node.js server (`next start`) behind Caddy, which serves automatic HTTPS. It has its own cron. Nothing here needs Cloudflare. The GitHub workflow in `.github/workflows/site-cron.yml` is a manually dispatched fallback.

| Piece | Where |
| --- | --- |
| Site process | `ugt-web` systemd service: `/srv/ugt/current` → `/srv/ugt/releases/<commit>` |
| Settings and secrets | `/etc/ugt/ugt.env` (root:ugt, 640), written by `set-secrets.ps1` |
| Uploads and private control records | `/srv/ugt/storage/objects` (the `UGT_STORAGE_DIR` file store in `lib/server/kv-store.ts`) |
| Web server and HTTPS | Caddy, config in `/etc/caddy/Caddyfile` |
| Scheduled jobs | `/etc/cron.d/ugt-jobs` → `ugt-run-jobs` every 15 minutes. Logs: `journalctl -t ugt-jobs` |
| Site logs | `journalctl -u ugt-web -f` |

## First-time setup

1. Copy this folder to the server and run the setup script:
   `scp -i ~/.ssh/ugt_oracle -r deploy/oracle ubuntu@<ip>:` then `ssh -i ~/.ssh/ugt_oracle ubuntu@<ip> 'sudo bash oracle/setup-server.sh'`
2. Enter the secrets from your own computer:
   `powershell -ExecutionPolicy Bypass -File deploy\oracle\set-secrets.ps1 -ServerIp <ip>`
3. Copy the uploads exported from Cloudflare KV (`node deploy/oracle/export-kv.mjs kv-export`) into `/srv/ugt/storage/objects`, owned by `ugt`.
4. Release: `ssh … 'sudo ugt-deploy'`. It builds `origin/main`, switches traffic over, health-checks, and rolls back on failure.
5. Test over plain HTTP at `http://<ip>/`.
6. Point the domain at the server. Set A records for `urbangangtour.co.ke` and `www` to the server IP. If the DNS stays at Cloudflare, set them to "DNS only" (grey cloud). Caddy then gets the certificates by itself.
7. After cutover, remove the `:80` test block from the Caddyfile and run `sudo systemctl reload caddy`.

## Every release after that

`ssh -i ~/.ssh/ugt_oracle ubuntu@<ip> 'sudo ugt-deploy'`. To deploy a specific commit or branch: `sudo ugt-deploy <ref>`.

## Use an existing Node host for scheduled jobs

The public Worker can keep serving the site while a Node server runs scheduled jobs against its loopback app. Stage a matching copy of the current source on the host. Confirm that the job routes use the same production database, payment configuration, and media storage as the public Worker. The local filesystem is suitable for full self-hosting and won't share media with an active public Worker.

For a split deployment, keep the host's `ugt-jobs` entry disabled until cutover. Set `UGT_JOB_RUNNER=local-node` on the public Worker to stop its job dispatch, wait for in-flight Worker jobs to finish, then enable the existing `ugt-jobs` entry on the Node host. The Worker still runs its public news snapshot and GitHub source refresh. The Node runner submits each job once per tick and records outcomes in the service log. It does not replay a job after a timeout.

Wait for the next scheduled run and check the Control Room for payment reconciliation, ticket expiry and email delivery. To return job ownership to Cloudflare, stop the host's scheduled jobs first and clear the Worker setting.

## Notes

- **Rate limits:** The app keys them on `CF-Connecting-IP`. Caddy overwrites that header with the real client address on every request, so it cannot be forged.
- **News snapshots:** These are read from GitHub, with the bundled copy as fallback. The Cloudflare KV mirror is not needed here.
