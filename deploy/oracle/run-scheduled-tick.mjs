import {pathToFileURL} from 'node:url';
import {runScheduledTick} from '../../scheduler.mjs';

/** Run the released scheduler against the Node server on this machine. */
export async function runNodeTick({
  secret,
  now = Date.now(),
  port = 3000,
}) {
  if (!secret) throw new Error('cron_secret_missing');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('invalid_local_port');

  // Only the loopback server receives the cron secret. A redirect is an
  // uncertain job outcome, so it is reported without following or retrying it.
  const base = `http://127.0.0.1:${port}`;
  const env = {
    UGT_CRON_SECRET: secret,
    WORKER_SELF_REFERENCE: {
      fetch(request) {
        const {pathname, search} = new URL(request.url);
        return fetch(new Request(base + pathname + search, request), {
          redirect: 'error',
          signal: AbortSignal.timeout(120_000),
        });
      },
    },
  };

  await runScheduledTick({scheduledTime: now}, env, {});
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runNodeTick({secret: process.env.UGT_CRON_SECRET}).catch(error => {
    // The scheduler logs only job names, HTTP statuses and safe codes.
    console.error('[scheduled-tick]', error?.message === 'cron_secret_missing' ? 'cron_secret_missing' : 'failed');
    process.exitCode = 1;
  });
}
