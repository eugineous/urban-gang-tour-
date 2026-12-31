// The Worker and loopback Node host share this operational job list.
// Keep the historical exports for older importers. Neither scheduler should
// run the retired newsroom, editorial import or article announcement jobs.
// Minute-of-window tolerance covers offset five- and fifteen-minute clocks.
export const NEWS_JOB = 'urban-news';
export const SITE_JOBS = ['payment-reconcile', 'ticket-sweeper', 'email-delivery', 'magazine', 'search-console'];
export const SLOT_TOLERANCE_MINUTES = 5;
export const GITHUB_DISPATCH_URL = 'https://api.github.com/repos/eugineous/urban-gang-tour-/actions/workflows/news-source-refresh.yml/dispatches';
const SELF_ORIGIN = 'https://urbangangtour.co.ke';
// Each self-binding call also opens downstream connections; keep room for them.
const CONCURRENCY = 2;
const CODE = /^[a-z0-9_]{1,64}$/;

/**
 * Which work is due at this tick. Without a usable scheduledTime (a manual or
 * test invocation) the 15-minute operational jobs still run.
 */
export function scheduleSlot(scheduledTime) {
  if (typeof scheduledTime !== 'number' || !Number.isFinite(scheduledTime)) {
    return { minute: null, news: false, every15: true, every30: false };
  }
  const minute = Math.floor(scheduledTime / 60_000);
  return {
    minute,
    news: false,
    every15: minute % 15 < SLOT_TOLERANCE_MINUTES,
    every30: minute % 30 < SLOT_TOLERANCE_MINUTES,
  };
}

/** A short machine code from a job's JSON body; never any other text. */
export function responseCode(text) {
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object') return null;
    for (const key of ['code', 'error']) {
      if (typeof data[key] === 'string' && CODE.test(data[key])) return data[key];
    }
  } catch { /* not JSON: no code */ }
  return null;
}

/**
 * ok | skipped | failed. A job the owner switched off (503 *_disabled or
 * *_not_configured) and a pass that found the lease held (news_job_busy) are
 * skips, not failures.
 */
export function classifyJobResult(status, code) {
  const switchedOff = typeof code === 'string' && /(?:^|_)(?:disabled|not_configured)$/.test(code);
  if (status >= 200 && status < 300) return code === 'news_job_busy' || switchedOff ? 'skipped' : 'ok';
  if (status === 503 && switchedOff) return 'skipped';
  return 'failed';
}

async function selfJob(job, env) {
  try {
    const response = await env.WORKER_SELF_REFERENCE.fetch(new Request(SELF_ORIGIN + '/api/internal/cron/' + job, {
      method: 'POST',
      headers: { 'x-ugt-cron': env.UGT_CRON_SECRET },
    }));
    // Job bodies are small count/code JSON. Read it for the code, then drop it.
    const code = responseCode(await response.text().catch(() => ''));
    const outcome = classifyJobResult(response.status, code);
    if (outcome === 'failed') console.warn('[scheduled-job]', job, 'http_failure', response.status, code ?? 'no_code');
    else console.log('[scheduled-job]', job, outcome, response.status, code ?? 'no_code');
    return outcome;
  } catch {
    console.warn('[scheduled-job]', job, 'transport_failure');
    return 'failed';
  }
}

function keepAlive(ctx, promise) {
  try { if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(promise); }
  catch { /* the handler still awaits every promise below */ }
  return promise;
}

/**
 * Run one tick. Every job runs on its own (each registered with
 * ctx.waitUntil); a failure never stops another job. Throws
 * 'scheduled_job_failed' only after everything has finished, and only when a
 * job really failed.
 */
export async function runScheduledTick(controller, env, ctx, { runJobs = true } = {}) {
  const slot = scheduleSlot(controller?.scheduledTime);
  const outcomes = [];
  const configured = runJobs && Boolean(env.UGT_CRON_SECRET && env.WORKER_SELF_REFERENCE);
  // Search Console is due in the first quarter-hour of each UTC six-hour window.
  // Avoid a guaranteed not-due self-request; preserve the full manual job list.
  const searchConsoleDue = slot.minute === null || slot.minute % 360 < SLOT_TOLERANCE_MINUTES;
  const queue = configured && slot.every15
    ? SITE_JOBS.filter(job => job !== 'search-console' || searchConsoleDue)
    : [];
  const lanes = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) outcomes.push(await keepAlive(ctx, selfJob(job, env)));
  });
  await Promise.all(lanes);
  if (outcomes.includes('failed')) throw new Error('scheduled_job_failed');
}
